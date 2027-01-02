# Claude Code from Codex

[README](../README.md) · [日本語](claude-code-from-codex.ja.md)

Tested on macOS with the ChatGPT app, Claude Code 2.1.358 and Codex CLI 0.180.0-alpha.5.1. On Linux only the automated tests have been run, not a real session.

## Check the setup

`$plus-one --check` shows which Claude Code is used, which account pays, and what this chat allows. If something is missing, it shows the steps to fix it. It calls no model.

It also asks Anthropic whether the API key is accepted, by requesting the list of models, which is free. It does not check the account's credit, or credentials for Bedrock.

## API key

On macOS, a key stored with the command in the [README](../README.md#api-key) is found automatically. Run the command again to replace it. There are two other ways.

- **Another command.** In `~/.codex/agent-plus-one/config.json`, set `apiKeyHelper` to any command that prints the key, such as a password manager's CLI, or `cat` on a file only you can read:

  ```json
  { "apiKeyHelper": "cat ~/.config/agent-plus-one-key" }
  ```

- **An environment variable.** With the Codex CLI, an exported `ANTHROPIC_API_KEY` is passed to the plugin. An app opened from the Dock does not see it.

The keychain is used only if none of these, Bedrock or a subscription is set up, so storing a key there does not change which account pays. Never paste a key into the chat.

## Subscription (not recommended)

To use the sign-in of your Claude subscription, put `{ "allowSubscription": true }` in `~/.codex/agent-plus-one/config.json`. Anthropic's terms do not clearly allow a third-party tool to do this. Its [usage policy](https://www.anthropic.com/legal/aup) bans unauthorized ways of providing access to Claude, and names services that route requests through consumer subscriptions. Read it and [Claude Code's terms](https://code.claude.com/docs/en/legal-and-compliance), and decide for yourself.

## Amazon Bedrock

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

## Usage

Type `$plus-one` followed by your request, or choose the **plus-one** skill from the `$` or `@` menu.

```text
$plus-one Which of the two designs above would you pick?
$plus-one Read src/ and look for race conditions.
$plus-one Fix the bug we just discussed.
```

Codex picks the access the request needs: none for a question, reading the workspace, or reading plus edits and commands.

### Model and effort

Name them in the request. They apply to that request only. The effort can be low, medium, high, xhigh or max.

```text
$plus-one Use Opus at high effort. What is the weakest part of this design?
```

To choose the defaults, run `$plus-one --settings` and answer two forms: the model, then the effort. They apply to `$plus-one` in every chat.

The choice is saved in `~/.codex/agent-plus-one/config.json`. You can also edit it by hand, for example to use a full model name or a Bedrock model ID:

```json
{ "model": "claude-opus-5-6", "effort": "high" }
```

Keep any other settings in the file, such as `apiKeyHelper`. The model here is used before `ANTHROPIC_MODEL`. The `model` in `~/.claude/settings.json` is not used.

Until you choose, Claude Code's own defaults apply. With Claude Code 2.1.358 these were Opus 5.6 with an API key or Bedrock, and Sonnet 5.6 with a subscription sign-in, all at medium effort. They may change with the version or your plan.

### Reset

Run `$plus-one --reset` on its own to unlink this chat from its Claude session and clear your consent to share it. Both histories and your default model and effort remain. The next request starts a new session and asks about sharing again. If you share, up to 60,000 characters of this chat are sent again, including Claude's earlier answers.

### Details

- **Context.** The first time, a form asks whether to share this chat. Claude Code receives up to 60,000 characters of what you and Codex said, excluding tool output, then only new messages. You can read the text first. “task only” sends just the request. You are asked again if the workspace or Claude's provider changes, or the chat is rolled back. Secrets are not redacted.
- **Branch changes.** In a shared chat, if the Git branch has changed since your last request, Claude is told to check the files again, and the answer says so. The conversation carries on; to keep them apart, start a new chat, or [reset](#reset) and choose “task only”.
- **Chats without a local log.** Some chats in the ChatGPT app leave no log on your computer, so the plugin cannot read them. Codex then writes down what Claude needs to know, and a form shows you that text each time before it is sent. It is Codex's account, so it may be incomplete.
- **Approvals.** Each one covers one operation. Read-only commands such as `ls` ask too. Reading files in the workspace does not. The ChatGPT app on iPhone cuts long forms off, so a long request says so at the top and offers “read in parts”, which shows all of it.
- **Outside the Codex sandbox.** A command you allow runs with your own permissions, not inside the Codex sandbox. Check it before you allow it. In a read-only Codex chat, edits and commands are refused.
- **Approval policy `never`.** Codex cannot show forms, so edits and commands are refused and questions are sent without the chat.
- **Edited files.** Listed [the same way as in `/plus-one`](codex-from-claude-code.md#usage), with the same limits. Stopping does not undo completed edits.
- **Time.** Each answer ends with how long the request took, including your time at the forms. The working time shown by the app is longer, since it also covers Codex's own work.
- **Estimated cost.** Each answer ends with Claude Code's own estimate at list prices. Your bill may differ, so check the account that pays for the exact amount. On a subscription, it is what the request would have cost at API list prices. The cost of a request that failed or was stopped may be included in the next one. Nothing is shown for a model whose price is unknown, or for the first answer in a chat continued from an older version of the plugin.
- **Account.** The plugin starts the Claude Code installed on your machine and never reads your Claude sign-in. Before each request it runs the command that prints your API key to check that it gives one, and does not keep the key. Only `--check` sends the key itself, to Anthropic. Usage goes to the key's account or, with [Bedrock](#amazon-bedrock), your AWS account, or counts toward your subscription if you [turned that on](#subscription-not-recommended).
