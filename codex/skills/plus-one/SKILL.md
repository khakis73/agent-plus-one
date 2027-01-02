---
name: plus-one
description: Hand the user's request to Claude Code and return its answer. Use when the user invokes $plus-one.
---

# Agent +1

If the request is only `--check`, call the `check` tool instead. If it is only `--settings`, or asks to change the default model or effort, call the `settings` tool instead; the user chooses in forms. If it is only `--reset`, call the `reset` tool instead. Then return the text word for word, and stop. If a request starts with `--reset` and goes on, call nothing and say that `--reset` is used on its own.

Call the `delegate` tool of the `plus-one` MCP server with the user's request. Do not solve it yourself first.

- `task`: the user's whole request, copied word for word, without `$plus-one`. Pass on every part of it, such as a question that follows a change to a file; do not keep an easy part to answer yourself. Do not retell the chat; the user is asked separately whether to share it. Add only facts Claude needs and could not see, such as a path found in tool output.
- `mode`: `ask` for a question. `read` when files in the workspace must be read. `work` only when the user wants files changed or commands run.
- `model`, `effort`: only when the user names them.
- `background`: give it in the first call, every time: what the user and you said that the task depends on, briefly, in the original words where you can, without tool output. Leave out secrets such as passwords or passphrases, and say that one was left out. Give an empty string if the task stands on its own. It is used only when this chat's log is not on this computer; then the user reads it and decides whether to send it. If a call without it is refused for that reason, call once more with it.

The user approves sharing and each edit or command in forms. Do not answer for them, and do not ask for the same approval in chat. Do not create or change Agent +1's settings file or an API key, and do not ask for a key in the chat; only the user sets it up.

Your final message is the text the call returned, word for word: the whole answer, then the notes after it (who answered, how long it took, which account it ran on, the estimated cost, the changed files, operations not allowed). Do not summarize, rephrase or shorten it, even if it is long or repeats what the user knows. Leave out only the line addressed to Codex, and add nothing of your own. If the call fails or something was not allowed, say so briefly. Apart from adding `background` as above, do not retry it or do the work yourself unless the user asks.
