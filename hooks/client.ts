// `codex app-server` とのJSON-RPC（1行1メッセージ）のやり取り。
import type { EngineInterface, ProcessChildren } from 'claude-code'
import type { UI } from './ui'

type Token = Parameters<ProcessChildren['close']>[0]['token']

export type Message = {
  id?: number | string
  method?: string
  // 形はメソッドごとに違う。`codex app-server generate-ts` で確認できる。
  params?: any
  result?: any
  error?: { code?: number; message: string }
}

export type Client = { ui: UI; token: Token; lastId: number; partial: string; inbox: Message[]; stderr: string }

// ChatGPT.app同梱のCLIはPATHに載らないため、PATHの次に既知の場所を見る。
const FIND_CODEX = `
for c in "$(command -v codex)" \
  /Applications/ChatGPT.app/Contents/Resources/codex-cli/bin/codex \
  /Applications/Codex.app/Contents/Resources/codex \
  /opt/homebrew/bin/codex /usr/local/bin/codex "$HOME/.local/bin/codex"
do [ -x "$c" ] && printf %s "$c" && exit 0; done
exit 1`

export async function connect($: EngineInterface, ui: UI): Promise<Client> {
  const { stdout: codex } = await $.process.run(['/bin/sh', '-c', FIND_CODEX])
  if (!codex) throw new Error(ui.noCli)

  const { token } = await $.process.open({ argv: [codex, 'app-server'] })
  const client: Client = { ui, token, lastId: 0, partial: '', inbox: [], stderr: '' }
  await request($, client, 'initialize', {
    clientInfo: { name: 'agent-plus-one', title: 'Claude Code', version: '0.2.0' },
    capabilities: { experimentalApi: true } // availableDecisions と additionalPermissions を受け取る。,
  })
  await send($, client, { method: 'initialized' })
  return client
}

export async function send($: EngineInterface, client: Client, message: Message): Promise<void> {
  await $.process.send({ token: client.token, text: `${JSON.stringify(message)}\n` })
}

/** 要求を送り、その返事を待つ。待つ間に届いたほかのメッセージはreceiveに回す。 */
export async function request($: EngineInterface, client: Client, method: string, params: object): Promise<any> {
  const id = ++client.lastId
  await send($, client, { id, method, params })
  const passed: Message[] = []
  for (;;) {
    const message = await receive($, client)
    if (message.id !== id || message.method) {
      passed.push(message)
      continue
    }
    client.inbox.unshift(...passed)
    if (message.error) throw new Error(message.error.message)
    return message.result
  }
}

export async function receive($: EngineInterface, client: Client): Promise<Message> {
  for (;;) {
    const message = client.inbox.shift()
    if (message) return message

    const piece = await $.process.read({ token: client.token })
    if ('exit' in piece) throw new Error(client.stderr.trim().slice(-600) || client.ui.exit(piece.exit.code))
    if (!('text' in piece)) continue
    if (piece.stream === 'stderr') {
      client.stderr += piece.text
      continue
    }
    const lines = (client.partial + piece.text).split('\n')
    client.partial = lines.pop() ?? ''
    client.inbox.push(...lines.filter(line => line.startsWith('{')).map(line => JSON.parse(line) as Message))
  }
}
