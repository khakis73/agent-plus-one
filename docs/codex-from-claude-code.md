# Codex from Claude Code

[README](../README.md) · [日本語](codex-from-claude-code.ja.md)

Tested on macOS with Claude Code 2.1.358 and Codex CLI 0.180.0-alpha.5.1. The command was called `/codex` in v0.1.0.

![After the user agrees to share a Claude Code chat, Codex uses it to find a double-charge risk in retry.ts, then fixes it](demo.svg)

The replies are from a real session. Waiting time is shortened and the screen is simplified.

## Usage

Put options before the prompt. Codex replies in the language of your prompt.

```text
/plus-one --preview
/plus-one --no-context Explain exponential backoff.
/plus-one --read --effort high Review the patch for race conditions.
```

### Options

| Option | Effect |
| --- | --- |
| `--model NAME` | Use this model for this request. |
| `--effort LEVEL` | Use this reasoning effort for this request. The levels depend on the model. |
| `--read` | Block file writes and command network access for this request. |
| `--no-context` | Send only the prompt, in a temporary thread. |
| `--preview` | Show what would be shared, without sending it. |
| `--` | End of options, for a prompt that itself starts with `--`. |

Run these on their own. None of them sends a request to Codex.

| Command | Effect |
| --- | --- |
| `/plus-one` | List the models, the effort levels and your defaults. |
| `/plus-one --settings` | Choose the [default model and effort](#default-model). |
| `/plus-one --lang ja` · `/plus-one --lang en` | Set the interface language for this chat. The default is English. |
| `/plus-one --reset` | Unlink the Codex thread and clear sharing consent. Both histories and your language preference remain. |

After a reset, the next request starts a new thread. You can share the existing Claude Code chat again or choose “Prompt only this time”.

### Default model

Run `/plus-one --settings` and choose a model, then an effort. To skip the questions, name them:

```text
/plus-one --settings --model gpt-6.3-astra --effort high
```

The default applies to `/plus-one` in every chat and leaves Codex's own settings alone. Until you choose one, or if you choose “Follow Codex”, `/plus-one` uses `model` and `model_reasoning_effort` from `~/.codex/config.toml`. If a model does not support the default effort, its own default is used.

### Details

- **Context.** Before sharing chat text, the plugin shows the provider and character count and asks for permission. Codex receives up to 60,000 characters of recent messages, excluding raw tool output, then only new messages. The plugin asks again if the provider or working directory changes or history needs to be resent.
- **Where it goes.** Your request and any shared chat, including Claude's replies, go to the model provider set in Codex (OpenAI by default) and follow your data settings there. On a personal ChatGPT plan, OpenAI may use them to train its models unless you turn off **Improve the model for everyone** in ChatGPT's [data controls](https://help.openai.com/en/articles/7730893-data-controls-in-chatgpt).
- **Amazon Bedrock.** If you have [set Codex up on Bedrock](https://help.openai.com/en/articles/20001253-configure-codex-with-amazon-bedrock), `/plus-one` uses it with no extra setup, and requests go there instead of OpenAI. Connecting and listing models were checked with a placeholder key. A full request on a live AWS account has not been tested.
- **Privacy.** `--preview` shows the current selection locally. Choose “Prompt only this time” or use `--no-context` to skip chat history and use a temporary thread. The reply stays in Claude Code. Secrets are not redacted.
- **Read-only.** `--read` blocks file writes and command network access in the Codex sandbox for this request. File contents can still reach the model provider. External integrations may operate outside the sandbox.
- **Default permissions.** Without `--read`, Codex may edit files without prompting, depending on your settings. `--no-context` does not change permissions. Extra file or network grants apply for one turn. The plugin denies unsupported requests. Press Esc to stop. Completed edits remain.
- **Branch changes.** If the Git branch in the same directory has changed since your last request, Codex is told to check the files again, and the reply says so. The chat and thread carry on; use `--no-context` or a new chat to keep them apart.
- **Progress.** While Codex works, a line under the prompt shows the elapsed time, the current step, and how many files it has read, commands it has run and files it has edited.
- **Usage.** Each reply ends with the tokens this request used. Cached tokens are part of the input. Tokens used by Codex's subagents are not included. On a ChatGPT plan, it also shows how much of your limits is used when Codex reports it. That is the total for the plan, not for this request. Codex does not report a price, so none is shown.
- **Edited files.** Replies list the files that changed. Changes made by shell commands are found by comparing Git state, so they are listed only inside a Git repository and exclude ignored files. Edits you make while Codex is working may be listed too.
