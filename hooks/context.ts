import type { EngineInterface } from 'claude-code'
import type { CodexThread } from '../types'
import { askQuestion } from './ask'
import type { UI } from './ui'

const CONVERSATION_LIMIT = 60_000

const OWN_COMMAND = /<command-name>\/(plus-one|codex)<\/command-name>/
const NOT_SPOKEN = /<(system-reminder|local-command-caveat)>[\s\S]*?<\/\1>/g

/**
 * seenより後の発言を集める。ツールの実行結果（ファイルやメールの中身など）は含めない。
 * /plus-oneの行も除く。Codexは自分のスレッドで覚えているため。/codexはv0.1.0での名前で、古い会話に残っている。
 */
export async function wordsAfter($: EngineInterface, ui: UI, seen: string | undefined): Promise<{ words: string; omitted: number; seen?: string; reset: boolean }> {
  let rows = await $.session.messages(seen ? { after: seen } : { last: 4096 })
  // 同期位置を失ったら、残っている会話を取得して再送前にもう一度確認する。
  const reset = 'deny' in rows
  if ('deny' in rows && seen) rows = await $.session.messages({ last: 4096 })
  if ('deny' in rows) throw new Error(ui.noHistory)

  const words = rows.flatMap(({ role, text }) => {
    const spoken = text.replace(NOT_SPOKEN, '').trim()
    if (!spoken || OWN_COMMAND.test(spoken)) return []
    // Claude Code inserts this placeholder after a local command with no model reply.
    if (role === 'assistant' && spoken === 'No response requested.') return []
    return [`${role === 'user' ? 'User' : 'Claude'}: ${spoken}`]
  })
  const all = words.join('\n\n')
  return { reset, words: all.slice(-CONVERSATION_LIMIT), omitted: Math.max(0, all.length - CONVERSATION_LIMIT), seen: rows.at(-1)?.uuid ?? (reset ? undefined : seen) }
}

/** 許可はこのスレッドの同じ作業場所・送信先への増分だけに適用する。 */
export async function confirmSharing(
  $: EngineInterface,
  ui: UI,
  thread: CodexThread,
  history: Awaited<ReturnType<typeof wordsAfter>>,
  target: { cwd: string; provider: string },
): Promise<'share' | 'alone' | 'cancel'> {
  const prior = thread.sharedWith
  const sameTarget = prior?.cwd === target.cwd && prior.provider === target.provider
  if (!history.words && (!prior || sameTarget)) return 'share'
  if (!history.reset && thread.seen && sameTarget) return 'share'
  const question = [
    history.words ? ui.shareQuestion(history.words.length) : ui.reuse,
    ui.target(target.provider, target.cwd),
    ui.sharing,
    ui.sharingTip,
  ].join('\n\n')
  const answer = await askQuestion($, ui, question, [ui.share, ui.alone, ui.cancel])
  if (answer === ui.share) return 'share'
  if (answer === ui.alone) return 'alone'
  return 'cancel'
}

/** Codexを起動せず、今見えている会話のうち次の依頼に添える部分だけを表示する。 */
export async function previewContext($: EngineInterface, ui: UI, isAlone: boolean, prompt: string, readOnly: boolean, seen?: string) {
  const { words, omitted } = isAlone ? { words: '', omitted: 0 } : await wordsAfter($, ui, seen)
  const content = [words, prompt].filter(Boolean).join('\n\n')
  // 会話にコードや画像リンクが含まれていても、そのまま文字として表示する。
  const fence = '`'.repeat(Math.max(3, ...(content.match(/`+/g) ?? []).map(run => run.length + 1)))
  return [
    readOnly ? `${ui.preview} · ${ui.readOnly}` : ui.preview,
    isAlone ? ui.noContext : ui.count(words.length),
    omitted ? ui.omitted(omitted) : '',
    seen ? ui.resumeTip : '',
    content ? `${fence}\n${content}\n${fence}` : '',
  ].filter(Boolean).join('\n\n')
}
