<img src="docs/icon.svg" width="96" height="96" alt="">

# Agent +1

[English](README.md)

Claude Code の会話を引き継いで、Codex に相談や実装を頼めます。会話ごとに専用の Codex スレッドがあり、返答をもとに Claude と議論を続けられます。

Codex からの許可要求には、Claude Code 上でそのまま答えられます。バックグラウンド実行や専用のレビューコマンドが必要なら、OpenAI の[公式プラグイン](https://github.com/openai/codex-plugin-cc)があります。

![会話の共有に同意すると、Codex が Claude との会話を踏まえて retry.ts の二重請求の危険を指摘し、続けて直す様子](docs/demo.svg)

Codex は、共有された会話から決済 API の話を把握しています。返答は実際の出力で、待ち時間を短縮し、画面を簡略化しています。日本語でも依頼できます。

## 導入

[Claude Code](https://code.claude.com/docs/en/plugins/mods/overview) 2.1.287 以降と、ログイン済みの [Codex CLI](https://github.com/openai/codex) が必要です。macOS 版 ChatGPT アプリに同梱の CLI も使えます。macOS の Claude Code 2.1.358 と Codex CLI 0.180.0-alpha.5.1 で動作確認しています。

次のコマンドを実行し、作業したいプロジェクトで Claude Code を起動します。

```sh
claude plugin install agent-plus-one --marketplace khakis73/agent-plus-one
```

v0.1.0 でのコマンド名は `/codex` でした。

## 使い方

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

### 会話ごとの設定

以下は単独で実行します。Codex への送信はありません。

| コマンド | 動作 |
| --- | --- |
| `/plus-one --lang ja` · `/plus-one --lang en` | 表示言語を日本語・英語に変更します。 |
| `/plus-one --reset` | Codex との紐付けと共有許可を解除します。両方の履歴と言語設定は残ります。 |

リセット後は新しいスレッドを使います。Claude Code の会話を再共有するか、「今回は依頼文だけ」を選べます。

非公式プラグイン（Anthropic・OpenAI とは無関係） · [MIT](LICENSE)
