<img src="docs/icon.svg" width="96" height="96" alt="">

# Agent +1

[日本語](README.ja.md)

Bring the other agent into the chat you already have open. Ask Codex from Claude Code, or Claude Code from Codex. It knows what you have discussed, and its approval requests come to you.

| You are in | You type | Who answers |
| --- | --- | --- |
| Claude Code | `/plus-one` | Codex |
| Codex | `$plus-one` | Claude Code |

Install either side or both. They work independently.

![After the user agrees to share a Claude Code chat, Codex uses it to find a double-charge risk in retry.ts, then fixes it](docs/demo.svg)

Codex knows about the payment API only from the shared chat. The replies are from a real session. Waiting time is shortened and the screen is simplified.

## Codex from Claude Code

### Install

You need [Claude Code](https://code.claude.com/docs/en/plugins/mods/overview) 2.1.287 or later and a signed-in [Codex CLI](https://github.com/openai/codex). The copy bundled with the ChatGPT app for macOS also works. Tested on macOS with Claude Code 2.1.358 and Codex CLI 0.180.0-alpha.5.1.

Run the following, then start Claude Code in your project.

```sh
claude plugin install agent-plus-one --marketplace khakis73/agent-plus-one
```

The command was called `/codex` in v0.1.0. For background jobs and dedicated review commands, see OpenAI's [official plugin](https://github.com/openai/codex-plugin-cc).

### Usage

Run `/plus-one` to see models and defaults. Use `--model` and `--effort` for one request. The interface defaults to English. Codex replies in the language of your prompt.

```text
/plus-one --preview
/plus-one --no-context Explain exponential backoff.
/plus-one --read --effort high Review the patch for race conditions.
```

- **Context.** Before sharing chat text, the plugin shows the provider and character count and asks for permission. Codex receives up to 60,000 characters of recent messages, excluding raw tool output, then only new messages. The plugin asks again if the provider or working directory changes or history needs to be resent.
- **Where it goes.** Your request and any shared chat, including Claude's replies, go to the model provider set in Codex (OpenAI by default) and follow your data settings there. On a personal ChatGPT plan, OpenAI may use them to train its models unless you turn off **Improve the model for everyone** in ChatGPT's [data controls](https://help.openai.com/en/articles/7730893-data-controls-in-chatgpt).
- **Amazon Bedrock.** If you have [set Codex up on Bedrock](https://help.openai.com/en/articles/20001253-configure-codex-with-amazon-bedrock), `/plus-one` uses it with no extra setup, and requests go there instead of OpenAI. Connecting and listing models were checked with a placeholder key. A full request on a live AWS account has not been tested.
- **Privacy.** `--preview` shows the current selection locally. Choose “Prompt only this time” or use `--no-context` to skip chat history and use a temporary thread. The reply stays in Claude Code. Secrets are not redacted.
- **Read-only.** `--read` blocks file writes and command network access in the Codex sandbox for this request. File contents can still reach the model provider. External integrations may operate outside the sandbox.
- **Default permissions.** Without `--read`, Codex may edit files without prompting, depending on your settings. `--no-context` does not change permissions. Extra file or network grants apply for one turn. The plugin denies unsupported requests. Press Esc to stop. Completed edits remain.
- **Edited files.** Replies list the files that changed. Changes made by shell commands are found by comparing Git state, so they are listed only inside a Git repository and exclude ignored files. Edits you make while Codex is working may be listed too.

Run these on their own. Neither sends a request to Codex.

| Command | Effect |
| --- | --- |
| `/plus-one --lang ja` · `/plus-one --lang en` | Set the interface language for this chat. |
| `/plus-one --reset` | Unlink the Codex thread and clear sharing consent. Both histories and your language preference remain. |

The next request starts a new thread. You can share the existing Claude Code chat again or choose “Prompt only this time”.

## Claude Code from Codex

**Claude does the work. You allow each step.** Every edit and shell command Claude Code proposes is shown to you in a form, and nothing runs until you allow it. Neither model can answer for you.

### Install

You need [Claude Code](https://code.claude.com/docs/en/overview), an Anthropic [API key](#api-key) or [Amazon Bedrock](#amazon-bedrock), Python 3.9 or later, and macOS or Linux. Tested on macOS with the ChatGPT app, Claude Code 2.1.358 and Codex CLI 0.180.0-alpha.5.1. On Linux only the automated tests have been run, not a real session.

```sh
codex plugin marketplace add khakis73/agent-plus-one
codex plugin add agent-plus-one@khakis73-plugins
```

If you have only the ChatGPT app for macOS, replace `codex` with `/Applications/ChatGPT.app/Contents/Resources/codex-cli/bin/codex`. Restart the app after installing or updating.

### API key

By default Claude Code runs on an API key, billed to your [Claude Console](https://platform.claude.com/) account. Anthropic asks third-party tools to use one. Set it up in one of two ways.

**A command that prints the key.** This works with the ChatGPT app. On macOS, store the key in your keychain. You are asked to type it, so it stays out of your shell history:

```sh
security add-generic-password -a "$USER" -s agent-plus-one -w
```

Then create `~/.codex/agent-plus-one/config.json`:

```json
{ "apiKeyHelper": "security find-generic-password -s agent-plus-one -w" }
```

Any command that prints the key works, such as a password manager's CLI, or `cat` on a file only you can read.

**An environment variable.** With the Codex CLI, an exported `ANTHROPIC_API_KEY` is passed to the plugin. An app opened from the Dock does not see it.

**Your subscription (not recommended).** To use the sign-in of your Claude subscription, put `{ "allowSubscription": true }` in `config.json`. Anthropic's terms do not clearly allow a third-party tool to do this. Its [usage policy](https://www.anthropic.com/legal/aup) bans unauthorized ways of providing access to Claude, and names services that route requests through consumer subscriptions. Read it and [Claude Code's terms](https://code.claude.com/docs/en/legal-and-compliance), and decide for yourself.

### Amazon Bedrock

If you use Claude Code through Amazon Bedrock, you need no Anthropic API key. Put the settings in `~/.codex/.env`, which both the ChatGPT app and the Codex CLI read, then restart the app:

```sh
CLAUDE_CODE_USE_BEDROCK=1
AWS_REGION=us-east-1
AWS_PROFILE=your-profile
```

- **Credentials.** Instead of `AWS_PROFILE`, you can set a Bedrock API key as `AWS_BEARER_TOKEN_BEDROCK`, or `AWS_ACCESS_KEY_ID` and `AWS_SECRET_ACCESS_KEY` (plus `AWS_SESSION_TOKEN` if temporary). A profile keeps secrets out of this file. If you do put a key here, run `chmod 600 ~/.codex/.env`. With SSO, run `aws sso login` first.
- **Models.** `ANTHROPIC_MODEL`, `ANTHROPIC_DEFAULT_OPUS_MODEL`, `ANTHROPIC_DEFAULT_SONNET_MODEL`, `ANTHROPIC_DEFAULT_HAIKU_MODEL` and `ANTHROPIC_BEDROCK_REGION_PREFIX` work as in [Claude Code's Bedrock guide](https://code.claude.com/docs/en/amazon-bedrock). You can also name a Bedrock model ID or inference profile ARN in a request.
- **Settings in `~/.claude/settings.json` are not used**, including those saved by `/setup-bedrock`. Copy them to `~/.codex/.env`.
- **Bedrock wins** over an API key or subscription when both are set.
- **New AWS accounts.** Some Claude models need a use case form first. Until you submit it, Claude Code may only say "The model … is not available on your bedrock deployment". Submit it in the [Bedrock console](https://console.aws.amazon.com/bedrock/home#/providers/anthropic), then wait about 15 minutes.
- **What has been tested.** On a live AWS account, only a Bedrock API key (Tokyo Region, Claude Sonnet 4.6, one short request). Profiles, access keys and SSO have not been tried.

With the Codex CLI, exported variables work too. Codex itself reads the same AWS variables when [it runs on Bedrock](https://help.openai.com/en/articles/20001253-configure-codex-with-amazon-bedrock). `/plus-one` needs no extra setup: it uses Codex as you have configured it.

### Usage

Type `$plus-one` followed by your request, or choose the **plus-one** skill from the `$` or `@` menu.

```text
$plus-one Which of the two designs above would you pick?
$plus-one Read src/ and look for race conditions.
$plus-one Fix the bug we just discussed.
```

Codex picks the access the request needs: none for a question, reading the workspace, or reading plus edits and commands. Name a model or effort in the request to change it for that request.

- **Context.** The first time, a form asks whether to share this chat. Claude Code receives up to 60,000 characters of what you and Codex said, excluding tool output, then only new messages. You can read the text first. “task only” sends just the request. You are asked again if the workspace or Claude's provider changes, or the chat is rolled back. Secrets are not redacted.
- **Chats without a local log.** Some chats in the ChatGPT app leave no log on your computer, so the plugin cannot read them. Codex then writes down what Claude needs to know, and a form shows you that text each time before it is sent. It is Codex's account, so it may be incomplete.
- **Approvals.** Each one covers one operation. Read-only commands such as `ls` ask too. Reading files in the workspace does not. The ChatGPT app on iPhone cuts long forms off, so a long request says so at the top and offers “read in parts”, which shows all of it.
- **Outside the Codex sandbox.** A command you allow runs with your own permissions, not inside the Codex sandbox. Check it before you allow it. In a read-only Codex chat, edits and commands are refused.
- **Approval policy `never`.** Codex cannot show forms, so edits and commands are refused and questions are sent without the chat.
- **Edited files.** Listed as described above, with the same limits. Stopping does not undo completed edits.
- **Account.** The plugin starts the Claude Code installed on your machine and never reads your Claude sign-in. Before each request it runs your `apiKeyHelper` to check that it gives a key, and does not keep the key. Usage goes to the key's account or, with [Bedrock](#amazon-bedrock), your AWS account, or counts toward your subscription if you [turned that on](#api-key).

---

Independent community plugin, not affiliated with Anthropic or OpenAI · [MIT](LICENSE)
