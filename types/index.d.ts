/** このClaude Codeの会話に対応するCodexのスレッド。 */
export type CodexThread = {
  id: string
  /** Codexに伝え終えた最後の発言。 */
  seen?: string
  /** 共有の許可はこのスレッド内でのみ有効。 */
  sharedWith?: { cwd: string; provider: string }
  readOnly?: boolean
  /** 前回の依頼が終わったときのブランチ。 */
  branch?: { cwd: string; name: string }
}

declare module 'claude-code' {
  interface PluginState {
    'agent-plus-one': { thread: CodexThread | null; language: 'en' | 'ja' }
  }
}
