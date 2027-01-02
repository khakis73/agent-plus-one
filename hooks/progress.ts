// 待っている間の状態表示。経過時間、今の作業、済んだ作業の数を1行で見せる。
import type { EngineInterface } from 'claude-code'
import { shorten } from './ask'
import type { UI } from './ui'

type Action = { type: string; name?: string; path?: string | null; query?: string | null }

export type Progress = {
  started: (threadId: string, item: any) => void
  completed: (threadId: string, item: any) => void
  stop: () => void
}

/** 読み取りとは言い切れないコマンドか。 */
export function isCommand(item: { commandActions?: Action[] }): boolean {
  const actions = item.commandActions ?? []
  return !actions.length || actions.some(action => action.type === 'unknown')
}

/** 表示を始める。stopを呼ぶまで、イベントが届かない間も1秒ごとに経過時間を進める。 */
export async function showProgress($: EngineInterface, ui: UI, cwd: string): Promise<Progress> {
  const startedAt = await $.clock.now()
  /** 進行中の作業。同時に動くことがあるので、最後に始まったものを見せる。 */
  const active = new Map<string, string>()
  const read = new Set<string>()
  const edited = new Set<string>()
  let commands = 0
  let seconds = 0
  let isStopped = false
  let shown = ''

  const draw = () => {
    const now = [...active.values()].at(-1) ?? ui.thinking
    const line = ['Codex', ui.elapsed(seconds), now, ui.progress(read.size, commands, edited.size)].filter(Boolean).join(' · ')
    if (isStopped || line === shown) return
    shown = line
    $.ui.status(line)
  }
  const tick = async () => {
    try {
      seconds = Math.max(0, Math.floor(((await $.clock.now()) - startedAt) / 1000))
      draw()
    } catch {
      // 中止と重なって時刻を読めなくても、依頼の結果には影響させない。
    }
  }
  const timer = $.clock.every(1000, () => void tick())
  draw()

  // サブエージェントの作業も同じ経路で届くので、スレッドごとに区別する。
  const key = (threadId: string, item: { id: string }) => JSON.stringify([threadId, item.id])
  return {
    started(threadId, item) {
      active.set(key(threadId, item), describe(ui, item, cwd))
      draw()
    },
    completed(threadId, item) {
      active.delete(key(threadId, item))
      // テストの失敗のように、エラーで終わったコマンドも実行した数に入れる。
      if (item.type === 'commandExecution' && item.status !== 'declined' && isCommand(item)) commands++
      if (item.type === 'commandExecution' && item.status === 'completed' && !isCommand(item)) {
        for (const { type, path } of item.commandActions as Action[]) if (type === 'read' && path) read.add(absolute(path, item.cwd ?? cwd))
      }
      if (item.type === 'fileChange' && item.status === 'completed') for (const { path } of item.changes) edited.add(absolute(path, cwd))
      draw()
    },
    stop() {
      isStopped = true
      timer.cancel()
    },
  }
}

function absolute(path: string, cwd: string): string {
  return path.startsWith('/') ? path : `${cwd}/${path.replace(/^\.\//, '')}`
}

function describe(ui: UI, item: any, cwd: string): string {
  if (item.type === 'commandExecution') {
    if (isCommand(item)) return clip(`${ui.running}: ${item.command}`)
    const { type, name, path, query } = item.commandActions[0] as Action
    const place = path ? shorten(absolute(path, item.cwd ?? cwd), cwd) : name ?? ''
    if (type === 'read') return clip(`${ui.reading} ${place}`)
    return clip(`${ui.searching} ${query || place}`)
  }
  if (item.type === 'fileChange') return clip(`${ui.editing} ${item.changes.map((change: { path: string }) => shorten(change.path, cwd)).join(', ')}`)
  if (item.type === 'webSearch') return ui.searchingWeb
  if (item.type === 'mcpToolCall') return clip(`${ui.using} ${item.server}/${item.tool}`)
  return ui.thinking
}

/** 1行に収める。 */
function clip(text: string): string {
  const line = text.replace(/\s+/g, ' ').trim()
  return line.length > 80 ? `${line.slice(0, 79)}…` : line
}
