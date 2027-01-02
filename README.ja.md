<img src="docs/icon.svg" width="96" height="96" alt="">

# Agent +1

[![CI](https://github.com/khakis73/agent-plus-one/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/khakis73/agent-plus-one/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)

[導入](#導入) · [使い方](#使い方) · [知っておいてほしいこと](#知っておいてほしいこと) · [English](README.md)

**いまの会話のまま、別の AI にも意見を聞けます。** Agent +1 は Claude Code と Codex を双方向に連携させるプラグインです。会話の共有を許可すると、相手はそれまでの議論を踏まえて答えます。要約もコピペもいりません。

| 使っている画面 | 入力 | 答える相手 |
| --- | --- | --- |
| Claude Code | `/plus-one` | Codex |
| Codex | `$plus-one` | Claude Code |

## Claude Code と Codex に交互に相談する

返金処理について Codex に相談し、途中で Claude Code に設計レビューを頼む例です。同じ Codex の画面で、返事を待ちながら 1 行ずつ入力します。

```text
返金に成功した直後に DB の更新が失敗したら、どうすればいい？
$plus-one この設計の弱点を指摘して
今の指摘を踏まえて、元の案をどう直す？
```

2 行目に答えるのは Claude Code、3 行目はまた Codex です。[Zenn に載せた実例](https://zenn.dev/khakis73/articles/328f18dcd404f0)では、Claude Code への依頼に「返金」とすら書いていません。それでも「この設計」で話が通じ、返金要求が 2 件同時に来ると上限を超えて返金しかねない、と指摘してくれました。

Claude Code で話しているときは、同じように `/plus-one` で Codex に聞けます。

```text
/plus-one ここまでの議論を踏まえて、この設計の弱点を指摘して
/plus-one では、それを最小限の修正で直して
```

![Codex が refund.py を確認し、Claude Code が見落としを見つけ、失敗するテストで裏付ける様子](docs/demo-codex.svg)

こちらは Codex から頼んだコードレビューの例です。Codex が見落とした問題を Claude Code が見つけ、追加したテストで 1000 の注文に 1400 が返金されることを示しました。返答は実際の出力です。待ち時間を短縮し、画面を簡略化して、使ったアカウントについての注記を省いています。

## ほかの使い方

**コードレビューを頼むとき**は、先に出た意見を見せずに聞くこともできます。Claude Code から次のように頼むと、Codex は会話を受け取らず、ファイルも編集しません。

```text
/plus-one --read --no-context refund.py で注文額を超えて返金されるケースはある？
```

**論文や研究計画のレビュー**にも使えます。

```text
$plus-one 査読者の立場から、この論文の主張に最も厳しい反論をして
$plus-one この研究計画が暗黙に仮定していることを洗い出して
```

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
- **使った量の目安が回答の最後に出ます。** `$plus-one` は定価で計算した推定額、`/plus-one` はトークン数と、分かる場合は ChatGPT プランの利用枠の使用率です。
- **`/plus-one` は Codex の権限設定に従います。** 確認なしでファイルが編集される場合があります。編集させたくないときは `--read` を付けます。
- **`$plus-one` は編集とコマンドを1件ずつ確認します。** どちらのモデルも、代わりに許可することはできません。許可したコマンドは Codex のサンドボックスの外で、あなた自身の権限で動きます。

詳しい説明: [`/plus-one`](docs/codex-from-claude-code.ja.md) · [`$plus-one`](docs/claude-code-from-codex.ja.md)

バックグラウンド実行や専用のレビューコマンドが必要なら、OpenAI の[公式プラグイン](https://github.com/openai/codex-plugin-cc)があります。

## 参考

- [Zennの記事](https://zenn.dev/khakis73/articles/328f18dcd404f0): 開発のきっかけや気づき

---

非公式プラグイン（Anthropic・OpenAI とは無関係） · [MIT](LICENSE)
