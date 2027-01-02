<img src="docs/icon.svg" width="96" height="96" alt="">

# Agent +1

[![CI](https://github.com/khakis73/agent-plus-one/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/khakis73/agent-plus-one/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)

[Install](#install) · [Usage](#usage) · [Good to know](#good-to-know) · [日本語](README.ja.md)

**Get a second opinion without leaving the chat.** Agent +1 is a plugin that lets you ask Codex from Claude Code or Claude Code from Codex. If you choose to share the conversation, the other agent can pick up the discussion without a summary or copy-paste.

| You are in | You type | Who answers |
| --- | --- | --- |
| Claude Code | `/plus-one` | Codex |
| Codex | `$plus-one` | Claude Code |

## How to use Claude Code and Codex together

Suppose you're designing a refund flow with Codex and want Claude Code to review the design. Send these messages one at a time in the same Codex chat, waiting for each reply.

```text
What if the refund succeeds but the database update fails?
$plus-one What is the weakest part of this design?
How would you revise your original proposal to address that concern?
```

Claude Code answers the second question. Codex answers the third. In [a real design review (in Japanese)](https://zenn.dev/khakis73/articles/328f18dcd404f0), Claude Code spotted a race between two refund requests even though the second question never mentioned refunds.

It works the same way from Claude Code, where `/plus-one` asks Codex:

```text
/plus-one Given this discussion, what is the weakest part of the design?
/plus-one Fix that with the smallest change.
```

![Codex reviews refund.py, Claude Code finds a problem it missed, and a failing test it adds proves the point](docs/demo-codex.svg)

In this cross-agent code review, requested from Codex, Claude Code catches a bug Codex missed and adds a test that shows a refund of 1400 on an order of 1000. The replies are from a real session. Waiting time is shortened, the screen is simplified, and the note about the account used is left out.

## More ways to get a second opinion

**For an independent code review**, ask Codex from Claude Code without sharing the earlier discussion or allowing file edits.

```text
/plus-one --read --no-context Can refund.py refund more than the order total?
```

**For a second opinion on a paper or research plan**, try asking Claude Code from Codex.

```text
$plus-one As a tough reviewer, what is your strongest objection to this paper's claim?
$plus-one What are we assuming in this research plan without saying so?
```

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

Create a key in the [Claude Console](https://platform.claude.com/settings/keys). Usage is billed to that account. On macOS, store the key in your keychain with this command. It asks for the key, so the key stays out of your shell history:

```sh
security add-generic-password -U -a "$USER" -s agent-plus-one -w
```

Then run `$plus-one --check` in Codex. It tells you whether Anthropic accepts the key and which account pays, or what to do next. It calls no model. For Linux, environment variables and subscriptions, see [other ways to sign in](docs/claude-code-from-codex.md#api-key).

## Usage

`/plus-one` takes options before the prompt. With `$plus-one`, name the model or effort in the request itself. Either way it applies to that request only.

```text
/plus-one --model gpt-6.3-astra --effort high What is the weakest part of this design?
/plus-one --read --no-context Any race conditions in src/queue.ts?
$plus-one Use Opus at high effort. What is the weakest part of this design?
```

To choose the default model and effort, run `/plus-one --settings` or `$plus-one --settings` and pick from the list. Each side keeps its own. See also [all options](docs/codex-from-claude-code.md#options).

## Good to know

- **You decide what is shared.** The plugin asks before it first sends chat text, and leaves out raw tool output. Later requests send only new messages. Secrets are not redacted.
- **Your data goes to the other agent's model provider.** On a personal ChatGPT plan, OpenAI may train on it unless you [turn that off](docs/codex-from-claude-code.md#usage).
- **For an independent opinion, leave the chat out.** Use `/plus-one --no-context`, or choose “task only” in the form `$plus-one` shows.
- **Each answer ends with what it used.** `$plus-one` shows an estimated cost at list prices. `/plus-one` shows tokens and, when Codex reports it, how much of your ChatGPT plan's limits is used.
- **`/plus-one` follows your Codex permissions,** so Codex may edit files without asking. Add `--read` to prevent edits.
- **`$plus-one` asks before every edit and command.** Neither model can answer for you. A command you allow runs with your own permissions, outside the Codex sandbox.

Details: [`/plus-one`](docs/codex-from-claude-code.md) · [`$plus-one`](docs/claude-code-from-codex.md)

For background jobs and dedicated review commands, see OpenAI's [official plugin](https://github.com/openai/codex-plugin-cc).

---

Independent community plugin, not affiliated with Anthropic or OpenAI · [MIT](LICENSE)
