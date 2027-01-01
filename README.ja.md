<img src="docs/icon.svg" width="96" height="96" alt="">

# Agent +1

[English](README.md)

**いまの会話のまま、別の AI にも意見を聞けます。** Claude Code から Codex へ、Codex から Claude Code へ。会話の共有に同意すれば、相手はそれまでの議論を踏まえて答えます。要約して貼り付ける手間はいりません。

| 使っている画面 | 入力 | 答える相手 |
| --- | --- | --- |
| Claude Code | `/plus-one` | Codex |
| Codex | `$plus-one` | Claude Code |

```text
/plus-one ここまでの議論を踏まえて、この設計の弱点を指摘して
/plus-one では、それを最小限の修正で直して
```

論文の主張に反論させる、企画書の見落としを探させるなど、プログラミング以外の相談にも使えます。

![Codex が refund.ts を確認し、Claude Code が見落としを見つけ、利用者がフォームで編集を許可する様子](docs/demo-codex.svg)

Codex が返金処理を確認した後、Claude Code が別の問題を見つけた例です。返答は実際の出力です。待ち時間を短縮し、画面を簡略化して、使ったアカウントについての注記を省いています。

## 導入

片方だけでも、両方でも導入できます。それぞれ独立して動きます。

### Claude Code で `/plus-one` を使う

[Claude Code](https://code.claude.com/docs/en/plugins/mods/overview) 2.1.287 以降と、ログイン済みの [Codex CLI](https://github.com/openai/codex) が必要です。macOS 版 ChatGPT アプリに同梱の CLI も使えます。

```sh
claude plugin install agent-plus-one --marketplace khakis73/agent-plus-one
```

作業したいプロジェクトで Claude Code を起動し、`/plus-one` を実行します。モデル一覧が出れば準備完了です。

### Codex で `$plus-one` を使う

[Claude Code](https://code.claude.com/docs/en/overview)、Python 3.9 以降、macOS か Linux と、Anthropic の API キーか [Amazon Bedrock](docs/claude-code-from-codex.ja.md#amazon-bedrock) が必要です。

```sh
codex plugin marketplace add khakis73/agent-plus-one
codex plugin add agent-plus-one@khakis73-plugins
```

macOS 版 ChatGPT アプリだけを使っている場合は、`codex` を `/Applications/ChatGPT.app/Contents/Resources/codex-cli/bin/codex` に置き換えます。導入や更新の後は、アプリを再起動してください。

#### API キー

料金は [Claude Console](https://platform.claude.com/) のアカウントに請求されます。macOS では、キーをキーチェーンに保存します。キーは入力を求められるので、シェルの履歴に残りません。

```sh
security add-generic-password -a "$USER" -s agent-plus-one -w
```

続けて `~/.codex/agent-plus-one/config.json` を作ります。

```json
{ "apiKeyHelper": "security find-generic-password -s agent-plus-one -w" }
```

`$plus-one --check` で、設定できているかと、料金がかかるアカウントを確認できます。モデルは呼びません。Linux、環境変数、サブスクについては[ほかの認証方法](docs/claude-code-from-codex.ja.md#api-キー)を見てください。

## 使い方

`/plus-one` は、依頼文の前に引数を付けます。`$plus-one` は、モデルやエフォートを依頼文の中で指定します。どちらも、その依頼だけに適用されます。

```text
/plus-one --model gpt-6.3-astra --effort high この設計の弱点を指摘して
/plus-one --read --no-context src/queue.ts に競合はない？
$plus-one Opus の effort high で、この設計の弱点を指摘して
```

`/plus-one` だけを実行すると、選べるモデルを表示します。[引数の一覧](docs/codex-from-claude-code.ja.md#引数)と、既定のモデルの変え方（[`/plus-one`](docs/codex-from-claude-code.ja.md#既定のモデル)、[`$plus-one`](docs/claude-code-from-codex.ja.md#モデルとエフォート)）もあります。

## 知っておいてほしいこと

- **共有するかはあなたが決めます。** 会話を初めて送る前に確認します。ツールの生の出力は送りません。以降の依頼では新しい発言だけを送ります。秘密情報は自動で伏せられません。
- **データは相手のモデル提供元に送られます。** 個人向けの ChatGPT プランでは、[設定をオフ](docs/codex-from-claude-code.ja.md#使い方)にしない限り、OpenAI の学習に使われることがあります。
- **先入観のない意見がほしいときは、会話を渡さずに聞けます。** `/plus-one --no-context` を使うか、`$plus-one` のフォームで `task only` を選びます。
- **`/plus-one` は Codex の権限設定に従います。** 確認なしでファイルが編集される場合があります。編集させたくないときは `--read` を付けます。
- **`$plus-one` は編集とコマンドを1件ずつ確認します。** どちらのモデルも、代わりに許可することはできません。許可したコマンドは Codex のサンドボックスの外で、あなた自身の権限で動きます。

詳しい説明: [`/plus-one`](docs/codex-from-claude-code.ja.md) · [`$plus-one`](docs/claude-code-from-codex.ja.md)

バックグラウンド実行や専用のレビューコマンドが必要なら、OpenAI の[公式プラグイン](https://github.com/openai/codex-plugin-cc)があります。

---

非公式プラグイン（Anthropic・OpenAI とは無関係） · [MIT](LICENSE)
