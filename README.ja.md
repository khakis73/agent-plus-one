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

論文、計画、長い議論など、プログラミング以外の相談にも使えます。

```text
$plus-one 査読者の立場から、この論文の主張に最も厳しい反論をして
$plus-one この研究計画が暗黙に仮定していることを洗い出して
```

![Codex が refund.py を確認し、Claude Code が見落としを見つけ、失敗するテストで裏付ける様子](docs/demo-codex.svg)

Codex が返金処理を確認した後、Claude Code が別の問題を見つけた例です。追加したテストで、1000 の注文に 1400 が返金されると分かります。返答は実際の出力です。待ち時間を短縮し、画面を簡略化して、使ったアカウントについての注記を省いています。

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

[Claude Console](https://platform.claude.com/settings/keys) でキーを作ります。料金はそのアカウントに請求されます。macOS では、次のコマンドでキーチェーンに保存します。キーは入力を求められるので、シェルの履歴に残りません。

```sh
security add-generic-password -U -a "$USER" -s agent-plus-one -w
```

Codex で `$plus-one --check` を実行すると、キーが使えるかと、料金がかかるアカウントが分かります。問題があれば、次にすることを表示します。モデルは呼びません。Linux、環境変数、サブスクについては[ほかの認証方法](docs/claude-code-from-codex.ja.md#api-キー)を見てください。

## 使い方

`/plus-one` は、依頼文の前に引数を付けます。`$plus-one` は、モデルやエフォートを依頼文の中で指定します。どちらも、その依頼だけに適用されます。

```text
/plus-one --model gpt-6.3-astra --effort high この設計の弱点を指摘して
/plus-one --read --no-context src/queue.ts に競合はない？
$plus-one Opus の effort high で、この設計の弱点を指摘して
```

既定のモデルとエフォートは、`/plus-one --settings` か `$plus-one --settings` を実行して一覧から選びます。設定は左右で別々です。[引数の一覧](docs/codex-from-claude-code.ja.md#引数)もあります。

## 知っておいてほしいこと

- **共有するかはあなたが決めます。** 会話を初めて送る前に確認します。ツールの生の出力は送りません。以降の依頼では新しい発言だけを送ります。秘密情報は自動で伏せられません。
- **データは相手のモデル提供元に送られます。** 個人向けの ChatGPT プランでは、[設定をオフ](docs/codex-from-claude-code.ja.md#使い方)にしない限り、OpenAI の学習に使われることがあります。
- **先入観のない意見がほしいときは、会話を渡さずに聞けます。** `/plus-one --no-context` を使うか、`$plus-one` のフォームで `task only` を選びます。
- **`/plus-one` は Codex の権限設定に従います。** 確認なしでファイルが編集される場合があります。編集させたくないときは `--read` を付けます。
- **`$plus-one` は編集とコマンドを1件ずつ確認します。** どちらのモデルも、代わりに許可することはできません。許可したコマンドは Codex のサンドボックスの外で、あなた自身の権限で動きます。

詳しい説明: [`/plus-one`](docs/codex-from-claude-code.ja.md) · [`$plus-one`](docs/claude-code-from-codex.ja.md)

バックグラウンド実行や専用のレビューコマンドが必要なら、OpenAI の[公式プラグイン](https://github.com/openai/codex-plugin-cc)があります。

## 参考

- [Zennの記事](https://zenn.dev/khakis73/articles/328f18dcd404f0): 開発のきっかけや気づき

---

非公式プラグイン（Anthropic・OpenAI とは無関係） · [MIT](LICENSE)
