import type { EngineInterface } from 'claude-code'
import { askChanges, askCommand, askQuestion, shorten, askExtra, refuse, type Answer, type Change } from './ask'
import { changedSince, takeSnapshot } from './changes'
import { receive, request, send, type Client } from './client'
import { isCommand, showProgress, type Progress } from './progress'
import type { UI } from './ui'

function editKey(params: { threadId: string; turnId: string }, itemId: string) {
  return JSON.stringify([params.threadId, params.turnId, itemId])
}

/** 通常の利用枠のID。 */
const MAIN_LIMIT = 'codex'

export type Settings = { model: string; effort: string | null }

/** 同じ依頼の続きとして始めるターンでも、同じ権限を明示する。 */
export type TurnPermissions = { cwd: string; approvalPolicy: unknown; approvalsReviewer?: unknown; sandboxPolicy: unknown }

/** この依頼で使ったトークン。cachedはinputの内数。 */
export type Tokens = { input: number; cached: number; output: number }

/** ChatGPTプランの利用枠。この依頼の分ではなく、枠全体の使用率。 */
export type Limit = { usedPercent: number; windowDurationMins: number | null }

/** 一部のモデルには、通常とは別の利用枠がある。通常枠にはnameを付けない。 */
export type LimitGroup = { name?: string; windows: Limit[] }

export type Outcome = {
  status: 'completed' | 'interrupted' | 'failed'
  /** 実際に使われたもの。Codex側の都合で、指定と違うモデルに回されることがある。 */
  settings: Settings
  text: string
  error?: string
  /** Codexが変えたファイル。シェル経由の変更は、Gitで前後を比べられた場合だけ含む。 */
  changed: string[]
  /** 読み取りとは言い切れないコマンドを実行したか。 */
  ranCommands: boolean
  /** コマンドを実行したが、変わったファイルを調べられなかった。 */
  isUntracked: boolean
  /** 人が許可したものがあったか。 */
  isPermitted: boolean
  /** 内容を表示できず、人に見せずに断った許可要求の数。 */
  refused: number
  unsupported: number
  readDenied: number
  readOnly: boolean
  tokens?: Tokens
  limits: LimitGroup[]
}

type Task = { threadId: string; prompt: string; settings: Settings; cwd: string; permissions?: TurnPermissions; readOnly: boolean }

/** Codexに1回分の依頼を渡し、進み具合を見せながら終わるまで見届ける。 */
export async function runTurn($: EngineInterface, client: Client, task: Task): Promise<Outcome> {
  const progress = await showProgress($, client.ui, task.cwd)
  try {
    return await follow($, client, task, progress)
  } finally {
    progress.stop()
  }
}

/** 許可要求と質問に答えながら、ターンの終わりまで進める。 */
async function follow($: EngineInterface, client: Client, { threadId, prompt, settings, cwd, permissions, readOnly }: Task, progress: Progress): Promise<Outcome> {
  const edits = new Map<string, Change[]>()
  const changed = new Set<string>()
  let ranCommands = false
  let isPermitted = false
  let refused = 0
  let unsupported = 0
  let readDenied = 0
  const { ui } = client
  let { model } = settings
  let text = ''
  let tokensBefore: Tokens | undefined
  let tokens: Tokens | undefined
  const limits = new Map<string, { name?: string; primary?: Limit; secondary?: Limit }>()

  const before = readOnly ? undefined : await takeSnapshot($, cwd)
  let turnId = await startTurn($, client, threadId, prompt, settings, permissions)

  for (;;) {
    const message = await receive($, client)
    const { method, params } = message

    if (message.id !== undefined && method) {
      if (method === 'item/tool/requestUserInput') {
        await send($, client, { id: message.id, result: await answerQuestions($, ui, params.questions) })
        continue
      }
      if (method === 'item/permissions/requestApproval') {
        const choice = readOnly ? 'readOnly' : await askExtra($, ui, params ?? {})
        if (choice === 'unsupported') unsupported++
        if (choice === 'readOnly') readDenied++
        isPermitted ||= choice === 'allow'
        const granted = choice === 'allow' ? params.permissions : {}
        await send($, client, { id: message.id, result: { permissions: granted, scope: 'turn' } })
        continue
      }
      let answer: Answer
      if (method === 'item/commandExecution/requestApproval' || method === 'item/fileChange/requestApproval') {
        if (readOnly) answer = refuse(params?.availableDecisions, 'readOnly')
        else if (method === 'item/commandExecution/requestApproval') answer = await askCommand($, ui, params ?? {})
        else answer = await askChanges($, ui, edits.get(editKey(params ?? {}, params?.itemId)) ?? [], params ?? {}, cwd)
      } else {
        if (method.endsWith('/requestApproval')) unsupported++
        await send($, client, { id: message.id, error: { code: -32601, message: `${method} is not supported here` } })
        continue
      }
      if (answer.blocked === 'missing') refused++
      if (answer.blocked === 'unsupported') unsupported++
      if (answer.blocked === 'readOnly') readDenied++
      if (!answer.decision) {
        await send($, client, { id: message.id, error: { code: -32602, message: 'No supported denial decision' } })
        continue
      }
      isPermitted ||= answer.decision.startsWith('accept')
      await send($, client, { id: message.id, result: { decision: answer.decision } })
      if (answer.words) turnId = await tell($, client, threadId, turnId, answer.words, settings, permissions)
    } else if (method === 'item/started') {
      if (params.item.type === 'fileChange') edits.set(editKey(params, params.item.id), params.item.changes)
      progress.started(params.threadId, params.item)
    } else if (method === 'item/fileChange/patchUpdated') {
      edits.set(editKey(params, params.itemId), params.changes)
    } else if (method === 'item/completed') {
      const { item } = params
      progress.completed(params.threadId, item)
      if (item.type === 'commandExecution' && item.status !== 'declined') ranCommands ||= isCommand(item)
      if (item.type === 'fileChange') edits.delete(editKey(params, item.id))
      if (item.type === 'fileChange' && item.status === 'completed') {
        for (const change of item.changes as Change[]) changed.add(shorten(change.path, cwd))
      }
      // サブエージェントのメッセージも同じ経路で届くので、本体のスレッドだけを見る。
      if (item.type === 'agentMessage' && params.threadId === threadId) {
        if (item.questions?.length) {
          const words = await relayQuestions($, ui, item.questions)
          if (words) turnId = await tell($, client, threadId, turnId, words, settings, permissions)
          else await request($, client, 'turn/interrupt', { threadId, turnId })
        } else text = item.text
      }
    } else if (method === 'model/rerouted' && params.threadId === threadId) {
      model = params.toModel
    } else if (method === 'thread/tokenUsage/updated' && params.threadId === threadId && params.turnId === turnId) {
      // 再開の直後に前回のターンの分がもう一度届くので、ターンも確かめる。
      // totalはスレッド全体の累計。最初の通知から、この依頼の前の値を求めて引く。
      const total = countTokens(params.tokenUsage.total)
      tokensBefore ??= subtract(total, countTokens(params.tokenUsage.last))
      tokens = subtract(total, tokensBefore)
    } else if (method === 'account/rateLimits/updated') {
      // 利用枠ごとに、変わった項目だけが届くことがある。IDがなければ通常枠とみなす。
      const { limitId, limitName, primary, secondary } = params.rateLimits
      const id = limitId ?? MAIN_LIMIT
      const last = limits.get(id)
      limits.set(id, {
        name: id === MAIN_LIMIT ? undefined : limitName ?? last?.name ?? id,
        primary: primary ?? last?.primary,
        secondary: secondary ?? last?.secondary,
      })
    } else if (method === 'turn/completed' && params.turn.id === turnId) {
      const { status, error } = params.turn
      const found = ranCommands && before ? await changedSince($, before) : undefined
      for (const path of found ?? []) changed.add(shorten(path, cwd))
      const isUntracked = ranCommands && !readOnly && !found
      return { status, settings: { ...settings, model }, text, error: error?.message, changed: [...changed], ranCommands: ranCommands && !readOnly, isUntracked, isPermitted, refused, unsupported, readDenied, readOnly, tokens, limits: groupLimits([...limits.values()]) }
    }
  }
}

function groupLimits(limits: { name?: string; primary?: Limit; secondary?: Limit }[]): LimitGroup[] {
  return limits
    .map(({ name, primary, secondary }) => ({ name, windows: [primary, secondary].filter(limit => limit !== undefined) }))
    .filter(({ windows }) => windows.length)
}

function countTokens(usage: { inputTokens: number; cachedInputTokens: number; outputTokens: number }): Tokens {
  return { input: usage.inputTokens, cached: usage.cachedInputTokens, output: usage.outputTokens }
}

function subtract(a: Tokens, b: Tokens): Tokens {
  return { input: a.input - b.input, cached: a.cached - b.cached, output: a.output - b.output }
}

/** 返事を待って止まる形の質問に、IDごとの答えを返す。 */
async function answerQuestions($: EngineInterface, ui: UI, questions: { id: string; question: string; options: { label: string }[] | null }[]) {
  const answers: Record<string, { answers: string[] }> = {}
  for (const { id, question, options } of questions) {
    const answer = await askQuestion($, ui, question, options?.map(option => option.label) ?? null)
    answers[id] = { answers: answer === undefined ? [] : [answer] }
  }
  return { answers }
}

/**
 * メッセージとして届く質問に答える。Codexは答えが届くまで待ち続けることがあるので、
 * 閉じられてundefinedを返したら、呼び出し側で必ず止める。
 */
async function relayQuestions($: EngineInterface, ui: UI, questions: { title: string; options: string[] | null }[]): Promise<string | undefined> {
  const answers: string[] = []
  for (const { title, options } of questions) {
    const answer = await askQuestion($, ui, title, options)
    if (answer === undefined) return undefined
    answers.push(`${title}\n→ ${answer}`)
  }
  return answers.join('\n\n')
}

/** 作業中のCodexに言葉を届ける。もう終わっていたら、続きとして始め直す。見届けるべきターンのIDを返す。 */
async function tell($: EngineInterface, client: Client, threadId: string, turnId: string, words: string, settings: Settings, permissions?: TurnPermissions): Promise<string> {
  try {
    await request($, client, 'turn/steer', { threadId, expectedTurnId: turnId, input: textInput(words) })
    return turnId
  } catch {
    return startTurn($, client, threadId, words, settings, permissions)
  }
}

async function startTurn($: EngineInterface, client: Client, threadId: string, text: string, settings: Settings, permissions?: TurnPermissions): Promise<string> {
  const { turn } = await request($, client, 'turn/start', { threadId, input: textInput(text), ...settings, ...permissions })
  return turn.id
}

function textInput(text: string) {
  return [{ type: 'text', text, text_elements: [] }]
}
