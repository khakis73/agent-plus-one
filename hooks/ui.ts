export type Language = 'en' | 'ja'
export type UI = ReturnType<typeof messages>

const count = (n: number) => String(n).replace(/\B(?=(\d{3})+$)/g, ',')

/** 利用枠の長さ。Codexが長さを伝えないこともある。 */
function span(minutes: number | null, ja: boolean) {
  if (!minutes) return ''
  if (minutes % 1440 === 0) return ja ? `${minutes / 1440}日 ` : `${minutes / 1440}d `
  if (minutes % 60 === 0) return ja ? `${minutes / 60}時間 ` : `${minutes / 60}h `
  return ja ? `${minutes}分 ` : `${minutes}m `
}

// Each command keeps its own language, including while a dialog is open.
export function messages(language: Language) {
  const ja = language === 'ja'
  const hint = ja
    ? '[--read] [--no-context] [--preview] [--model 名前] [--effort 深さ] 依頼文'
    : '[--read] [--no-context] [--preview] [--model NAME] [--effort LEVEL] PROMPT'
  return {
    hint,
    usage: [`/plus-one ${hint}`, '/plus-one --settings', '/plus-one --reset', '/plus-one --lang en|ja'].map(line => '`' + line + '`').join('\n\n'),
    description: ja ? 'Claude Code の会話から Codex に相談や実装を依頼する' : 'Ask Codex a question or delegate work in this chat',
    languageSet: ja ? 'この会話の表示言語を日本語にしました。' : 'The plugin will use English in this chat.',
    invalidLanguage: ja ? '表示言語には en または ja を指定してください。' : 'Choose en or ja for the interface language.',
    reset: ja ? 'Codex スレッドとの紐付けと共有許可を解除しました。過去の履歴は残ります。' : 'Unlinked the Codex thread and cleared sharing consent. Both chat histories are intact.',
    standalone: ja ? '--reset と --lang はそれぞれ単独で使ってください。' : 'Use --reset or --lang as a separate command.',
    unknown: ja ? '不明なオプションです。依頼文を -- で始める場合は、先に -- を置いてください。' : 'Unknown option. Use -- before a prompt that starts with --.',
    missing: (flag: string) => ja ? `--${flag} の値を指定してください。` : `Provide a value for --${flag}.`,
    usageLabel: ja ? '使い方' : 'Usage',
    defaults: ja ? '既定' : 'Default',
    fromCodex: ja ? 'Codex の設定。変えるには /plus-one --settings' : 'from your Codex settings; change with /plus-one --settings',
    fromSettings: ja ? 'Agent +1 の設定。変えるには /plus-one --settings' : 'from Agent +1; change with /plus-one --settings',
    settingsAlone: ja ? '--settings と一緒に使えるのは --model と --effort だけです。依頼文は付けられません。' : 'Use --settings without a prompt. Only --model and --effort can go with it.',
    askModel: (now: string) => ja ? `/plus-one でふだん使うモデルを選んでください。今は ${now} です。` : `Which model should /plus-one use by default? Now: ${now}`,
    askEffort: (model: string) => ja ? `${model} でふだん使う推論の深さを選んでください。` : `Which reasoning effort should ${model} use by default?`,
    follow: (value: string) => ja ? `Codex の設定に従う（今は ${value}）` : `Follow Codex (now ${value})`,
    choices: (names: string) => ja ? `選べる値: ${names}。ボタンにないものは入力してください。` : `Available: ${names}. Type one that has no button.`,
    unchanged: ja ? '既定は変えていません。' : 'The default was not changed.',
    unknownModel: (model: string) => ja ? `${model} というモデルはありません。` : `There is no model called ${model}.`,
    unknownEffort: (model: string, effort: string, efforts: string) => ja ? `${model} では ${effort} を使えません。選べる深さ: ${efforts}。` : `${model} does not support ${effort}. Choose from: ${efforts}.`,
    savedDefaults: (now: string) => ja ? `既定を ${now} にしました。` : `Default set to ${now}.`,
    scope: ja ? 'すべての会話の /plus-one に使います。Codex 本体の設定は変わりません。' : 'It applies to /plus-one in every chat. Codex\'s own settings are unchanged.',
    models: ja ? 'モデル' : 'Models',
    effort: (model: string) => ja ? `深さ（${model}）` : `Effort (${model})`,
    noModel: ja ? '使うモデルを決められませんでした。--model で指定してください。' : 'No default model found. Specify one with --model.',
    noCli: ja ? 'Codex CLIが見つかりません。ChatGPTアプリかCodex CLIを入れてください。' : 'Codex CLI not found. Install the Codex CLI or the ChatGPT app.',
    exit: (code: number | null) => code === null ? (ja ? 'Codex が終了しました。' : 'Codex exited.') : ja ? `Codexが終了コード ${code} で終わりました。` : `Codex exited with code ${code}.`,
    mismatch: ja ? '再開したスレッドが一致しません。' : 'The resumed thread ID does not match.',
    unsafe: ja ? '読み取り専用の設定を確認できなかったため、依頼を送信しませんでした。' : 'Could not verify read-only mode. The request was not sent.',
    noPolicy: ja ? '現在の作業フォルダでのCodexの権限を確認できませんでした。' : 'Could not verify Codex permissions for this directory.',
    noHistory: ja ? '会話を取得できません。依頼文だけを送るには --no-context を指定してください。' : 'Chat history is unavailable. Use --no-context to send only your prompt.',
    cancelled: ja ? 'Codexを中止しました。それまでに済んだ変更は残っています。' : 'Codex stopped. Completed changes remain.',
    notSent: ja ? '依頼も会話も送信しませんでした。会話なしで依頼するには --no-context を指定してください。' : 'Nothing was sent. Use --no-context to send only your prompt.',
    noReply: ja ? 'Codexから回答を得られませんでした。' : 'Could not get a reply from Codex.',
    share: ja ? 'この会話で共有' : 'Share in this chat',
    alone: ja ? '今回は依頼文だけ' : 'Prompt only this time',
    cancel: ja ? '中止' : 'Cancel',
    shareQuestion: (n: number) => ja ? `Claude Code の発言 ${n} 文字を Codex に共有しますか？` : `Share ${n} characters from this Claude Code chat with Codex?`,
    reuse: ja ? '以前に共有した会話を含む Codex スレッドを使いますか？' : 'Use the Codex thread containing previously shared messages?',
    provider: ja ? 'Codex に設定されたモデル提供元' : 'Configured Codex provider',
    target: (provider: string, cwd: string) => ja ? `送信先は ${provider}、作業場所は ${cwd} です。` : `Provider: ${provider}\nDirectory: ${cwd}`,
    sharing: ja ? '以降もこの会話の新しい発言を /plus-one の実行時に送ります。秘密情報は自動で伏せられません。' : 'Future /plus-one requests will include new messages in this chat. Secrets are not redacted.',
    sharingTip: ja ? '「今回は依頼文だけ」は一時スレッドを使います。内容を先に確認するには、中止して /plus-one --preview を実行してください。' : '“Prompt only this time” uses a temporary thread. To inspect the messages first, cancel and run /plus-one --preview.',
    preview: ja ? 'プレビュー（未送信）' : 'Preview (not sent)',
    noContext: ja ? '会話と過去の Codex スレッドは使いません。' : 'No chat history or previous Codex thread will be used.',
    count: (n: number) => ja ? `追加する会話は ${n} 文字です。` : `Chat text to include: ${n} characters.`,
    omitted: (n: number) => ja ? `古い発言${n}文字を省略` : `Omitted ${n} characters from older messages`,
    moved: (from: string, to: string) => ja ? `ブランチの変更を Codex に伝達: ${from} → ${to}` : `Told Codex the branch changed: ${from} → ${to}`,
    resumeTip: ja ? 'スレッドを再開できない場合は、直近の会話を送り直す前に確認します。' : 'If the thread cannot resume, you will be asked before recent messages are sent again.',
    readOnly: ja ? '読み取り専用' : 'Read-only',
    thinking: ja ? '推論中' : 'Thinking',
    reading: ja ? '読み込み中' : 'Reading',
    searching: ja ? '検索中' : 'Searching',
    searchingWeb: ja ? 'Web を検索中' : 'Searching the web',
    editing: ja ? '編集中' : 'Editing',
    running: ja ? '実行中' : 'Running',
    using: ja ? '使用中' : 'Using',
    elapsed: (n: number) => {
      const minutes = Math.floor(n / 60)
      if (ja) return minutes ? `${minutes}分${n % 60}秒` : `${n}秒`
      return minutes ? `${minutes}m ${n % 60}s` : `${n}s`
    },
    /** 済んだ作業の数。まだないものは省く。 */
    progress: (read: number, commands: number, edited: number) => (ja
      ? [read && `読み込み ${read}件`, commands && `コマンド ${commands}件`, edited && `編集 ${edited}件`]
      : [read && `${read} read`, commands && `${commands} command${commands === 1 ? '' : 's'}`, edited && `${edited} edited`]
    ).filter(Boolean).join(ja ? '、' : ', '),
    edited: ja ? '編集' : 'Edited',
    untracked: ja ? 'コマンドを実行（変更したファイルは確認できません）' : 'Ran commands (could not check which files changed)',
    seconds: (n: number) => ja ? `${n}秒` : `${n}s`,
    tokens: (input: number, cached: number, output: number) => ja
      ? `トークン: 入力 ${count(input)}（うちキャッシュ ${count(cached)}）、出力 ${count(output)}`
      : `Tokens: ${count(input)} in (${count(cached)} cached), ${count(output)} out`,
    limits: (groups: { name?: string; windows: { usedPercent: number; windowDurationMins: number | null }[] }[]) =>
      `${ja ? 'プランの利用枠' : 'Plan limits used'}: ${groups.map(({ name, windows }) => (name ? `${name}: ` : '') + windows.map(({ usedPercent, windowDurationMins }) => `${span(windowDurationMins, ja)}${Math.round(usedPercent)}%`).join(', ')).join('; ')}`,
    interrupted: ja ? '**途中で中止しました。**' : '**Codex stopped before finishing.**',
    failed: ja ? '**Codexがエラーで止まりました。**' : '**Codex stopped with an error.**',
    refused: (n: number) => ja ? `内容を表示できない許可要求を${n}件、自動で拒否` : `Automatically denied ${n} approval request${n === 1 ? '' : 's'} with missing details`,
    unsupported: (n: number) => ja ? `未対応の許可形式を${n}件、自動で拒否` : `Automatically denied ${n} unsupported approval request${n === 1 ? '' : 's'}`,
    readDenied: (n: number) => ja ? `読み取り専用のため${n}件を拒否` : `Read-only mode blocked ${n} approval request${n === 1 ? '' : 's'}`,
    decisions: {
      accept: ja ? '許可' : 'Allow once',
      acceptForSession: ja ? 'この依頼中は同じ内容を許可' : 'Allow for session',
      decline: ja ? '拒否' : 'Deny',
      cancel: ja ? '中止' : 'Cancel',
    },
    command: ja ? 'Codexがコマンドの実行許可を求めています。' : 'Allow Codex to run this command?',
    stdin: ja ? 'Codexが実行中の端末への入力の許可を求めています。' : 'Allow Codex to send input to a running terminal?',
    network: ja ? 'Codexがネットワーク接続の許可を求めています。' : 'Allow this network connection?',
    host: (host: string, protocol: string) => ja ? `接続先: ${host}（${protocol}）` : `Destination: ${host} (${protocol})`,
    environment: ja ? '実行環境' : 'Environment',
    cwd: ja ? '実行場所' : 'Directory',
    reason: ja ? '理由' : 'Reason',
    changes: ja ? 'Codexがファイルの変更許可を求めています。' : 'Allow Codex to make these changes?',
    kinds: { add: ja ? '新規' : 'Add', delete: ja ? '削除' : 'Delete', update: ja ? '変更' : 'Update', move: ja ? '移動' : 'Move' },
    root: ja ? '注意: 許可すると、このフォルダ全体への以後の書き込みも認める可能性があります' : 'Approval may allow future writes throughout this directory',
    more: (n: number) => ja ? `…（残り${n}行）` : `… (${n} more lines)`,
    full: ja ? '全文' : 'Full diff',
    extra: ja ? '追加の権限' : 'Additional permissions',
    grant: ja ? 'このターンだけ許可' : 'Allow for this turn',
    read: ja ? '読み取り' : 'Read',
    write: ja ? '書き込み' : 'Write',
    internet: ja ? 'ネットワーク通信（接続先の指定なし）' : 'Network access (no destination specified)',
    fallback: ja ? ['おまかせ', 'わからない'] : ['You decide', 'Not sure'],
  }
}
