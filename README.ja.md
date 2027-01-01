<img src="docs/icon.svg" width="96" height="96" alt="">

# Agent +1

[English](README.md)

いま開いている会話に、もう1人のエージェントを呼べます。Claude Code から Codex へ、Codex から Claude Code へ。それまでの会話を踏まえて答え、許可が必要な操作はあなたに確認します。

| 使っている画面 | 入力 | 答える相手 |
| --- | --- | --- |
| Claude Code | `/plus-one` | Codex |
| Codex | `$plus-one` | Claude Code |

片方だけでも、両方でも導入できます。それぞれ独立して動きます。

![会話の共有に同意すると、Codex が Claude との会話を踏まえて retry.ts の二重請求の危険を指摘し、続けて直す様子](docs/demo.svg)

Codex は、共有された会話から決済 API の話を把握しています。返答は実際の出力で、待ち時間を短縮し、画面を簡略化しています。日本語でも依頼できます。

## Claude Code から Codex を呼ぶ

### 導入

[Claude Code](https://code.claude.com/docs/en/plugins/mods/overview) 2.1.287 以降と、ログイン済みの [Codex CLI](https://github.com/openai/codex) が必要です。macOS 版 ChatGPT アプリに同梱の CLI も使えます。macOS の Claude Code 2.1.358 と Codex CLI 0.180.0-alpha.5.1 で動作確認しています。

次のコマンドを実行し、作業したいプロジェクトで Claude Code を起動します。

```sh
claude plugin install agent-plus-one --marketplace khakis73/agent-plus-one
```

v0.1.0 でのコマンド名は `/codex` でした。バックグラウンド実行や専用のレビューコマンドが必要なら、OpenAI の[公式プラグイン](https://github.com/openai/codex-plugin-cc)があります。

### 使い方

`/plus-one` だけでモデル一覧と既定値を表示します。`--model` と `--effort` はその依頼だけに適用されます。表示言語の既定は英語です。Codex は依頼文の言語で回答します。

```text
/plus-one --preview
/plus-one --no-context 指数バックオフとは？
/plus-one --read --effort high この修正で競合が起きないか確認して
```

- **会話の共有**　初めて発言を送るときに、送信先と文字数を表示します。共有すると、初回は直近の発言を最大6万文字、以降は新しい発言を送ります。ツール出力は除きます。送信先や作業場所が変わったとき、履歴を送り直すときは再確認します。
- **送ったデータの扱い**　依頼文と共有した会話（Claude の返答を含む）は、Codex に設定されたモデル提供元（既定は OpenAI）に送られ、そちらのデータ設定に従います。個人向けの ChatGPT プランでは、ChatGPT の[データ コントロール](https://help.openai.com/ja-jp/articles/7730893-data-controls-in-chatgpt)で「すべての人のためにモデルを改善する」（Improve the model for everyone）をオフにしない限り、OpenAI のモデルの学習に使われることがあります。
- **Amazon Bedrock**　[Codex を Bedrock で使う設定](https://help.openai.com/en/articles/20001253-configure-codex-with-amazon-bedrock)にしていれば、`/plus-one` も追加の設定なしで Bedrock を使います。依頼は OpenAI ではなく Bedrock に送られます。接続とモデル一覧の取得は仮のキーで確認しましたが、実際の AWS アカウントでの依頼は未確認です。
- **プライバシー**　`--preview` で共有候補を送信せずに確認できます。「今回は依頼文だけ」または `--no-context` は会話を渡さず、一時スレッドを使います。返答は Claude Code に残ります。発言やファイル内の秘密情報は自動で伏せられません。
- **読み取り専用**　`--read` は今回の依頼に限り、Codex のサンドボックスでファイルの書き込みとコマンドのネットワーク通信を禁止します。読み取った内容はモデル提供元に送られます。外部連携の動作までは制限できません。
- **通常の権限**　`--read` を省くと Codex の設定に従い、確認なしで編集が進む場合があります。`--no-context` は権限を変えません。追加のファイル・通信権限はそのターンだけ有効です。未対応の要求は拒否します。Esc で中止しても実施済みの変更は残ります。
- **編集したファイル**　変更されたファイルを結果に表示します。シェルコマンドによる変更は Git の状態を比べて調べるため、Git リポジトリ内だけが対象で、無視設定のファイルは含みません。Codex の作業中に自分で加えた変更も表示されることがあります。

以下は単独で実行します。Codex への送信はありません。

| コマンド | 動作 |
| --- | --- |
| `/plus-one --lang ja` · `/plus-one --lang en` | 表示言語を日本語・英語に変更します。 |
| `/plus-one --reset` | Codex との紐付けと共有許可を解除します。両方の履歴と言語設定は残ります。 |

リセット後は新しいスレッドを使います。Claude Code の会話を再共有するか、「今回は依頼文だけ」を選べます。

## Codex から Claude Code を呼ぶ

**作業は Claude に。許可するのはあなた。** Claude Code が提案する編集とコマンドを1件ずつフォームに表示し、許可するまで実行しません。どちらのモデルも、代わりに答えることはできません。

### 導入

[Claude Code](https://code.claude.com/docs/en/overview)、Anthropic の [API キー](#api-キー)か [Amazon Bedrock](#amazon-bedrock)、Python 3.9 以降が必要です。macOS か Linux で使えます。macOS の ChatGPT アプリ、Claude Code 2.1.358、Codex CLI 0.180.0-alpha.5.1 で動作確認しています。Linux では自動テストだけを確認していて、実際の画面では試していません。

```sh
codex plugin marketplace add khakis73/agent-plus-one
codex plugin add agent-plus-one@khakis73-plugins
```

macOS 版 ChatGPT アプリだけを使っている場合は、`codex` を `/Applications/ChatGPT.app/Contents/Resources/codex-cli/bin/codex` に置き換えます。導入や更新の後は、アプリを再起動してください。

### API キー

Claude Code は、既定では API キーで実行します。料金は [Claude Console](https://platform.claude.com/) のアカウントに請求されます。Anthropic は、第三者ツールには API キーを使うよう求めています。設定方法は2つです。

**キーを出力するコマンドを指定する。** ChatGPT アプリではこちらを使います。macOS では、キーをキーチェーンに保存します。キーは入力を求められるので、シェルの履歴に残りません。

```sh
security add-generic-password -a "$USER" -s agent-plus-one -w
```

続けて `~/.codex/agent-plus-one/config.json` を作ります。

```json
{ "apiKeyHelper": "security find-generic-password -s agent-plus-one -w" }
```

パスワード管理ツールの CLI や、自分だけが読めるファイルの `cat` など、キーを出力するコマンドなら使えます。

**環境変数を使う。** Codex CLI では、設定してある `ANTHROPIC_API_KEY` がプラグインに渡ります。Dock から開いたアプリには届きません。

**サブスクを使う場合（非推奨）。** Claude のサブスクのログインで実行するには、`config.json` に `{ "allowSubscription": true }` を書きます。第三者ツールからのこの使い方は、Anthropic の規約で明確には認められていません。[利用ポリシー](https://www.anthropic.com/legal/aup)は、未承認の手段で Claude を提供することを禁じ、その例にコンシューマー向けサブスクを経由させるサービスを挙げています。利用ポリシーと [Claude Code の規約](https://code.claude.com/docs/en/legal-and-compliance)を読んで、ご自身で判断してください。

### Amazon Bedrock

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

### 使い方

`$plus-one` に続けて依頼を書くか、`$` または `@` のメニューからスキルの **plus-one** を選びます。

```text
$plus-one 上の2案なら、どちらを選ぶ？
$plus-one src/ を読んで、競合が起きないか調べて
$plus-one さっき話したバグを直して
```

必要な権限は Codex が依頼から選びます。質問だけ、作業フォルダの読み取り、編集とコマンドの実行の3段階です。モデルや推論の深さは、依頼文で指定するとその回だけ変わります。

- **会話の共有**　初回に、この会話を共有するかをフォームで確認します。共有すると、あなたと Codex の発言を最大6万文字、以降は新しい発言だけを送ります。ツール出力は除きます。送る全文は事前に確認できます。`task only` は依頼文だけを送ります。作業フォルダや Claude の提供元が変わったときと、会話を巻き戻したときは再確認します。秘密情報は自動で伏せられません。
- **記録が手元にない会話**　ChatGPT アプリの会話には、記録がお使いのマシンに残らないものがあり、プラグインからは読めません。その場合は、Claude に必要なやり取りを Codex が書き出し、送る前に毎回その文面をフォームで確認します。Codex がまとめたものなので、抜けがあるかもしれません。
- **許可**　1回の許可は1つの操作だけに有効です。`ls` のような見るだけのコマンドも確認します。作業フォルダ内のファイルの読み取りは確認しません。iPhone の ChatGPT アプリでは長いフォームの末尾が切れるため、長い内容では先頭でそう知らせます。`read in parts` を選ぶと、全文を分けて読めます。
- **サンドボックスの外で動作**　許可したコマンドは、Codex のサンドボックスの中ではなく、あなた自身の権限で動きます。内容を確かめてから許可してください。Codex の会話が読み取り専用なら、編集とコマンドは断ります。
- **承認の設定が `never` のとき**　Codex がフォームを出せないため、編集とコマンドは断り、質問は会話を付けずに送ります。
- **編集したファイル**　上の説明と同じ方法と制限で一覧にします。中止しても実施済みの変更は残ります。
- **アカウント**　お使いのマシンの Claude Code を起動します。Claude のログイン情報は読み取りません。`apiKeyHelper` は、キーが出力されるかを依頼のたびに確かめるために実行し、キーは保存しません。利用量はキーのアカウントに、[Bedrock](#amazon-bedrock) の場合は AWS のアカウントに、[サブスクの利用をオン](#api-キー)にした場合はサブスクの枠に数えられます。

---

非公式プラグイン（Anthropic・OpenAI とは無関係） · [MIT](LICENSE)
