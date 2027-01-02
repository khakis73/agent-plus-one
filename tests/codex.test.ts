import { describe, expect, mock, test, type TestBody } from 'claude-code/testing'
import type { On } from 'claude-code'
import type { Message } from '../hooks/client'

type Engine = Parameters<TestBody>[0]
type Row = { role: 'user' | 'assistant'; text: string; uuid: string }

const CWD = '/work'
const SHARE = 'Share in this chat'
const MAIN = { threadId: 'T1', turnId: 'U1' }

const codex = ($: Engine, args: string) =>
  $.command.run({ command: 'plus-one', args, origin: { kind: 'composer' }, presentation: { isFullscreen: false, columns: 80 } })

/** 読み取り専用の指示と依頼文だけで、会話が混ざっていないこと。 */
const readOnlyPrompt = (prompt: string) => new RegExp(`^\\[This request only: inspect only\\.[^\\n]*\\]\\n\\n${prompt}$`)

const ran = (command: string, type = 'unknown'): Message => ({ method: 'item/completed', params: { ...MAIN, item: { type: 'commandExecution', id: 'c1', command, status: 'completed', commandActions: [{ type, command }] } } })

/** Codexから何も届かない時間。 */
const quiet = (ms: number): Message => ({ method: 'test/quiet', params: { ms } })

/** filesは、コミットとの差があるファイルと内容。 */
type Repo = { /** nullなら、コミットを直接開いている。 */ branch?: string | null; head?: string; files?: Record<string, string>; committed?: string[]; prefix?: string }
function inRepo(argv: string[], state?: Repo): string | null | undefined {
  if (!state) return undefined
  const { branch = 'main', head = 'h1', files = {}, committed = [], prefix = '' } = state
  const list = (entries: string[]) => entries.map(entry => `${entry}\0`).join('')
  if (argv[0] === 'cksum') return argv.slice(1).flatMap(path => files[path.slice('/repo/'.length)] ? [`${files[path.slice('/repo/'.length)]} 1 ${path}\n`] : []).join('')
  if (argv.includes('--show-toplevel')) return `/repo\n${prefix}\n`
  if (argv.includes('symbolic-ref')) return branch === null ? null : `${branch}\n`
  if (argv.includes('HEAD')) return `${head}\n`
  if (argv.includes('status')) return list(Object.keys(files).map(path => ` M ${path}`))
  if (argv.includes('diff')) return list(committed)
  return undefined
}

const row = (role: Row['role'], text: string, uuid: string): Row => ({ role, text, uuid })
const says = (text: string, more: object = {}): Message => ({ method: 'item/completed', params: { ...MAIN, item: { type: 'agentMessage', text, questions: null }, ...more } })
const asksToRun = (command: string): Message => ({ id: 'r1', method: 'item/commandExecution/requestApproval', params: { ...MAIN, itemId: 'c1', command, reason: 'テストのため' } })
const asksToEdit = (changes: object[], more: object = {}): Message[] => [
  { method: 'item/started', params: { ...MAIN, item: { type: 'fileChange', id: 'f1', status: 'inProgress', changes } } },
  { id: 'r1', method: 'item/fileChange/requestApproval', params: { ...MAIN, itemId: 'f1', ...more } },
]
const done = (status = 'completed', error: object | null = null, id = 'U1'): Message => ({ method: 'turn/completed', params: { threadId: 'T1', turn: { id, status, error } } })

/**
 * `codex app-server` の代役。turnsの台本を1通ずつ送り、許可要求と質問のところでは
 * プラグインの返事が届くまで止まる。返事をしなければ、本物と同じく先へ進まない。
 */
function world(on: On, { turns = [[says('ok'), done()]], answers = [], rows = [], installed = true, resumable = true, ignoreRead = false, isOver = false, crash = '', scratchpad = '/scratch', repo = [], config = { model: 'gpt-default', model_reasoning_effort: 'max' }, store = {} }: {
  turns?: Message[][]
  answers?: (string | undefined)[]
  rows?: Row[]
  installed?: boolean
  resumable?: boolean
  ignoreRead?: boolean
  /** 言葉を届けようとした時点で、Codexのターンがもう終わっている。 */
  isOver?: boolean
  crash?: string
  scratchpad?: string
  /** 依頼の前と後のGitの状態。空ならGitの管理外。 */
  repo?: Repo[]
  config?: { model: string | null; model_reasoning_effort: string | null }
  /** 前の会話で保存した値。 */
  store?: Record<string, unknown>
} = {}) {
  mock.store(on, store)
  const place = { cwd: CWD, provider: 'openai' }
  const files = new Map<string, string>()
  /** 尋ねた時点で置いてあったファイル。 */
  const shown: Record<string, string>[] = []
  const sent: Message[] = []
  const asked: string[] = []
  const buttons: string[][] = []
  const outbox: Message[] = []
  let script: Message[] = []
  let started = 0
  const play = () => {
    for (let message; (message = script.shift()); ) {
      outbox.push(message)
      if (message.id !== undefined || message.params?.item?.questions) return
    }
  }

  const clock = mock.clock(on)
  const statuses: (string | undefined)[] = []
  on('ui.status', (_, e) => {
    statuses.push((e as unknown as { text?: string }).text)
    return { value: undefined }
  })
  on('session.info', () => ({ value: { scratchpadDir: scratchpad || undefined } as never }))
  on('fs.write', (_, e) => {
    const { path, text } = e as unknown as { path: string; text: string }
    files.set(path, text)
    return { value: undefined }
  })
  on('fs.remove', (_, e) => {
    files.delete((e as unknown as { path: string }).path)
    return { value: undefined }
  })
  on('session.cwd', () => ({ value: place.cwd }))
  on('process.run', (_, e) => {
    const { argv } = e as unknown as { argv: string[] }
    const stdout = argv[0] === '/bin/sh' ? (installed ? '/fake/codex' : '') : inRepo(argv, repo[started ? 1 : 0])
    return { value: { exitCode: stdout === undefined ? 128 : stdout === null ? 1 : 0, stdout: stdout ?? '', stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }
  })
  on('process.open', () => ({ value: {} }))
  on('process.close', () => ({ value: undefined }))
  on('process.send', (_, e) => {
    const message = JSON.parse((e as unknown as { text: string }).text) as Message
    sent.push(message)
    const reply = (result: object) => outbox.push({ id: message.id, result })
    if (message.method === 'initialize') reply({})
    else if (message.method === 'thread/start' || message.method === 'thread/resume') {
      if (message.method === 'thread/resume' && !resumable) outbox.push({ id: message.id, error: { message: 'no such thread' } })
      else {
        const locked = !ignoreRead && message.params.sandbox === 'read-only'
        const cwd = message.params.cwd ?? CWD
        reply({
          thread: { id: message.params.ephemeral ? 'temporary' : 'T1' }, cwd, modelProvider: place.provider,
          approvalPolicy: message.params.approvalPolicy ?? 'on-request', approvalsReviewer: 'user',
          sandbox: locked ? { type: 'readOnly', networkAccess: false } : { type: cwd === CWD ? 'workspaceWrite' : 'readOnly' },
        })
      }
    }
    else if (message.method === 'config/read') reply({ config })
    else if (message.method === 'model/list') reply({ data: [{ model: 'gpt-default', isDefault: true, defaultReasoningEffort: 'medium', supportedReasoningEfforts: [{ reasoningEffort: 'low' }, { reasoningEffort: 'max' }] }, { model: 'gpt-old', hidden: true, isDefault: false, defaultReasoningEffort: 'high', supportedReasoningEfforts: [] }, { model: 'gpt-small', isDefault: false, defaultReasoningEffort: 'low', supportedReasoningEfforts: [] }] })
    else if (message.method === 'turn/start') {
      reply({ turn: { id: `U${++started}` } })
      script = [...(turns.shift() ?? [])]
      play()
    } else if (message.method === 'turn/steer') {
      isOver ? outbox.push(done(), { id: message.id, error: { message: 'no active turn' } }) : reply({})
      if (!isOver) play()
    } else if (message.method === 'turn/interrupt') {
      reply({})
      outbox.push(done('interrupted'))
    } else if (!message.method) play()
    return { value: undefined }
  })
  on('process.read', async () => {
    if (crash) {
      const text = crash
      crash = ''
      return { value: { stream: 'stderr' as const, text } }
    }
    let next = outbox.shift()
    if (next?.method === 'test/quiet') {
      await clock.sleep(next.params.ms)
      next = outbox.shift()
    }
    if (!next) return { value: { exit: { code: 1, signal: null } } }
    return { value: { stream: 'stdout' as const, text: `${JSON.stringify(next)}\n` } }
  })
  on('session.messages', (_, e) => {
    const { after } = e as { after?: string }
    const from = after ? rows.findIndex(r => r.uuid === after) : -1
    if (after && from < 0) return { value: { deny: 'gone' } as never }
    return { value: rows.slice(from + 1).map(r => ({ ...r, toolUses: [] })) as never }
  })
  on('tool.call', { tool: 'AskUserQuestion' }, (_, e) => {
    const { questions } = e as unknown as { questions: { question: string; options: { label: string }[] }[] }
    const question = questions[0]?.question ?? ''
    buttons.push(questions[0]?.options.map(option => option.label) ?? [])
    asked.push(question)
    shown.push(Object.fromEntries(files))
    const answer = answers.shift()
    return answer === undefined ? { deny: 'dismissed' } : { result: { questions, answers: { [question]: answer } } as never }
  })

  const of = (method: string) => sent.filter(m => m.method === method).map(m => m.params)
  const promptOf = (turn: number) => String(of('turn/start')[turn]?.input[0].text)
  const replies = () => sent.filter(m => !m.method)
  return { clock, statuses, place, config, asked, buttons, shown, files, of, promptOf, replies, rows }
}

describe('会話の文脈', () => {
  test('初回はそれまでの発言をすべて渡し、最後の返答だけを受け取る', async ($, on) => {
    const { promptOf, of } = world(on, {
      turns: [[says('調べます'), says('結論はA'), done()]],
      answers: [SHARE],
      rows: [row('user', '前提の話<system-reminder>内部情報</system-reminder>', 'a'), row('assistant', 'はい', 'b')],
    })
    const { text } = await codex($, 'AかBか')
    expect(text).toContain('結論はA')
    expect(text).not.toContain('調べます')
    expect(promptOf(0)).toContain('User: 前提の話\n\nClaude: はい')
    expect(promptOf(0)).toContain('AかBか')
    expect(promptOf(0)).not.toContain('内部情報')
    expect(of('turn/start')[0].effort).toBe('max')
  })

  test('2回目は同じスレッドに、増えた発言だけを渡す', async ($, on) => {
    const { promptOf, of, rows, asked } = world(on, { answers: [SHARE], turns: [[says('1'), done()], [says('2'), done('completed', null, 'U2')]], rows: [row('user', '最初の話', 'a')] })
    await codex($, '--model gpt-small --effort low 質問1')
    rows.push(row('user', '<command-name>/plus-one</command-name>\n<command-args>質問1</command-args>', 'b'), row('user', '<command-name>/codex</command-name>\n<command-args>旧名の質問</command-args>', 'b2'), row('user', '次の話', 'c'))
    await codex($, '質問2')

    expect(asked.length).toBe(1)
    expect(of('thread/start').length).toBe(1)
    expect(of('thread/resume')[0].threadId).toBe('T1')
    expect(promptOf(1)).toContain('User: 次の話')
    expect(promptOf(1)).not.toContain('最初の話')
    expect(promptOf(1)).not.toContain('質問1')
    expect(promptOf(1)).not.toContain('旧名の質問')
    // 前回だけの--modelと--effortを持ち越さない。
    expect(of('turn/start').map(turn => [turn.model, turn.effort])).toEqual([['gpt-small', 'low'], ['gpt-default', 'max']])
  })

  test('スレッドが消えていたら、新しいスレッドで会話を伝え直す', async ($, on) => {
    const { promptOf, of, asked } = world(on, { answers: [SHARE, SHARE], turns: [[says('1'), done()], [says('2'), done('completed', null, 'U2')]], rows: [row('user', '最初の話', 'a')], resumable: false })
    await codex($, '質問1')
    await codex($, '質問2')
    expect(asked.length).toBe(2)
    expect(of('thread/start').length).toBe(2)
    expect(promptOf(1)).toContain('最初の話')
  })

  test('会話が圧縮されて目印が消えたら、残りを送り直す', async ($, on) => {
    const { promptOf, rows, asked } = world(on, { answers: [SHARE, SHARE], turns: [[says('1'), done()], [says('2'), done('completed', null, 'U2')]], rows: [row('user', '最初の話', 'a')] })
    await codex($, '質問1')
    rows.splice(0, 1, row('user', '要約', 'z'))
    await codex($, '質問2')
    expect(asked.length).toBe(2)
    expect(promptOf(1)).toContain('User: 要約')
  })

  test('作業フォルダを移ったら、移った先の権限とともにCodexに伝える', async ($, on) => {
    const { place, of } = world(on, { turns: [[says('a'), done()], [says('b'), done('completed', null, 'U2')]] })
    await codex($, '質問')
    place.cwd = '/moved'
    await codex($, '質問')
    expect(of('turn/start')[0].cwd).toBe(undefined)
    expect(of('turn/start')[1]).toMatchObject({ threadId: 'T1', cwd: '/moved', approvalPolicy: 'on-request', approvalsReviewer: 'user', sandboxPolicy: { type: 'readOnly' } })
  })

  test('ブランチが変わったら1回だけCodexに伝え、人にも見せる', async ($, on) => {
    const now: Repo = { branch: 'feature/a' }
    const turn = (n: number) => [says('ok'), done('completed', null, `U${n}`)]
    const { promptOf } = world(on, { repo: [now, now], turns: [1, 2, 3, 4, 5].map(turn) })
    expect((await codex($, '質問1')).text).not.toContain('branch')
    now.branch = 'feature/b'
    // 単発の依頼は前の話を知らないので、伝えない。次の依頼には残す。
    await codex($, '--no-context 単発')
    expect(promptOf(1)).toBe('単発')
    expect((await codex($, '質問2')).text).toContain('feature/a → feature/b')
    expect(promptOf(2)).toMatch(/^\[The Git branch here changed from feature\/a to feature\/b [^\n]*\]\n\n質問2$/)
    expect((await codex($, '質問3')).text).not.toContain('branch')
    expect(promptOf(3)).toBe('質問3')
    now.branch = null
    await codex($, '質問4')
    expect(promptOf(4)).toContain('from feature/b to detached HEAD')
  })

  test('Codexが自分で切り替えたブランチや、別の作業場所のブランチは伝えない', async ($, on) => {
    const now: Repo = { branch: 'feature/b' }
    const { promptOf, place } = world(on, { repo: [{ branch: 'feature/a' }, now], turns: [1, 2, 3].map(n => [says('ok'), done('completed', null, `U${n}`)]) })
    await codex($, '質問1')
    await codex($, '質問2')
    expect(promptOf(1)).toBe('質問2')
    place.cwd = '/moved'
    now.branch = 'main'
    await codex($, '質問3')
    expect(promptOf(2)).toBe('質問3')
  })

  test('長い会話を省いたら、Codexにも人にも伝える', async ($, on) => {
    const { promptOf } = world(on, { answers: [SHARE], rows: [row('user', '最初の前提', 'a'), row('assistant', 'あ'.repeat(60_000), 'b'), row('user', '最後の発言', 'c')] })
    const { text } = await codex($, '質問')
    expect(promptOf(0)).not.toContain('最初の前提')
    expect(promptOf(0)).toContain('最後の発言')
    expect(promptOf(0)).toMatch(/oldest \d+ characters are omitted/)
    expect(text).toMatch(/Omitted \d+ characters/)
  })

  test('--no-contextは会話も続きのスレッドも使わない', async ($, on) => {
    const { promptOf, of } = world(on, { rows: [row('user', '最初の話', 'a')] })
    await codex($, '--no-context 単発の質問')
    expect(promptOf(0)).toBe('単発の質問')
    expect(of('thread/start')[0].ephemeral).toBe(true)
  })
})

describe('共有の許可', () => {
  test('閉じる・中止・自由入力では送らず、許可した回だけ共有する', async ($, on) => {
    const { asked, of, promptOf } = world(on, { answers: [undefined, 'Cancel', '任意の文章', SHARE], rows: [row('user', '未公開の設計', 'a')] })
    for (let i = 0; i < 3; i++) {
      const result = await codex($, '質問')
      expect(result.text).toContain('Nothing was sent')
      expect(of('turn/start')).toEqual([])
    }
    expect(asked[0]).toContain('openai')
    expect(asked[0]).toContain('12 characters')
    expect(asked[0]).not.toContain('未公開の設計')
    await codex($, '質問')
    expect(promptOf(0)).toContain('未公開の設計')
  })

  test('今回だけ共有しない場合は一時スレッドで依頼し、次回は改めて尋ねる', async ($, on) => {
    const { asked, of, promptOf } = world(on, {
      answers: ['Prompt only this time', SHARE], rows: [row('user', '秘密', 'a')],
      turns: [[done()], [done('completed', null, 'U2')]],
    })
    await codex($, '--read 質問')
    expect(promptOf(0)).toMatch(readOnlyPrompt('質問'))
    expect(of('turn/start')[0]).toMatchObject({ threadId: 'temporary', sandboxPolicy: { type: 'readOnly' } })
    await codex($, '質問2')
    expect(asked.length).toBe(2)
    expect(promptOf(1)).toContain('秘密')
  })

  test('共有する発言が初めて現れた時点で尋ねる', async ($, on) => {
    const { asked, rows, of } = world(on)
    await codex($, '質問')
    expect(asked).toEqual([])
    rows.push(row('assistant', '後から追加', 'a'))
    await codex($, '質問2')
    expect(asked.length).toBe(1)
    expect(of('turn/start').length).toBe(1)
  })

  test('スレッド再開に失敗しても、許可がなければ履歴と依頼文を再送しない', async ($, on) => {
    const { of } = world(on, { rows: [row('user', '前提', 'a')], answers: [SHARE, 'Cancel'], resumable: false })
    await codex($, '質問')
    await codex($, '質問2')
    expect(of('turn/start').length).toBe(1)
  })

  test('同期位置を失ったときは許可なく再送しない', async ($, on) => {
    const { of, rows } = world(on, { rows: [row('user', '前提', 'a')], answers: [SHARE, 'Cancel'] })
    await codex($, '質問')
    rows.splice(0, 1, row('user', '要約', 'b'))
    await codex($, '質問2')
    expect(of('turn/start').length).toBe(1)
  })

  test('作業場所や提供元が変われば再度尋ねる', async ($, on) => {
    const { place, rows, of, asked } = world(on, { rows: [row('user', '前提', 'a')], answers: [SHARE, 'Cancel', 'Cancel'] })
    await codex($, '質問')
    rows.push(row('user', '追加の話', 'b'))
    place.cwd = '/moved'
    await codex($, '質問2')
    expect(asked[1]).toContain('/moved')
    place.cwd = CWD
    place.provider = 'other'
    await codex($, '質問3')
    expect(asked[2]).toContain('other')
    expect(of('turn/start').length).toBe(1)
  })
})

describe('読み取り専用', () => {
  const locked = { sandbox: 'read-only', approvalPolicy: 'never' }
  const policy = { sandboxPolicy: { type: 'readOnly', networkAccess: false }, approvalPolicy: 'never' }

  test('プレビューは読み取り専用を表示するだけで共有も接続もしない', async ($, on) => {
    const { asked, of } = world(on, { rows: [row('user', '前提', 'a')] })
    expect((await codex($, '--read --preview')).text).toContain('Read-only')
    expect(asked).toEqual([])
    expect(of('initialize')).toEqual([])
  })

  test('初回と再開時に適用し、通常の依頼では元のフォルダの設定に戻す', async ($, on) => {
    const { of } = world(on, { turns: [[done()], [done('completed', null, 'U2')], [done('completed', null, 'U3')]] })
    expect((await codex($, '--read 調査')).text).toContain('Read-only')
    await codex($, '--read 続き')
    await codex($, '実装')
    expect(of('thread/start')[0]).toMatchObject(locked)
    expect(of('thread/resume')[0]).toMatchObject(locked)
    expect(of('turn/start')[0]).toMatchObject(policy)
    expect(of('turn/start')[1]).toMatchObject(policy)
    expect(of('turn/start')[2]).toMatchObject({ threadId: 'T1', sandboxPolicy: { type: 'workspaceWrite' }, approvalPolicy: 'on-request' })
  })

  test('制限の指示はその依頼だけに付け、次の編集の依頼に残さない', async ($, on) => {
    const { of, promptOf } = world(on, { turns: [[done()], [done('completed', null, 'U2')]] })
    await codex($, '--read 調査')
    await codex($, '実装')
    expect(promptOf(0)).toMatch(readOnlyPrompt('調査'))
    expect(promptOf(1)).toBe('実装')
    const [started, resumed] = [of('thread/start')[0], of('thread/resume')[0]].map(params => (params as any).developerInstructions)
    expect(started).toBe(resumed)
    expect(started).not.toMatch(/inspect only/i)
  })

  test('読み取り専用を確認できなければ新規でも再開でも送信しない', async ($, on) => {
    const { of } = world(on, { ignoreRead: true })
    expect((await codex($, '--read --no-context 確認')).text).toContain('request was not sent')
    await codex($, '通常の質問')
    expect((await codex($, '--read 確認')).text).toContain('request was not sent')
    expect(of('turn/start').length).toBe(1)
  })

  test('追加の実行・編集・権限を許可せず、単発でも履歴を共有しない', async ($, on) => {
    const { replies, of, asked, promptOf } = world(on, {
      turns: [[asksToRun('npm test'), ...asksToEdit([{ path: '/work/a', kind: { type: 'add' }, diff: 'x' }]),
        { id: 'r3', method: 'item/permissions/requestApproval', params: MAIN }, done()]],
      rows: [row('user', '秘密', 'a')], answers: ['Allow once'],
    })
    await codex($, '--no-context --read 確認')
    expect(asked).toEqual([])
    expect(promptOf(0)).toMatch(readOnlyPrompt('確認'))
    expect(of('thread/start')[0]).toMatchObject({ ...locked, ephemeral: true })
    expect(replies().map(r => r.result)).toEqual([{ decision: 'decline' }, { decision: 'decline' }, { permissions: {}, scope: 'turn' }])
  })

  test('質問の回答から新しいターンを開始しても読み取り専用を維持する', async ($, on) => {
    const question = says('', { item: { type: 'agentMessage', questions: [{ title: '対象は？', options: ['A', 'B'] }] } })
    const { of } = world(on, { turns: [[question], [done('completed', null, 'U2')]], answers: ['A'], isOver: true })
    await codex($, '--read 調査')
    expect(of('turn/start')[1]).toMatchObject(policy)
  })
})

describe('送信前の確認', () => {
  test('プレビューだけならCLIを起動せず、次の送信位置も変えない', async ($, on) => {
    const { rows, of, promptOf } = world(on, {
      answers: [SHARE],
      rows: [row('user', '最初の話', 'a')],
      turns: [[says('1'), done()], [says('2'), done('completed', null, 'U2')]],
    })
    const result = await codex($, '--preview 相談')
    expect(result.text).toContain('User: 最初の話')
    expect(result.text).toContain('相談')
    expect(result.isTextDisplayOnly).toBe(true)
    expect(of('initialize')).toEqual([])
    await codex($, '質問1')
    expect(promptOf(0)).toContain('最初の話')
    rows.push(row('assistant', '新しい話', 'b'))
    const { text } = await codex($, '--preview')
    expect(text).toContain('新しい話')
    expect(text).not.toContain('最初の話')
    await codex($, '質問2')
    expect(promptOf(1)).toContain('新しい話')
    expect(of('initialize').length).toBe(2)
  })

  test('単発のプレビューに履歴を含めない', async ($, on) => {
    const { of } = world(on, { installed: false, rows: [row('user', '秘密', 'a')] })
    const { text } = await codex($, '--preview --no-context 質問')
    expect(text).not.toContain('秘密')
    expect(text).toContain('質問')
    expect(of('initialize')).toEqual([])
  })

  test('オプションの誤記や値の欠落では何も送らない', async ($, on) => {
    const { of } = world(on, { rows: [row('user', '秘密', 'a')] })
    for (const args of ['--no-contex 質問', '--model --no-context 質問', '--effort=', '--preview=false']) {
      expect((await codex($, args)).text).toContain('Usage')
    }
    expect(of('initialize')).toEqual([])
  })

  test('-- 以降はオプションに見えても依頼文として扱う', async ($, on) => {
    const { promptOf } = world(on)
    await codex($, '--no-context -- --help の意味は？')
    expect(promptOf(0)).toBe('--help の意味は？')
  })
})

describe('モデルと推論の深さ', () => {
  test('引数なしなら、既定と選べるモデルを一覧し、推論はさせない', async ($, on) => {
    const { of } = world(on)
    const { text } = await codex($, '')
    expect(text).toContain('Default: gpt-default · max')
    expect(text).toContain('Models: gpt-default, gpt-small')
    expect(text).toContain('low, max')
    expect(of('turn/start').length).toBe(0)
  })

  test('全角スペースで区切っても、=でつないでも読める', async ($, on) => {
    const { of, promptOf } = world(on)
    await codex($, '--model　gpt-small --effort=high --no-context　質問')
    expect(of('turn/start')[0].model).toBe('gpt-small')
    expect(of('turn/start')[0].effort).toBe('high')
    expect(promptOf(0)).toBe('質問')
  })

  test('省いた指定は毎回いまの設定から決め、前回の指定も古い設定も引き継がない', async ($, on) => {
    const { of, config } = world(on, { turns: [[says('a'), done()], [says('b'), done('completed', null, 'U2')], [says('c'), done('completed', null, 'U3')]] })
    await codex($, '--model gpt-small --effort low 質問')
    Object.assign(config, { model: 'gpt-new', model_reasoning_effort: 'high' })
    await codex($, '質問')
    Object.assign(config, { model: null, model_reasoning_effort: null })
    await codex($, '質問')
    expect(of('turn/start').map(({ model, effort }) => [model, effort])).toEqual([['gpt-small', 'low'], ['gpt-new', 'high'], ['gpt-default', 'medium']])
  })

  test('--settingsで選んだ既定は以後の依頼に使い、その回の指定が優先する', async ($, on) => {
    const { of, asked, buttons } = world(on, {
      answers: ['gpt-default', 'low'],
      turns: [[says('a'), done()], [says('b'), done('completed', null, 'U2')]],
    })
    const { text, isTextDisplayOnly } = await codex($, '--settings')
    expect(text).toContain('Default set to gpt-default · low')
    expect(isTextDisplayOnly).toBe(true)
    expect(asked[0]).toContain('Now: gpt-default · max')
    // ボタンにない名前も、入力すれば固定できる。
    expect(buttons).toEqual([['Follow Codex (now gpt-default)', 'gpt-small'], ['Follow Codex (now max)', 'low']])
    expect(of('turn/start')).toEqual([])
    expect((await codex($, '')).text).toContain('Default: gpt-default · low (from Agent +1')
    await codex($, '--no-context 質問')
    await codex($, '--no-context --effort max 質問')
    expect(of('turn/start').map(({ model, effort }) => [model, effort])).toEqual([['gpt-default', 'low'], ['gpt-default', 'max']])
  })

  test('前の会話で保存した既定を使い、Codexの設定に従うよう戻せる', async ($, on) => {
    const { of } = world(on, { store: { defaults: { model: 'gpt-old', effort: 'high' } }, answers: ['Follow Codex (now gpt-default)', 'Follow Codex (now max)'] })
    expect((await codex($, '')).text).toContain('Default: gpt-old · high')
    expect((await codex($, '--settings')).text).toContain('Default set to gpt-default · max')
    await codex($, '--no-context 質問')
    expect(of('turn/start')[0].model).toBe('gpt-default')
    expect((await codex($, '')).text).toContain('from your Codex settings')
  })

  test('--settingsに値を付ければ尋ねずに保存し、付けなかった方は残す', async ($, on) => {
    const { asked } = world(on, { store: { defaults: { effort: 'low' } } })
    expect((await codex($, '--settings --model gpt-default')).text).toContain('gpt-default · low')
    expect((await codex($, '--effort max --settings')).text).toContain('gpt-default · max')
    expect(asked).toEqual([])
  })

  test('閉じたり、ない名前を入れたりしたら、既定を変えない', async ($, on) => {
    world(on, { store: { defaults: { model: 'gpt-old', effort: 'high' } }, answers: [undefined, 'gpt-default', undefined, 'gpt-typo'] })
    for (const args of ['--settings', '--settings', '--settings', '--settings --model gpt-typo', '--settings --model gpt-default --effort high']) {
      expect((await codex($, args)).text).toContain('not changed')
    }
    for (const args of ['--settings 質問', '--settings --read', '--settings --preview']) expect((await codex($, args)).text).toContain('Usage')
    expect((await codex($, '')).text).toContain('Default: gpt-old · high')
  })

  test('保存した深さを使えないモデルでは、そのモデルの標準にする', async ($, on) => {
    const { of } = world(on, { store: { defaults: { model: 'gpt-small', effort: 'high' } } })
    await codex($, '--no-context --model gpt-default 質問')
    expect(of('turn/start')[0].effort).toBe('max')
  })

  test('壊れた保存値は無視する', async ($, on) => {
    world(on, { store: { defaults: { model: 3, effort: null } } })
    expect((await codex($, '')).text).toContain('Default: gpt-default · max')
  })

  test('結果には、実際に答えたモデルを載せる', async ($, on) => {
    const rerouted = { method: 'model/rerouted', params: { ...MAIN, fromModel: 'gpt-default', toModel: 'gpt-other' } }
    world(on, { turns: [[rerouted, says('ok'), done()]] })
    expect((await codex($, '質問')).text).toContain('Codex · gpt-other · max')
  })
})

describe('許可と質問', () => {
  test('許可すると、Codexがそのまま続ける', async ($, on) => {
    const { asked, replies } = world(on, { turns: [[asksToRun('npm test'), says('全件合格'), done()]], answers: ['Allow once'] })
    const { text, context } = await codex($, 'テストして')
    expect(asked[0]).toContain('npm test')
    expect(asked[0]).toContain('テストのため')
    expect(replies()[0]).toEqual({ id: 'r1', result: { decision: 'accept' } })
    expect(text).toContain('全件合格')
    expect(context?.[0]).toContain('may have changed files')
  })

  for (const [answer, decision] of [['Allow for session', 'acceptForSession'], ['Deny', 'decline']] as const) {
    test(`「${answer}」は${decision}として伝わる`, async ($, on) => {
      const { replies, of } = world(on, { turns: [[asksToRun('npm test'), says('ok'), done()]], answers: [answer] })
      await codex($, 'テストして')
      expect(replies()[0]?.result).toEqual({ decision })
      expect(of('turn/steer').length).toBe(0)
    })
  }

  test('文章で答えると、拒否したうえで追加の指示として届く', async ($, on) => {
    const { replies, of } = world(on, { turns: [[asksToRun('npm test'), says('ok'), done()]], answers: ['pnpmを使って'] })
    await codex($, 'テストして')
    expect(replies()[0]?.result).toEqual({ decision: 'decline' })
    expect(of('turn/steer')[0].input[0].text).toBe('pnpmを使って')
    expect(of('turn/steer')[0].expectedTurnId).toBe('U1')
  })

  test('ダイアログを閉じると中止する', async ($, on) => {
    const { replies } = world(on, { turns: [[asksToRun('npm test'), done('interrupted')]], answers: [undefined] })
    expect((await codex($, 'テストして')).text).toContain('stopped')
    expect(replies()[0]?.result).toEqual({ decision: 'cancel' })
  })

  test('編集の許可では差分を見せ、変えたファイルを結果に載せる', async ($, on) => {
    const change = { type: 'fileChange', id: 'f1', status: 'completed', changes: [{ path: `${CWD}/calc.py`, kind: { type: 'update' }, diff: '-a - b\n+a + b\n' }] }
    const { asked } = world(on, {
      turns: [[
        { method: 'item/started', params: { ...MAIN, item: change } },
        { id: 'r1', method: 'item/fileChange/requestApproval', params: { ...MAIN, itemId: 'f1' } },
        { method: 'item/completed', params: { ...MAIN, item: change } },
        says('直した'),
        done(),
      ]],
      answers: ['Allow once'],
    })
    const { text } = await codex($, '直して')
    expect(asked[0]).toContain('[Update] calc.py')
    expect(asked[0]).toContain('-a - b\n+a + b')
    expect(text).toContain('Edited: calc.py')
  })

  test('Codexの質問に答えると続き、質問文は結果に混ざらない', async ($, on) => {
    const question = says('どちら?', { item: { type: 'agentMessage', text: 'どちら?', questions: [{ title: 'どちらにしますか？', options: ['赤', '青'] }] } })
    const { asked, of } = world(on, { turns: [[question, says('赤で進めた'), done()]], answers: ['赤'] })
    const { text } = await codex($, '塗って')
    expect(asked[0]).toContain('どちらにしますか')
    expect(of('turn/steer')[0].input[0].text).toContain('→ 赤')
    expect(text).toContain('赤で進めた')
  })

  test('長い差分は切り詰め、ファイル名はすべて見せる', async ($, on) => {
    const added = (name: string) => ({ path: `${CWD}/${name}`, kind: { type: 'add' }, diff: Array.from({ length: 50 }, (_, i) => `+${name} ${i}`).join('\n') })
    const item = { type: 'fileChange', id: 'f1', status: 'inProgress', changes: [added('a.txt'), added('b.txt')] }
    const { asked, shown, files } = world(on, {
      turns: [[{ method: 'item/started', params: { ...MAIN, item } }, { id: 'r1', method: 'item/fileChange/requestApproval', params: { ...MAIN, itemId: 'f1' } }, says('ok'), done()]],
      answers: ['Allow once'],
    })
    await codex($, '作って')
    expect(asked[0]).toContain('[Add] a.txt\n[Add] b.txt')
    expect(asked[0]).toContain('… (70 more lines)')
    expect(asked[0]?.split('\n').length).toBeLessThan(46)
    expect(asked[0]).toContain('Full diff: /scratch/codex-f1.diff')
    expect(shown[0]?.['/scratch/codex-f1.diff']).toContain('+b.txt 49')
    expect(files.size).toBe(0)
  })

  test('全文を置く場所がなければ、差分を省略せずに見せる', async ($, on) => {
    const diff = Array.from({ length: 50 }, (_, i) => `+line ${i}`).join('\n')
    const { asked } = world(on, { turns: [[...asksToEdit([{ path: `${CWD}/a.txt`, kind: { type: 'add' }, diff }]), says('ok'), done()]], answers: ['Allow once'], scratchpad: '' })
    await codex($, '作って')
    expect(asked[0]).toContain('+line 49')
    expect(asked[0]).not.toContain('more lines')
  })

  test('コマンドの実行場所と接続先を見せる', async ($, on) => {
    const request = asksToRun('curl example.com')
    Object.assign(request.params, { cwd: '/elsewhere', networkApprovalContext: { host: 'example.com', protocol: 'https' } })
    const { asked } = world(on, { turns: [[request, says('ok'), done()]], answers: ['Allow once'] })
    await codex($, '取得して')
    for (const part of ['curl example.com', 'Directory: /elsewhere', 'Destination: example.com (https)']) expect(asked[0]).toContain(part)
  })

  test('編集の理由、移動先、書き込み範囲の拡大を見せる', async ($, on) => {
    const changes = [{ path: `${CWD}/a.txt`, kind: { type: 'update', move_path: '/outside/b.txt' }, diff: '' }]
    const { asked } = world(on, { turns: [[...asksToEdit(changes, { reason: '整理', grantRoot: '/outside' }), says('ok'), done()]], answers: ['Allow once'] })
    await codex($, '動かして')
    for (const part of ['[Move] a.txt → /outside/b.txt', 'Reason: 整理', 'future writes throughout this directory: /outside']) expect(asked[0]).toContain(part)
  })

  test('途中で変わった差分は、新しい方を見せる', async ($, on) => {
    const change = (diff: string) => [{ path: `${CWD}/a.txt`, kind: { type: 'add' }, diff }]
    const [started, request] = asksToEdit(change('+old'))
    const updated: Message = { method: 'item/fileChange/patchUpdated', params: { ...MAIN, itemId: 'f1', changes: change('+new') } }
    const { asked } = world(on, { turns: [[started!, updated, request!, says('ok'), done()]], answers: ['Allow once'] })
    await codex($, '作って')
    expect(asked[0]).toContain('+new')
    expect(asked[0]).not.toContain('+old')
  })

  test('内容を示せない許可要求は、人に見せずに断り、結果で知らせる', async ($, on) => {
    const unknownCommand: Message = { id: 'r1', method: 'item/commandExecution/requestApproval', params: { ...MAIN, itemId: 'c1', command: null } }
    const unknownEdit: Message = { id: 'r2', method: 'item/fileChange/requestApproval', params: { ...MAIN, itemId: 'missing' } }
    const { asked, replies } = world(on, { turns: [[unknownCommand, unknownEdit, says('ok'), done()]], answers: ['Allow once', 'Allow once'] })
    const { text } = await codex($, '進めて')
    expect(asked.length).toBe(0)
    expect(replies().map(reply => reply.result)).toEqual([{ decision: 'decline' }, { decision: 'decline' }])
    expect(text).toContain('2 approval requests with missing details')
  })

  test('答える前にCodexが終わっていたら、続きとして始め直して答えを届ける', async ($, on) => {
    const question = says('', { item: { type: 'agentMessage', text: '', questions: [{ title: 'どちらにしますか？', options: ['赤', '青'] }] } })
    const { promptOf } = world(on, { turns: [[question], [says('赤にした'), done('completed', null, 'U2')]], answers: ['赤'], isOver: true })
    const { text } = await codex($, '塗って')
    expect(promptOf(1)).toContain('→ 赤')
    expect(text).toContain('赤にした')
  })

  test('選択肢のない質問も、5択以上の質問も尋ねられる', async ($, on) => {
    const questions = [{ title: '名前は？', options: null }, { title: 'どれ？', options: ['1', '2', '3', '4', '5'] }]
    const { asked, of } = world(on, { turns: [[says('', { item: { type: 'agentMessage', text: '', questions } }), says('ok'), done()]], answers: ['foo.ts', '5'] })
    await codex($, '作って')
    expect(asked[1]).toContain('- 5')
    expect(of('turn/steer')[0].input[0].text).toBe('名前は？\n→ foo.ts\n\nどれ？\n→ 5')
  })

  test('返事を待つ形の質問には、IDごとに答える', async ($, on) => {
    const ask = { id: 'r1', method: 'item/tool/requestUserInput', params: { ...MAIN, questions: [{ id: 'q1', question: 'どちら？', options: [{ label: '赤' }, { label: '青' }] }] } }
    const { replies } = world(on, { turns: [[ask, says('ok'), done()]], answers: ['青'] })
    await codex($, '塗って')
    expect(replies()[0]?.result).toEqual({ answers: { q1: { answers: ['青'] } } })
  })

  test('質問に答えず閉じたら、待たせたままにせず止める', async ($, on) => {
    const question = says('', { item: { type: 'agentMessage', text: '', questions: [{ title: 'どちらにしますか？', options: ['赤', '青'] }] } })
    const { of } = world(on, { turns: [[question]], answers: [undefined] })
    expect((await codex($, '塗って')).text).toContain('stopped')
    expect(of('turn/interrupt').length).toBe(1)
  })

  test('対応していない要求には断りを返し、待たせない', async ($, on) => {
    const { replies } = world(on, { turns: [[{ id: 'r9', method: 'item/tool/call', params: MAIN }, says('ok'), done()]] })
    expect((await codex($, '質問')).text).toContain('ok')
    expect(replies()[0]?.error?.message).toContain('not supported')
  })
})

describe('シェルでの変更', () => {
  const shell = [ran("printf x >> README.md"), says('済み'), done()]
  const contextOf = (result: object) => String((result as { context?: string[] }).context)

  test('変えたファイルを結果に載せ、先にあった変更は含めない', async ($, on) => {
    world(on, { turns: [shell], repo: [{ files: { 'mine.ts': '1', 'both.ts': '1' } }, { files: { 'mine.ts': '1', 'both.ts': '2', 'new file.md': '1' } }] })
    const result = await codex($, '追加して')
    expect(result.text).toContain('Edited: both.ts, new file.md')
    expect(result.text).not.toContain('mine.ts')
    expect(contextOf(result)).toContain('read them again')
  })

  test('コミットや元に戻した変更も拾い、作業場所の外は絶対パスで示す', async ($, on) => {
    world(on, { turns: [shell], repo: [{ prefix: 'app/', files: { 'app/undone.ts': '1' } }, { prefix: 'app/', head: 'h2', committed: ['app/done.ts', 'lib/x.ts'] }] })
    expect((await codex($, 'コミットして')).text).toContain('Edited: done.ts, undone.ts, /repo/lib/x.ts')
  })

  test('Gitの管理外では、確認できないことを伝える', async ($, on) => {
    world(on, { turns: [shell] })
    const result = await codex($, '追加して')
    expect(result.text).toContain('could not check which files changed')
    expect(contextOf(result)).toContain('read them again')
  })

  test('読み取りだけのコマンドや、変更のないコマンドでは何も載せない', async ($, on) => {
    world(on, { turns: [[ran('cat a', 'read'), done()], [ran('npm test'), done('completed', null, 'U2')]], repo: [{}, {}] })
    for (const prompt of ['読んで', 'テストして']) {
      const { text } = await codex($, prompt)
      expect(text).not.toContain('Edited')
      expect(text).not.toContain('could not check')
    }
  })
})

describe('進捗の表示', () => {
  const item = (type: string, id: string, more: object, threadId = 'T1') => {
    const at = (method: string, status: string): Message => ({ method, params: { threadId, turnId: 'U1', item: { type, id, status, ...more } } })
    return { start: at('item/started', 'inProgress'), end: at('item/completed', 'completed'), declined: at('item/completed', 'declined'), failed: at('item/completed', 'failed') }
  }
  const shell = (id: string, command: string, action: object, threadId?: string) => item('commandExecution', id, { command, cwd: CWD, commandActions: [action] }, threadId)

  test('何も届かない間も経過時間を進め、終わったら消して止める', async ($, on) => {
    const { clock, statuses } = world(on, { turns: [[quiet(65_400), says('ok'), done()]] })
    const running = codex($, 'test')
    await clock.settle()
    expect(statuses.at(-1)).toBe('Codex · 0s · Thinking')
    await clock.advance(42_000)
    expect(statuses.at(-1)).toBe('Codex · 42s · Thinking')
    await clock.advance(23_400)
    expect((await running).text).toContain('65s')
    expect(statuses.at(-2)).toContain('1m 5s')
    expect(statuses.at(-1)).toBe(undefined)
    const { length } = statuses
    await clock.advance(5_000)
    expect(statuses.length).toBe(length)
  })

  test('作業の内容と済んだ数を見せ、同じファイルは1件と数える', async ($, on) => {
    const read = shell('c1', 'cat src/a.ts', { type: 'read', command: 'cat src/a.ts', name: 'a.ts', path: `${CWD}/src/a.ts` })
    const again = shell('c2', 'head src/a.ts', { type: 'read', command: 'head src/a.ts', name: 'a.ts', path: 'src/a.ts' })
    const search = shell('c3', 'rg refund', { type: 'search', command: 'rg refund', query: 'refund', path: null })
    const run = shell('c4', 'npm\n  test', { type: 'unknown', command: 'npm test' })
    const edit = item('fileChange', 'f1', { changes: [{ path: `${CWD}/src/a.ts`, kind: { type: 'update' }, diff: '+a' }] })
    const { statuses } = world(on, { turns: [[...[read, again, search, run, edit].flatMap(({ start, end }) => [start, end]), done()]] })
    await codex($, 'test')
    expect(statuses).toEqual([
      'Codex · 0s · Thinking',
      'Codex · 0s · Reading src/a.ts',
      'Codex · 0s · Thinking · 1 read',
      'Codex · 0s · Reading src/a.ts · 1 read',
      'Codex · 0s · Thinking · 1 read',
      'Codex · 0s · Searching refund · 1 read',
      'Codex · 0s · Thinking · 1 read',
      'Codex · 0s · Running: npm test · 1 read',
      'Codex · 0s · Thinking · 1 read, 1 command',
      'Codex · 0s · Editing src/a.ts · 1 read, 1 command',
      'Codex · 0s · Thinking · 1 read, 1 command, 1 edited',
      undefined,
    ])
  })

  test('同時に動く作業は、IDが同じでもスレッドごとに区別し、失敗は数えて拒否は数えない', async ($, on) => {
    const main = shell('c1', 'npm test', { type: 'unknown', command: 'npm test' })
    const sub = shell('c1', 'make', { type: 'unknown', command: 'make' }, 'T2')
    const { statuses } = world(on, { turns: [[main.start, sub.start, sub.declined, main.failed, done()]] })
    await codex($, 'test')
    expect(statuses).toEqual([
      'Codex · 0s · Thinking', 'Codex · 0s · Running: npm test', 'Codex · 0s · Running: make',
      'Codex · 0s · Running: npm test', 'Codex · 0s · Thinking · 1 command', undefined,
    ])
  })

  test('日本語でも表示し、途中で落ちても消す', async ($, on) => {
    const long = shell('c1', 'x'.repeat(200), { type: 'unknown', command: 'x' })
    const { statuses } = world(on, { turns: [[long.start]] })
    await codex($, '--lang ja')
    await codex($, 'test')
    expect(statuses[0]).toBe('Codex · 0秒 · 推論中')
    expect(statuses[1]).toContain('実行中: xxx')
    expect(statuses[1]?.endsWith('…')).toBe(true)
    expect(statuses.at(-1)).toBe(undefined)
  })
})

describe('終わり方', () => {
  test('サブエージェントの返答や終了を、本体のものと取り違えない', async ($, on) => {
    const other = { threadId: 'T2', turnId: 'U2' }
    world(on, { turns: [[
      says('本体の結論'),
      { method: 'item/completed', params: { ...other, item: { type: 'agentMessage', text: '下請けの報告', questions: null } } },
      { method: 'turn/completed', params: { threadId: 'T2', turn: { id: 'U2', status: 'failed', error: null } } },
      done(),
    ]] })
    const { text } = await codex($, '質問')
    expect(text).toContain('本体の結論')
    expect(text).not.toContain('下請け')
  })

  test('この依頼で使ったトークンと、利用枠の使用率を見せる', async ($, on) => {
    const usage = (total: number[], last: number[], more = {}): Message => {
      const of = ([inputTokens, cachedInputTokens, outputTokens]: number[]) => ({ inputTokens, cachedInputTokens, outputTokens })
      return { method: 'thread/tokenUsage/updated', params: { ...MAIN, tokenUsage: { total: of(total), last: of(last) }, ...more } }
    }
    const limits = (primary: object | null, secondary: object | null): Message => ({ method: 'account/rateLimits/updated', params: { rateLimits: { primary, secondary } } })
    world(on, { turns: [[
      usage([6000, 300, 30], [3000, 100, 10], { turnId: 'U0' }), // 再開の直後に届く、前回の分
      usage([10000, 400, 40], [4000, 100, 10]),
      limits({ usedPercent: 6, windowDurationMins: 300 }, { usedPercent: 14, windowDurationMins: 10080 }),
      usage([99, 0, 9], [99, 0, 9], { threadId: 'T2' }), // サブエージェント
      usage([15000, 500, 50], [5000, 100, 10]),
      limits({ usedPercent: 7, windowDurationMins: 300 }, null),
      says('ok'), done(),
    ]] })
    const { text } = await codex($, '質問')
    expect(text).toContain('Tokens: 9,000 in (200 cached), 20 out')
    expect(text).toContain('Plan limits used: 5h 7%, 7d 14%')
  })

  test('別の利用枠の数字を混ぜない', async ($, on) => {
    const limits = (rateLimits: object): Message => ({ method: 'account/rateLimits/updated', params: { rateLimits: { primary: null, secondary: null, ...rateLimits } } })
    world(on, { turns: [[
      limits({ limitId: 'codex', primary: { usedPercent: 6, windowDurationMins: 300 }, secondary: { usedPercent: 14, windowDurationMins: 10080 } }),
      limits({ limitId: 'codex_other', limitName: 'Other', primary: { usedPercent: 87, windowDurationMins: 90 } }),
      limits({ limitId: 'codex_other', primary: { usedPercent: 88, windowDurationMins: 90 } }), // 名前は省かれることがある
      limits({ limitId: null, primary: { usedPercent: 7, windowDurationMins: 300 } }), // IDがなければ通常枠
      limits({ limitId: 'codex_empty' }),
      says('ok'), done(),
    ]] })
    expect((await codex($, '質問')).text).toContain('Plan limits used: 5h 7%, 7d 14%; Other: 90m 88%')
  })

  test('利用枠の長さを丸めない', async ($, on) => {
    world(on, { turns: [[
      { method: 'account/rateLimits/updated', params: { rateLimits: { primary: { usedPercent: 1, windowDurationMins: 15 }, secondary: { usedPercent: 2, windowDurationMins: 120 } } } },
      says('ok'), done(),
    ]] })
    expect((await codex($, '質問')).text).toContain('Plan limits used: 15m 1%, 2h 2%')
  })

  test('使った量が届かなければ何も載せない', async ($, on) => {
    world(on, { turns: [[{ method: 'account/rateLimits/updated', params: { rateLimits: { primary: null, secondary: null } } }, says('ok'), done()]] })
    const { text } = await codex($, '質問')
    expect(text).not.toContain('Tokens')
    expect(text).not.toContain('limits')
  })

  test('Codexのエラーをそのまま見せる', async ($, on) => {
    world(on, { turns: [[done('failed', { message: 'usage limit reached' })]] })
    expect((await codex($, '質問')).text).toContain('usage limit reached')
  })

  test('途中で落ちたら理由を見せる', async ($, on) => {
    world(on, { turns: [[]], crash: 'panic: broken config' })
    expect((await codex($, '質問')).text).toContain('broken config')
  })

  test('Codexが無ければそう伝える', async ($, on) => {
    world(on, { installed: false })
    expect((await codex($, '質問')).text).toContain('not found')
  })
})

describe('Local commands', () => {
  test('ignore local assistant placeholders but preserve a matching user message', async ($, on) => {
    const { rows } = world(on, { rows: [row('assistant', 'No response requested.', 'a')] })
    expect((await codex($, '--preview')).text).toContain('0 characters')
    rows.push(row('user', 'No response requested.', 'b'))
    expect((await codex($, '--preview')).text).toContain('User: No response requested.')
  })

  test('English is the default even for Japanese text. Switching languages and resetting need no CLI', async ($, on) => {
    const { of } = world(on, { installed: false })
    expect((await codex($, '--preview 日本語')).text).toContain('Preview (not sent)')
    expect((await codex($, '--lang ja')).text).toContain('日本語')
    expect((await codex($, '--read --preview')).text).toContain('読み取り専用')
    expect((await codex($, '--reset')).text).toContain('紐付け')
    expect((await codex($, '--preview')).text).toContain('プレビュー')
    expect((await codex($, '--lang=en')).text).toContain('English')
    expect((await codex($, '--preview')).text).toContain('Preview')
    expect(of('initialize')).toEqual([])
  })

  test('reset clears the thread, sync point and permission without deleting history', async ($, on) => {
    const { of, asked, promptOf } = world(on, {
      rows: [row('user', 'before reset', 'a')], answers: [SHARE, 'Cancel', SHARE],
      turns: [[done()], [done('completed', null, 'U2')]],
    })
    await codex($, 'start')
    const reset = await codex($, '--reset')
    expect(reset.text).toContain('Unlinked')
    expect(reset.isTextDisplayOnly).toBe(true)
    expect(of('initialize').length).toBe(1)
    expect((await codex($, '--preview')).text).toContain('before reset')
    await codex($, 'cancelled')
    expect(of('turn/start').length).toBe(1)
    await codex($, 'fresh')
    expect(asked.length).toBe(3)
    expect(promptOf(1)).toContain('before reset')
    expect(of('thread/resume')).toEqual([])
    expect(of('thread/archive')).toEqual([])
    expect(of('thread/delete')).toEqual([])
  })

  test('mixed and invalid local options never submit a request or change the language', async ($, on) => {
    const { of } = world(on)
    for (const args of ['--lang fr', '--lang ja prompt', '--reset task', '--read --reset', '--reset --preview']) {
      expect((await codex($, args)).text).toContain('Usage')
    }
    expect(of('initialize')).toEqual([])
  })

  test('Japanese sharing, command approval, errors and status footer', async ($, on) => {
    const { asked, replies, buttons } = world(on, {
      rows: [row('user', 'prior', 'a')], answers: ['この会話で共有', '許可'],
      turns: [[asksToRun('npm test'), says('OK'), done()]],
    })
    await codex($, '--lang ja')
    expect((await codex($, '')).text).toContain('既定')
    const { text } = await codex($, 'test')
    expect(asked[0]).toContain('共有しますか')
    expect(asked[1]).toContain('コマンド')
    expect(buttons[1]).toContain('拒否')
    expect(replies()[0]?.result).toEqual({ decision: 'accept' })
    expect(text).toContain('0秒')
    expect((await codex($, '--bad')).text).toContain('使い方')
  })
})

describe('Approval compatibility', () => {
  const command = (availableDecisions: unknown, more: object = {}): Message => {
    const msg = asksToRun('npm test')
    return { ...msg, params: { ...msg.params, availableDecisions, ...more } }
  }
  const extra = (permissions: object): Message => ({
    method: 'item/permissions/requestApproval', id: 'p1',
    params: { ...MAIN, permissions, reason: 'integration test', cwd: CWD },
  })

  test('show only supported offered actions, in server order. A hidden label cannot approve', async ($, on) => {
    const msg = command(['decline', { acceptWithExecpolicyAmendment: {} }, 'accept'])
    const { buttons, replies, of } = world(on, { turns: [[msg, msg, done()]], answers: ['Allow for session', undefined] })
    await codex($, 'test')
    expect(buttons[0]).toEqual(['Deny', 'Allow once'])
    expect(replies().map(r => r.result)).toEqual([{ decision: 'decline' }, { decision: 'decline' }])
    expect(of('turn/steer')).toEqual([])
  })

  test('cancel when decline is not offered, including in read-only mode', async ($, on) => {
    const msg = command(['accept', 'cancel'])
    const { buttons, replies } = world(on, { turns: [[msg, done()], [msg, done('completed', null, 'U2')]], answers: [undefined] })
    await codex($, 'test')
    const { text } = await codex($, '--read review')
    expect(buttons).toEqual([['Allow once', 'Cancel']])
    expect(replies().map(r => r.result)).toEqual([{ decision: 'cancel' }, { decision: 'cancel' }])
    expect(text).toContain('Read-only mode blocked')
  })

  test('no safe decision or only unknown policies never grants access', async ($, on) => {
    const { asked, replies } = world(on, { turns: [[command([]), command(['accept']), command(['future', 'decline']), done()]] })
    const { text } = await codex($, 'test')
    expect(asked).toEqual([])
    expect(replies()[0]?.error?.code).toBe(-32602)
    expect(replies()[1]?.error?.code).toBe(-32602)
    expect(replies()[2]?.result).toEqual({ decision: 'decline' })
    expect(text).toContain('3 unsupported')
  })

  test('details on a command show extra access and unsupported profiles are denied', async ($, on) => {
    const ok = command(['accept', 'decline'], { additionalPermissions: { fileSystem: { read: ['/outside/config'] } } })
    const bad = command(null, { additionalPermissions: { fileSystem: { special: true } } })
    const { asked, replies } = world(on, { turns: [[ok, bad, done()]], answers: ['Allow once'] })
    await codex($, 'test')
    expect(asked.length).toBe(1)
    expect(asked[0]).toContain('Read: /outside/config')
    expect(replies().map(r => r.result)).toEqual([{ decision: 'accept' }, { decision: 'decline' }])
  })

  test('only the displayed permissions are granted and only for this turn', async ($, on) => {
    const permissions = {
      fileSystem: { read: ['/data'], write: null, entries: [{ path: { type: 'path', path: '/out' }, access: 'write' }] },
      network: { enabled: true },
    }
    const { asked, replies, buttons } = world(on, { turns: [[extra(permissions), done()]], answers: ['Allow for this turn'] })
    const { context } = await codex($, 'test')
    for (const part of ['Read: /data', 'Write: /out', 'Network access', 'integration test', CWD]) expect(asked[0]).toContain(part)
    expect(buttons[0]).toEqual(['Allow for this turn', 'Deny'])
    expect(replies()[0]?.result).toEqual({ permissions, scope: 'turn' })
    expect(context?.[0]).toContain('may have changed files')
  })

  test('unknown scopes, malformed paths, dismissal and denial return empty grants', async ($, on) => {
    const msg = extra({ network: { enabled: true } })
    const { asked, replies } = world(on, { turns: [[
      extra({ network: { enabled: true }, unknown: true }),
      extra({ fileSystem: { entries: [{ path: { type: 'special', value: { kind: 'root' } }, access: 'write' }] } }),
      extra({ fileSystem: { write: ['relative'] } }), msg, msg, msg, done(),
    ]], answers: [undefined, 'Deny', 'yes'] })
    const { text } = await codex($, 'test')
    expect(asked.length).toBe(3)
    expect(replies().length).toBe(6)
    for (const r of replies()) expect(r.result).toEqual({ permissions: {}, scope: 'turn' })
    expect(text).toContain('3 unsupported')
  })

  test('file changes respect server choices, including session restrictions', async ($, on) => {
    const changes = [{ path: '/work/x', kind: { type: 'add' }, diff: '+x' }]
    const { buttons, replies } = world(on, {
      turns: [[...asksToEdit(changes, { availableDecisions: ['accept', 'decline'] }), done()]],
      answers: ['Allow once'],
    })
    await codex($, 'test')
    expect(buttons[0]).toEqual(['Allow once', 'Deny'])
    expect(replies()[0]?.result).toEqual({ decision: 'accept' })
  })

  test('a different thread cannot supply the diff for a matching item id', async ($, on) => {
    const [started, request] = asksToEdit([{ path: '/work/x', kind: { type: 'add' }, diff: '+x' }])
    const foreign = { ...started, params: { ...started?.params, threadId: 'T2' } }
    const { asked, replies } = world(on, { turns: [[foreign, request!, done()]], answers: ['Allow once'] })
    await codex($, 'test')
    expect(asked).toEqual([])
    expect(replies()[0]?.result).toEqual({ decision: 'decline' })
  })
})
