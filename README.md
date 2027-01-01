<img src="docs/icon.svg" width="96" height="96" alt="">

# Agent +1

[日本語](README.ja.md)

**Get a second opinion without leaving the chat.** Ask Codex from Claude Code, or Claude Code from Codex. Once you agree to share the chat, the other agent knows what you have discussed, so there is nothing to summarize or paste.

| You are in | You type | Who answers |
| --- | --- | --- |
| Claude Code | `/plus-one` | Codex |
| Codex | `$plus-one` | Claude Code |

```text
/plus-one Given this discussion, what is the weakest part of the design?
/plus-one Fix that with the smallest change.
```

It works beyond code too: have it argue against a paper's claim, or look for gaps in a plan.

![Codex reviews refund.ts, Claude Code finds a problem it missed, and the user allows its edit in a form](docs/demo-codex.svg)

Here Codex reviews a refund function, and Claude Code finds a problem it missed. The replies are from a real session. Waiting time is shortened, the screen is simplified, and the note about the account used is left out.

## Install

Install either side or both. They work independently.

### `/plus-one` in Claude Code

You need [Claude Code](https://code.claude.com/docs/en/plugins/mods/overview) 2.1.287 or later and a signed-in [Codex CLI](https://github.com/openai/codex). The copy bundled with the ChatGPT app for macOS also works.

```sh
claude plugin install agent-plus-one --marketplace khakis73/agent-plus-one
```

Start Claude Code in your project and run `/plus-one`. If it lists models, you are ready.

### `$plus-one` in Codex

You need [Claude Code](https://code.claude.com/docs/en/overview), Python 3.9 or later, macOS or Linux, and an Anthropic API key or [Amazon Bedrock](docs/claude-code-from-codex.md#amazon-bedrock).

```sh
codex plugin marketplace add khakis73/agent-plus-one
codex plugin add agent-plus-one@khakis73-plugins
```

If you have only the ChatGPT app for macOS, replace `codex` with `/Applications/ChatGPT.app/Contents/Resources/codex-cli/bin/codex`. Restart the app after installing or updating.

#### API key

Usage is billed to your [Claude Console](https://platform.claude.com/) account. On macOS, store the key in your keychain. You are asked to type it, so it stays out of your shell history:

```sh
security add-generic-password -a "$USER" -s agent-plus-one -w
```

Then create `~/.codex/agent-plus-one/config.json`:

```json
{ "apiKeyHelper": "security find-generic-password -s agent-plus-one -w" }
```

Run `$plus-one --check` to see whether it is set up and which account pays. It calls no model. For Linux, environment variables and subscriptions, see [other ways to sign in](docs/claude-code-from-codex.md#api-key).

## Usage

`/plus-one` takes options before the prompt. With `$plus-one`, name the model or effort in the request itself. Either way it applies to that request only.

```text
/plus-one --model gpt-6.3-astra --effort high What is the weakest part of this design?
/plus-one --read --no-context Any race conditions in src/queue.ts?
$plus-one Use Opus at high effort. What is the weakest part of this design?
```

`/plus-one` on its own lists the models you can choose. See [all options](docs/codex-from-claude-code.md#options) and how to change the default model for [`/plus-one`](docs/codex-from-claude-code.md#default-model) and [`$plus-one`](docs/claude-code-from-codex.md#model-and-effort).

## Good to know

- **You decide what is shared.** The plugin asks before it first sends chat text, and leaves out raw tool output. Later requests send only new messages. Secrets are not redacted.
- **Your data goes to the other agent's model provider.** On a personal ChatGPT plan, OpenAI may train on it unless you [turn that off](docs/codex-from-claude-code.md#usage).
- **For an independent opinion, leave the chat out.** Use `/plus-one --no-context`, or choose “task only” in the form `$plus-one` shows.
- **`/plus-one` follows your Codex permissions,** so Codex may edit files without asking. Add `--read` to prevent edits.
- **`$plus-one` asks before every edit and command.** Neither model can answer for you. A command you allow runs with your own permissions, outside the Codex sandbox.

Details: [`/plus-one`](docs/codex-from-claude-code.md) · [`$plus-one`](docs/claude-code-from-codex.md)

For background jobs and dedicated review commands, see OpenAI's [official plugin](https://github.com/openai/codex-plugin-cc).

---

Independent community plugin, not affiliated with Anthropic or OpenAI · [MIT](LICENSE)
