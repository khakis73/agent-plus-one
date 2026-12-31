<img src="docs/icon.svg" width="96" height="96" alt="">

# Agent +1

[日本語](README.ja.md)

Ask Codex for a second opinion, then have it implement the fix without leaving Claude Code. Each chat keeps its own Codex thread. Claude can use the reply on your next turn.

Codex can use what you already discussed with Claude, and its approval requests appear in Claude Code for you to answer. For background jobs and dedicated review commands, see OpenAI's [official plugin](https://github.com/openai/codex-plugin-cc).

![After the user agrees to share a Claude Code chat, Codex uses it to find a double-charge risk in retry.ts, then fixes it](docs/demo.svg)

Codex knows about the payment API only from the shared chat. The replies are from a real session. Waiting time is shortened and the screen is simplified.

## Install

You need [Claude Code](https://code.claude.com/docs/en/plugins/mods/overview) 2.1.287 or later and a signed-in [Codex CLI](https://github.com/openai/codex). The copy bundled with the ChatGPT app for macOS also works. Tested on macOS with Claude Code 2.1.358 and Codex CLI 0.180.0-alpha.5.1.

Run the following, then start Claude Code in your project.

```sh
claude plugin install agent-plus-one --marketplace khakis73/agent-plus-one
```

The command was called `/codex` in v0.1.0.

## Usage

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

### Chat settings

Run these commands on their own. Neither sends a request to Codex.

| Command | Effect |
| --- | --- |
| `/plus-one --lang ja` · `/plus-one --lang en` | Set the interface language for this chat. |
| `/plus-one --reset` | Unlink the Codex thread and clear sharing consent. Both histories and your language preference remain. |

The next request starts a new thread. You can share the existing Claude Code chat again or choose “Prompt only this time”.

Independent community plugin, not affiliated with Anthropic or OpenAI · [MIT](LICENSE)
