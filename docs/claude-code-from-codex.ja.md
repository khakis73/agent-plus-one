# Codex から Claude Code を呼ぶ

[README](../README.ja.md) · [English](claude-code-from-codex.md)

macOS の ChatGPT アプリ、Claude Code 2.1.358、Codex CLI 0.180.0-alpha.5.1 で動作確認しています。Linux では自動テストだけを確認していて、実際の画面では試していません。

## 設定の確認

`$plus-one --check` で、使われる Claude Code、料金がかかるアカウント、この会話でできることを表示します。足りないものがあれば、直す手順を表示します。モデルは呼びません。

API キーが使えるかも、無料のモデル一覧を Anthropic に問い合わせて確かめます。アカウントの残高と、Bedrock の認証情報は確かめません。

## API キー

macOS では、[README](../README.ja.md#api-キー) のコマンドで保存したキーを自動で見つけます。キーを替えるときは、同じコマンドをもう一度実行します。ほかに2つの方法があります。

- **別のコマンド**　`~/.codex/agent-plus-one/config.json` の `apiKeyHelper` に、キーを出力するコマンドを指定します。パスワード管理ツールの CLI や、自分だけが読めるファイルの `cat` などが使えます。

  ```json
  { "apiKeyHelper": "cat ~/.config/agent-plus-one-key" }
  ```

- **環境変数**　Codex CLI では、export した `ANTHROPIC_API_KEY` がプラグインに渡ります。Dock から開いたアプリには届きません。

キーチェーンを使うのは、これらの方法も Bedrock もサブスクも設定していないときだけです。キーを保存しただけで、料金がかかるアカウントが変わることはありません。キーを会話に貼り付けないでください。

## サブスク（非推奨）

Claude のサブスクのログインで実行するには、`~/.codex/agent-plus-one/config.json` に `{ "allowSubscription": true }` を書きます。第三者ツールからのこの使い方は、Anthropic の規約で明確には認められていません。[利用ポリシー](https://www.anthropic.com/legal/aup)は、未承認の手段で Claude を提供することを禁じ、その例にコンシューマー向けサブスクを経由させるサービスを挙げています。利用ポリシーと [Claude Code の規約](https://code.claude.com/docs/en/legal-and-compliance)を読んで、ご自身で判断してください。

## Amazon Bedrock

Amazon Bedrock 経由で Claude Code を使っている場合、Anthropic の API キーは要りません。設定を `~/.codex/.env` に書き、アプリを再起動してください。このファイルは ChatGPT アプリも Codex CLI も読みます。

```sh
CLAUDE_CODE_USE_BEDROCK=1
AWS_REGION=us-east-1
AWS_PROFILE=your-profile
```

- **認証情報**　`AWS_PROFILE` の代わりに、Bedrock の API キー（`AWS_BEARER_TOKEN_BEDROCK`）か、アクセスキー（`AWS_ACCESS_KEY_ID` と `AWS_SECRET_ACCESS_KEY`、一時的なものは `AWS_SESSION_TOKEN` も）を指定できます。プロファイルなら、このファイルに秘密情報を書かずに済みます。キーを書く場合は `chmod 600 ~/.codex/.env` を実行してください。SSO では、先に `aws sso login` を実行します。
- **モデル**　`ANTHROPIC_MODEL`、`ANTHROPIC_DEFAULT_OPUS_MODEL`、`ANTHROPIC_DEFAULT_SONNET_MODEL`、`ANTHROPIC_DEFAULT_HAIKU_MODEL`、`ANTHROPIC_BEDROCK_REGION_PREFIX` を、[Claude Code の Bedrock の説明](https://code.claude.com/docs/en/amazon-bedrock)どおりに使えます。依頼文で Bedrock のモデル ID や推論プロファイルの ARN を指定することもできます。
- **`~/.claude/settings.json` の設定は使いません。** `/setup-bedrock` で保存した設定も同じです。`~/.codex/.env` に写してください。
- **Bedrock が優先**　API キーやサブスクの設定もある場合は、Bedrock を使います。
- **初めて使うアカウント**　Claude のモデルによっては、先に用途フォームの提出が必要です。未提出だと、Claude Code には「The model … is not available on your bedrock deployment」とだけ表示されることがあります。[Bedrock のコンソール](https://console.aws.amazon.com/bedrock/home#/providers/anthropic)で提出し、15分ほど待ってから試してください。
- **確認済みの範囲**　実際の AWS アカウントで確認したのは、Bedrock の API キーを使う方法だけです（東京リージョン、Claude Sonnet 4.6、短い依頼1回）。プロファイル、アクセスキー、SSO は試していません。

Codex CLI では、export した環境変数も使えます。[Codex 自体を Bedrock で動かす](https://help.openai.com/en/articles/20001253-configure-codex-with-amazon-bedrock)場合も、同じ AWS の環境変数を読みます。`/plus-one` に追加の設定は要りません。設定済みの Codex をそのまま使います。

## 使い方

`$plus-one` に続けて依頼を書くか、`$` または `@` のメニューからスキルの **plus-one** を選びます。

```text
$plus-one 上の2案なら、どちらを選ぶ？
$plus-one src/ を読んで、競合が起きないか調べて
$plus-one さっき話したバグを直して
```

必要な権限は Codex が依頼から選びます。質問だけ、作業フォルダの読み取り、編集とコマンドの実行の3段階です。

### モデルとエフォート

依頼文の中で指定します。その依頼だけに適用されます。エフォートは low、medium、high、xhigh、max から選べます。

```text
$plus-one Opus の effort high で、この設計の弱点を指摘して
```

既定は、`$plus-one --settings` を実行し、モデル、エフォートの順にフォームで選びます。すべての会話の `$plus-one` に使われます。

選んだ内容は `~/.codex/agent-plus-one/config.json` に保存されます。正式なモデル名や Bedrock のモデル ID を使いたいときなどは、手で書くこともできます。

```json
{ "model": "claude-opus-5-6", "effort": "high" }
```

`apiKeyHelper` など、ほかの設定は残してください。ここに書いたモデルは `ANTHROPIC_MODEL` より優先されます。`~/.claude/settings.json` の `model` は使われません。

設定するまでは、Claude Code の既定に従います。Claude Code 2.1.358 では、API キーと Bedrock は Opus 5.6、サブスクのログインは Sonnet 5.6 で、エフォートはどれも medium でした。版や契約プランによって変わることがあります。

### リセット

`$plus-one --reset` を単独で実行すると、この会話と Claude のセッションとの紐付けと、共有の許可を解除します。両方の履歴と、既定のモデル・エフォートは残ります。次の依頼は新しいセッションで始まり、共有するかを改めて確認します。共有すると、Claude の以前の回答も含めて、この会話を最大6万文字送り直します。

### 詳細

- **会話の共有**　初回に、この会話を共有するかをフォームで確認します。共有すると、あなたと Codex の発言を最大6万文字、以降は新しい発言だけを送ります。ツール出力は除きます。送る全文は事前に確認できます。`task only` は依頼文だけを送ります。作業フォルダや Claude の提供元が変わったときと、会話を巻き戻したときは再確認します。秘密情報は自動で伏せられません。
- **ブランチの変更**　共有した会話で、前回の依頼から Git のブランチが変わっていたら、ファイルを確かめ直すよう Claude に伝え、回答の最後に表示します。会話は引き継ぎます。切り離すときは新しい会話を使うか、[リセット](#リセット)して `task only` を選んでください。
- **記録が手元にない会話**　ChatGPT アプリの会話には、記録がお使いのマシンに残らないものがあり、プラグインからは読めません。その場合は、Claude に必要なやり取りを Codex が書き出し、送る前に毎回その文面をフォームで確認します。Codex がまとめたものなので、抜けがあるかもしれません。
- **許可**　1回の許可は1つの操作だけに有効です。`ls` のような見るだけのコマンドも確認します。作業フォルダ内のファイルの読み取りは確認しません。iPhone の ChatGPT アプリでは長いフォームの末尾が切れるため、長い内容では先頭でそう知らせます。`read in parts` を選ぶと、全文を分けて読めます。
- **サンドボックスの外で動作**　許可したコマンドは、Codex のサンドボックスの中ではなく、あなた自身の権限で動きます。内容を確かめてから許可してください。Codex の会話が読み取り専用なら、編集とコマンドは断ります。
- **承認の設定が `never` のとき**　Codex がフォームを出せないため、編集とコマンドは断り、質問は会話を付けずに送ります。
- **編集したファイル**　[`/plus-one` と同じ方法と制限](codex-from-claude-code.ja.md#使い方)で一覧にします。中止しても実施済みの変更は残ります。
- **実行時間**　回答の最後に、依頼を受けてから回答までの時間を表示します。フォームに答えるまでの時間も含みます。アプリに出る作業時間には Codex 自身の時間も入るため、それより短くなります。
- **費用の目安**　回答の最後に、Claude Code が定価で計算した推定額を表示します。実際の請求額とは違うことがあります。正確な額は請求元のアカウントで確認してください。サブスクでは、API の定価に換算した額です。途中で失敗または中止した依頼の分が、次の額に含まれることがあります。単価が分からないモデルと、更新前から続いている会話の最初の1回では表示しません。
- **アカウント**　お使いのマシンの Claude Code を起動します。Claude のログイン情報は読み取りません。API キーを出力するコマンドは、キーが出力されるかを依頼のたびに確かめるために実行し、キーは保存しません。プラグインがキーそのものを送るのは `--check` のときだけで、送り先は Anthropic です。利用量はキーのアカウントに、[Bedrock](#amazon-bedrock) の場合は AWS のアカウントに、[サブスクの利用をオン](#サブスク非推奨)にした場合はサブスクの枠に数えられます。
