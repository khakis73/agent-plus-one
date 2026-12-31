// Codexからの許可要求と質問を、Claude Codeのダイアログで人に尋ねる。
import type { EngineInterface } from 'claude-code'
import type { UI } from './ui'
import { permissionDetails } from './permissions'

export type Change = { path: string; kind: { type: 'add' | 'delete' | 'update'; move_path?: string | null }; diff: string }

export type CommandRequest = {
  availableDecisions?: unknown
  additionalPermissions?: unknown
  /** 古いCodexは送らない。writeStdinは、実行中の端末への入力。 */
  kind?: 'command' | 'humanCommand' | 'writeStdin'
  command?: string | null
  cwd?: string | null
  reason?: string | null
  networkApprovalContext?: { host: string; protocol: string } | null
}

export type ChangesRequest = {
  availableDecisions?: unknown
  itemId: string
  reason?: string | null
  /** 編集そのものに加え、以後このフォルダへの書き込みも認めるよう求めている。 */
  grantRoot?: string | null
}

type Decision = keyof UI['decisions']
export type Answer = { decision?: Decision; words?: string; blocked?: 'missing' | 'unsupported' | 'readOnly' }
const DIFF_LINES = 30

function decisions(available: unknown): Decision[] {
  if (available == null) return ['accept', 'acceptForSession', 'decline', 'cancel']
  if (!Array.isArray(available)) return []
  return [...new Set(available.filter((d): d is Decision =>
    d === 'accept' || d === 'acceptForSession' || d === 'decline' || d === 'cancel'))]
}

// If the server offers no safe negative decision, the caller returns a JSON-RPC error.
export function refuse(available: unknown, blocked: Answer['blocked']): Answer {
  const allowed = decisions(available)
  const decision = allowed.includes('decline') ? 'decline' : allowed.includes('cancel') ? 'cancel' : undefined
  return { decision, blocked: decision ? blocked : 'unsupported' }
}

export async function askCommand($: EngineInterface, ui: UI, req: CommandRequest): Promise<Answer> {
  const { kind, command, cwd, reason, networkApprovalContext: network, availableDecisions, additionalPermissions } = req
  if (kind != null && !['command', 'humanCommand', 'writeStdin'].includes(kind)) return refuse(availableDecisions, 'unsupported')
  if (network) {
    if (typeof network.host !== 'string' || !network.host.trim() || typeof network.protocol !== 'string' || !network.protocol.trim()) {
      return refuse(availableDecisions, 'missing')
    }
  } else if (typeof command !== 'string' || !command.trim()) return refuse(availableDecisions, 'missing')
  const extra = permissionDetails(ui, additionalPermissions)
  if (additionalPermissions != null && !extra) return refuse(availableDecisions, 'unsupported')
  const title = network ? ui.network : kind === 'writeStdin' ? ui.stdin : ui.command
  const details = [
    network && ui.host(network.host, network.protocol),
    cwd && `${ui.cwd}: ${cwd}`,
    reason && `${ui.reason}: ${reason}`,
    extra && `${ui.extra}\n${extra}`,
  ].filter(Boolean)
  return askPermission($, ui, [title, command, details.join('\n')].filter(Boolean).join('\n\n'), availableDecisions)
}

export async function askExtra($: EngineInterface, ui: UI, req: { permissions: unknown; cwd?: string; reason?: string; environmentId?: string }) {
  const details = permissionDetails(ui, req.permissions)
  if (!details) return 'unsupported'
  const question = [
    ui.extra, details,
    req.cwd && `${ui.cwd}: ${req.cwd}`,
    req.environmentId && `${ui.environment}: ${req.environmentId}`,
    req.reason && `${ui.reason}: ${req.reason}`,
  ].filter(Boolean).join('\n\n')
  const answer = await askPerson($, question, [ui.grant, ui.decisions.decline])
  return answer === ui.grant ? 'allow' : 'deny'
}

export async function askChanges($: EngineInterface, ui: UI, changes: Change[], { itemId, reason, grantRoot, availableDecisions }: ChangesRequest, cwd: string): Promise<Answer> {
  if (!Array.isArray(changes) || !changes.length || changes.some(c =>
    typeof c?.path !== 'string' || !c.path.trim() || (c.kind?.move_path != null && typeof c.kind.move_path !== 'string') ||
    !['add', 'delete', 'update'].includes(c.kind?.type) || typeof c.diff !== 'string')) return refuse(availableDecisions, 'missing')
  const files = changes.map(({ path, kind }) =>
    kind.move_path ? `[${ui.kinds.move}] ${shorten(path, cwd)} → ${shorten(kind.move_path, cwd)}` : `[${ui.kinds[kind.type]}] ${shorten(path, cwd)}`)
  const details = [
    reason && `${ui.reason}: ${reason}`,
    grantRoot && `${ui.root}: ${grantRoot}`,
  ].filter(Boolean)
  const { diff, file } = await fitDiff($, ui, changes, itemId)
  try {
    const question = [ui.changes, files.join('\n'), details.join('\n'), diff].filter(Boolean).join('\n\n')
    return await askPermission($, ui, question, availableDecisions)
  } finally {
    if (file) await $.fs.remove(file).catch(() => undefined)
  }
}

/** 長い差分は冒頭だけを見せ、全文をファイルに置く。置けなければ、省略せずに見せる。 */
async function fitDiff($: EngineInterface, ui: UI, changes: Change[], itemId: string): Promise<{ diff: string; file?: string }> {
  const lines = changes.flatMap(change => change.diff.trimEnd().split('\n'))
  if (lines.length <= DIFF_LINES) return { diff: lines.join('\n') }
  try {
    const { scratchpadDir } = await $.session.info()
    if (scratchpadDir) {
      const file = `${scratchpadDir}/codex-${itemId.replace(/[^\w-]/g, '_')}.diff`
      await $.fs.write(file, changes.map(({ path, kind, diff }) => `### ${kind.type}: ${path}${kind.move_path ? ` → ${kind.move_path}` : ''}\n${diff.trimEnd()}\n`).join('\n'))
      return { diff: [...lines.slice(0, DIFF_LINES), ui.more(lines.length - DIFF_LINES), '', `${ui.full}: ${file}`].join('\n'), file }
    }
  } catch {
    // 下で全文を見せる。
  }
  return { diff: lines.join('\n') }
}

async function askPermission($: EngineInterface, ui: UI, question: string, available: unknown): Promise<Answer> {
  const allowed = decisions(available)
  const negative = refuse(available, 'unsupported')
  if (!negative.decision || !allowed.some(d => d === 'accept' || d === 'acceptForSession')) return negative
  // Legacy servers support cancel on dismiss. Preserve the original three buttons.
  const choices = available == null ? allowed.filter(d => d !== 'cancel') : allowed
  const answer = await askPerson($, question, choices.map(d => ui.decisions[d]))
  if (answer === undefined) return { decision: allowed.includes('cancel') ? 'cancel' : 'decline' }
  const decision = choices.find(d => ui.decisions[d] === answer)
  if (decision) return { decision }
  // A hidden button label must not grant permission or become a follow-up instruction.
  if (!allowed.includes('decline')) return { decision: 'cancel' }
  return { decision: 'decline', words: Object.values(ui.decisions).includes(answer) ? undefined : answer }
}

/** Codexからの質問。ダイアログの選択肢は2〜4個なので、合わないときは補う。 */
export async function askQuestion($: EngineInterface, ui: UI, title: string, options: string[] | null): Promise<string | undefined> {
  if (!options || options.length < 2) return askPerson($, title, ui.fallback)
  const question = options.length > 4 ? `${title}\n\n${options.map(option => `- ${option}`).join('\n')}` : title
  return askPerson($, question, options.slice(0, 4))
}

/** 閉じられたとき、または尋ねる相手がいない `claude -p` ではundefined。 */
async function askPerson($: EngineInterface, question: string, options: string[]): Promise<string | undefined> {
  try {
    return await $.ui.ask(question, { header: 'Codex', options })
  } catch {
    return undefined
  }
}

export function shorten(path: string, cwd: string): string {
  return path.startsWith(`${cwd}/`) ? path.slice(cwd.length + 1) : path
}
