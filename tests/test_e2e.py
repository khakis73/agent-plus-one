"""Real Codex app-server -> server.py -> real Claude Code CLI -> scripted local API.

No model is called, so no Codex or Claude allowance is used.
Run: python3 tests/test_e2e.py
"""

import json
import os
from pathlib import Path
import queue
import shutil
import signal
import subprocess
import sys
import threading
import time
import unittest
import uuid

from loopback import loopback

SERVER = Path(__file__).resolve().parents[1] / "codex/server.py"
CODEX = shutil.which("codex") or "/Applications/ChatGPT.app/Contents/Resources/codex-cli/bin/codex"


class Codex:
    """A minimal app-server client that plays the person at the approval prompt."""

    def __init__(self, work, env, *, policy="on-request", sandbox="workspace-write", answer="allow", sharing="share"):
        home = work.parent / "codexhome"
        home.mkdir()
        passed = {k: v for k, v in env.items() if k != "CODEX_THREAD_ID"} | {"CODEX_HOME": str(home)}
        self.home, self.sharing, self.shared = home, sharing, []
        config = [f'mcp_servers.plus-one.command={json.dumps(sys.executable)}',
                  f'mcp_servers.plus-one.args={json.dumps(["-I", str(SERVER)])}',
                  "mcp_servers.plus-one.tool_timeout_sec=60",
                  *(f"mcp_servers.plus-one.env.{k}={json.dumps(v)}" for k, v in passed.items())]
        self.answer = answer
        self.start([CODEX, "app-server", *(a for c in config for a in ("-c", c))], work,
                   {"HOME": env["HOME"], "PATH": os.environ["PATH"], "CODEX_HOME": str(home)}, policy, sandbox)

    choices, offered = (), ()  # answers to the forms about defaults, and the options they had
    reading = False  # whether the person reads long texts in parts before answering

    def start(self, command, work, env, policy, sandbox):
        self.proc = subprocess.Popen(
            command, cwd=work, env=env, stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, text=True,
            start_new_session=True)
        self.inbox = queue.Queue()
        threading.Thread(target=self.pump, daemon=True).start()
        self.asked, self.lastId = [], 0
        self.request("initialize", {"clientInfo": {"name": "test", "version": "0"},
                                    "capabilities": {"experimentalApi": True}})
        self.send({"method": "initialized"})
        self.thread = self.request("thread/start", {
            "cwd": str(work), "approvalPolicy": policy, "approvalsReviewer": "guardian_subagent",
            "sandbox": sandbox, "ephemeral": True})["thread"]["id"]

    def pump(self):
        for line in self.proc.stdout:
            if line.startswith("{"):
                self.inbox.put(json.loads(line))

    def send(self, message):
        self.proc.stdin.write(json.dumps(message) + "\n")
        self.proc.stdin.flush()

    def request(self, method, params):
        self.lastId += 1
        self.send({"id": self.lastId, "method": method, "params": params})
        while True:
            message = self.inbox.get(timeout=60)
            if message.get("method") == "mcpServer/elicitation/request":
                text = message["params"]["message"]
                options = message["params"]["requestedSchema"]["properties"]["decision"]["enum"]
                if options[0].startswith("keep "):
                    self.offered.append(options)
                    choice = self.choices.pop(0)
                    self.send({"id": message["id"], "result": {"action": "accept", "content": {"decision": choice}}
                               if choice else {"action": "decline"}})
                    continue
                sharing = "share" in options  # the chat, or Codex's account of it
                (self.shared if sharing else self.asked).append(text)
                more = next((o for o in options if o in ("read in parts", "next part")), None) if self.reading else None
                self.send({"id": message["id"], "result": {"action": "accept", "content": {
                    "decision": more or (self.sharing if sharing else self.answer)}}})
            elif message.get("id") == self.lastId and "method" not in message:
                if "error" in message:
                    raise AssertionError(message["error"])
                return message["result"]

    def say(self, *messages):
        """Write this chat's log the way Codex does; a direct tool call leaves none."""
        folder = self.home / "sessions/2026/12/31"
        folder.mkdir(parents=True, exist_ok=True)
        path = folder / f"rollout-2026-12-31T00-00-00-{self.thread}.jsonl"
        if not path.exists():
            path.write_text(json.dumps({"type": "session_meta", "payload": {"id": self.thread}}) + "\n")
        with path.open("a") as log:
            for payload in messages:
                if isinstance(payload, str):
                    payload = {"type": "item_completed", "item": {
                        "type": "UserMessage", "content": [{"type": "text", "text": payload}]}}
                log.write(json.dumps({"type": "event_msg", "payload": payload}) + "\n")

    def delegate(self, task, mode, **options):
        if not list(self.home.glob("sessions/*/*/*/*.jsonl")):
            options.setdefault("background", "")  # no log: give it, as the tool asks
        options = {k: v for k, v in options.items() if v is not None}
        return self.request("mcpServer/tool/call", {
            "threadId": self.thread, "server": "plus-one", "tool": "delegate",
            "arguments": {"task": task, "mode": mode, **options}})

    def check(self, tool="check"):
        return self.request("mcpServer/tool/call", {
            "threadId": self.thread, "server": "plus-one", "tool": tool, "arguments": {}})["content"][0]["text"]

    def choose(self, *choices):
        self.choices, self.offered = list(choices), []
        return self.check("settings")

    def close(self):
        # Codex fetches its plugin list with git in the background. Left alone, git would go on
        # writing to the temporary folder while it is being removed.
        os.killpg(self.proc.pid, signal.SIGKILL)
        self.proc.wait()
        for _ in range(100):
            try:
                os.killpg(self.proc.pid, 0)
            except (ProcessLookupError, PermissionError):  # macOS gives the latter for zombies
                break
            time.sleep(0.05)
        self.proc.stdin.close()
        self.proc.stdout.close()


def write_call(path):
    return {"type": "tool_use", "id": "toolu_1", "name": "Write",
            "input": {"file_path": str(path), "content": "hello\n"}}


DONE = {"type": "text", "text": "finished"}


class EndToEnd(unittest.TestCase):
    def run_work(self, replies, tokens=100, **options):
        context = loopback(replies, tokens)
        work, env, requests = context.__enter__()
        self.addCleanup(context.__exit__, None, None, None)
        codex = Codex(work, env, **options)
        self.addCleanup(codex.close)
        return work, codex, requests

    def test_allowed_write_runs_after_the_person_is_asked(self):
        replies = []
        work, codex, _ = self.run_work(replies)
        replies += [write_call(work / "a.txt"), DONE]
        result = codex.delegate("write a.txt", "work")
        self.assertFalse(result.get("isError"), result)
        self.assertEqual(len(codex.asked), 1)
        self.assertIn("Claude Code wants", codex.asked[0])
        self.assertIn("a.txt", codex.asked[0])
        self.assertEqual((work / "a.txt").read_text(), "hello\n")
        self.assertIn("Files changed", result["content"][0]["text"])
        self.assertIn("Answered by Claude Code", result["content"][0]["text"])
        self.assertTrue(result["content"][0]["text"].startswith("For Codex: show the user everything"))

    def test_denied_write_does_not_run(self):
        replies = []
        work, codex, _ = self.run_work(replies, answer="deny")
        replies += [write_call(work / "a.txt"), DONE]
        codex.delegate("write a.txt", "work")
        self.assertEqual(len(codex.asked), 1)
        self.assertFalse((work / "a.txt").exists())

    def test_harmless_looking_command_still_asks(self):
        replies = [{"type": "tool_use", "id": "toolu_1", "name": "Bash", "input": {"command": "ls"}}, DONE]
        _, codex, _ = self.run_work(replies, answer="deny")
        codex.delegate("list files", "work")
        self.assertEqual(len(codex.asked), 1)

    def test_never_policy_denies_without_asking_and_says_why(self):
        replies = []
        work, codex, _ = self.run_work(replies, policy="never")
        replies += [write_call(work / "a.txt"), DONE]
        result = codex.delegate("write a.txt", "work")
        self.assertEqual(codex.asked, [])
        self.assertFalse((work / "a.txt").exists())
        self.assertIn("'never'", result["content"][0]["text"])

    def test_read_only_chat_refuses_work(self):
        _, codex, requests = self.run_work([], sandbox="read-only")
        result = codex.delegate("write a.txt", "work")
        self.assertTrue(result.get("isError"), result)
        self.assertEqual(requests, [])

    def test_shell_changes_are_reported_but_earlier_ones_are_not(self):
        replies = [{"type": "tool_use", "id": "toolu_1", "name": "Bash",
                    "input": {"command": "echo x > made.txt"}}, DONE]
        work, codex, _ = self.run_work(replies)
        subprocess.run(["git", "init", "-q"], cwd=work, check=True)
        (work / "mine.txt").write_text("before")
        text = codex.delegate("make a file", "work")["content"][0]["text"]
        self.assertIn("made.txt", text)
        self.assertNotIn("mine.txt", text)

    def test_chat_is_shared_once_then_only_new_messages(self):
        _, codex, requests = self.run_work([DONE, DONE, DONE])
        codex.say("goal plum", {"type": "item_completed", "item": {"type": "CommandExecution", "output": "SECRET"}})
        codex.delegate("one", "ask")
        codex.say("next pear")
        codex.delegate("two", "ask")
        self.assertEqual(len(codex.shared), 1)
        first, last = json.dumps(requests[0]["messages"]), json.dumps(requests[-1]["messages"])
        self.assertIn("plum", first)
        self.assertNotIn("SECRET", first)
        self.assertEqual(last.count("plum"), 1)  # continued session, not sent twice
        self.assertIn("pear", last)
        codex.say({"type": "thread_rolled_back", "num_turns": 1}, "instead fig")
        codex.delegate("three", "ask")
        self.assertEqual(len(codex.shared), 2)
        self.assertNotIn("pear", json.dumps(requests[-1]["messages"]))

    def test_time_is_shown_and_says_when_forms_are_part_of_it(self):
        _, codex, _ = self.run_work([DONE] * 2)
        codex.say("goal plum")
        self.assertRegex(codex.delegate("one", "ask")["content"][0]["text"], r"\nClaude Code took \d+s, including your time at the forms\.")
        self.assertRegex(codex.delegate("two", "ask")["content"][0]["text"], r"\nClaude Code took \d+s\.")  # no form this time
        sys.path.insert(0, str(SERVER.parent))
        self.addCleanup(sys.path.remove, str(SERVER.parent))
        from server import time_note
        self.assertEqual([time_note(s, False) for s in (0.4, 59.6, 125)], ["Claude Code took 0s.", "Claude Code took 1m 0s.", "Claude Code took 2m 5s."])

    def test_reset_starts_a_new_session_and_asks_again(self):
        _, codex, requests = self.run_work([DONE] * 3)
        codex.say("goal plum")
        self.assertIn("nothing to reset", codex.check("reset"))
        codex.delegate("first quince", "ask")
        settings = codex.home / "agent-plus-one/config.json"
        settings.write_text('{"effort": "low"}')
        log = next(codex.home.glob("sessions/*/*/*/*.jsonl")).read_text()
        self.assertIn("Both histories are intact", codex.check("reset"))
        self.assertEqual((len(requests), len(codex.shared)), (1, 1))  # nothing was sent or asked
        self.assertEqual(list(settings.parent.iterdir()), [settings])  # the defaults stay
        self.assertEqual(next(codex.home.glob("sessions/*/*/*/*.jsonl")).read_text(), log)
        self.assertIn("nothing to reset", codex.check("reset"))
        codex.sharing = "cancel"
        self.assertTrue(codex.delegate("two", "ask")["isError"])
        self.assertEqual((len(requests), len(codex.shared)), (1, 2))
        codex.sharing = "share"
        codex.delegate("three", "ask")
        sent = json.dumps(requests[-1]["messages"])
        self.assertEqual((sent.count("plum"), sent.count("quince")), (1, 0))  # the chat again, in a new session

    def test_a_branch_change_is_told_once(self):
        work, codex, requests = self.run_work([DONE] * 4)

        def switch(name):
            subprocess.run(["git", "-C", work, "symbolic-ref", "HEAD", f"refs/heads/{name}"], check=True)

        def told(task):
            text = codex.delegate(task, "ask")["content"][0]["text"]
            sent = json.dumps(requests[-1]["messages"])
            return "feature/a → feature/b" in text, sent.count("branch_change")
        subprocess.run(["git", "init", "-q", work], check=True)
        switch("feature/a")
        codex.say("goal plum")
        self.assertEqual(told("one"), (False, 0))
        switch("feature/b")
        self.assertEqual(told("two"), (True, 1))
        self.assertEqual(told("three"), (False, 1))  # only in the earlier message of the same session
        codex.say({"type": "thread_rolled_back", "num_turns": 1}, "instead fig")
        switch("feature/c")
        self.assertEqual(told("four"), (False, 0))  # a new session has nothing out of date

    def test_cost_is_for_this_request_not_the_whole_session(self):
        _, codex, _ = self.run_work([DONE] * 5, tokens=100_000)
        codex.say("goal plum")

        def cost(model="claude-opus-5-6"):
            text = codex.delegate("one", "ask", model=model)["content"][0]["text"]
            return next((line for line in text.splitlines() if "Estimated cost" in line), None)
        first = cost()
        self.assertRegex(first, r"about \$0\.[1-9]")
        self.assertEqual(cost(), first)  # Claude Code's own total has doubled
        self.assertIsNone(cost("claude-unknown-9"))  # its price would be a guess
        self.assertEqual(cost(), first)
        state = next((codex.home / "agent-plus-one").glob("*.json"))
        saved = json.loads(state.read_text())
        del saved["cost"]  # as saved by 0.6.0
        state.write_text(json.dumps(saved))
        self.assertIsNone(cost())

    def test_a_chat_that_was_empty_at_first_is_not_shared_without_asking(self):
        _, codex, requests = self.run_work([DONE] * 4)
        codex.say()  # the log exists, but nobody has said anything yet
        codex.delegate("one", "ask")
        self.assertEqual(codex.shared, [])
        codex.say("goal plum")
        codex.sharing = "cancel"
        self.assertTrue(codex.delegate("two", "ask")["isError"])
        self.assertEqual(len(codex.shared), 1)
        codex.sharing = "task only"
        codex.delegate("three", "ask")
        self.assertEqual(len(codex.shared), 2)
        self.assertNotIn("plum", json.dumps([r["messages"] for r in requests]))
        codex.sharing = "share"
        codex.delegate("four", "ask")
        self.assertEqual(len(codex.shared), 3)
        self.assertIn("plum", json.dumps(requests[-1]["messages"]))
        codex.say("next pear")
        codex.delegate("five", "ask")
        self.assertEqual(len(codex.shared), 3)  # agreed once, so only new messages from here

    def test_rolling_back_to_an_empty_chat_ends_the_consent(self):
        _, codex, requests = self.run_work([DONE] * 3)
        codex.say("goal plum")
        codex.delegate("one", "ask")
        codex.say({"type": "thread_rolled_back", "num_turns": 1})
        codex.delegate("two", "ask")
        codex.say("instead quince")
        codex.sharing = "cancel"
        self.assertTrue(codex.delegate("three", "ask")["isError"])
        self.assertEqual(len(codex.shared), 2)
        self.assertNotIn("quince", json.dumps([r["messages"] for r in requests]))

    def test_links_saved_without_consent_ask_again(self):
        """Versions up to 0.5.0 did not record it."""
        _, codex, requests = self.run_work([DONE] * 2)
        codex.say("goal plum")
        codex.delegate("one", "ask")
        path = next((codex.home / "agent-plus-one").glob("*.json"))
        state = json.loads(path.read_text())
        self.assertTrue(state.pop("agreed"))
        path.write_text(json.dumps(state))
        codex.delegate("two", "ask")
        self.assertEqual(len(codex.shared), 2)
        self.assertEqual(json.dumps(requests[-1]["messages"]).count("plum"), 1)  # a new Claude session

    def test_model_cannot_decide_about_sharing(self):
        _, codex, _ = self.run_work([DONE])
        codex.say("goal plum")
        codex.delegate("one", "ask", share=False)
        self.assertEqual(len(codex.shared), 1)

    def test_logged_never_policy(self):
        _, codex, requests = self.run_work([DONE], policy="never")
        codex.say("goal plum")
        with next(codex.home.glob("sessions/*/*/*/*.jsonl")).open("a") as log:
            log.write(json.dumps({"type": "turn_context", "payload": {"approval_policy": "never"}}) + "\n")
        self.assertTrue(codex.delegate("one", "work")["isError"])
        self.assertEqual(requests, [])
        self.assertIn("Only the task", codex.delegate("one", "ask")["content"][0]["text"])
        self.assertNotIn("plum", json.dumps(requests[-1]["messages"]))

    def test_refusing_to_share(self):
        _, codex, requests = self.run_work([DONE], sharing="cancel")
        codex.say("goal plum")
        self.assertTrue(codex.delegate("one", "ask")["isError"])
        self.assertEqual(requests, [])
        codex.sharing = "task only"
        codex.delegate("one", "ask")
        self.assertNotIn("plum", json.dumps(requests[-1]["messages"]))
        self.assertFalse((codex.home / "agent-plus-one").exists())

    def test_without_a_log_a_missing_background_is_asked_for(self):
        _, codex, requests = self.run_work([DONE])
        result = codex.delegate("one", "ask", background=None)
        self.assertTrue(result["isError"])
        self.assertIn("'background'", result["content"][0]["text"])
        self.assertEqual((requests, codex.shared), ([], []))
        text = codex.delegate("one", "ask", background="goal plum")["content"][0]["text"]
        self.assertIn("goal plum", codex.shared[0])  # the person sees the text itself
        self.assertIn("plum", json.dumps(requests[-1]["messages"]))
        self.assertIn("own account", text)

    def test_background_is_sent_only_if_the_person_shares_it(self):
        _, codex, requests = self.run_work([DONE], sharing="cancel")
        self.assertTrue(codex.delegate("one", "ask", background="goal plum")["isError"])
        self.assertEqual(requests, [])
        codex.sharing = "task only"
        text = codex.delegate("one", "ask", background="goal plum")["content"][0]["text"]
        self.assertNotIn("plum", json.dumps(requests[-1]["messages"]))
        self.assertIn("Only the task", text)

    def test_background_is_ignored_when_the_log_is_there(self):
        _, codex, requests = self.run_work([DONE])
        codex.say("goal plum")
        codex.delegate("one", "ask", background="made-up retelling")
        sent = json.dumps(requests[-1]["messages"])
        self.assertIn("plum", sent)
        self.assertNotIn("made-up retelling", sent)

    def test_long_command_warns_at_the_top_and_can_be_read_in_parts(self):
        command = "true " + " ".join(f"word{i}" for i in range(900)) + "; touch last.txt"
        call = {"type": "tool_use", "id": "toolu_1", "name": "Bash", "input": {"command": command}}
        work, codex, _ = self.run_work([call, DONE], answer="deny")
        codex.reading = True
        codex.delegate("run it", "work")
        first, *parts = codex.asked
        self.assertTrue(first.startswith("Long text"))
        self.assertIn("left out here", first)
        self.assertTrue(first.endswith("; touch last.txt"))
        self.assertEqual("".join(p.split("\n\n", 1)[1] for p in parts), command)  # nothing is missing
        self.assertTrue(parts[-1].startswith(f"Part {len(parts)} of {len(parts)}"))
        self.assertFalse((work / "last.txt").exists())

    def test_reading_in_parts_then_allowing_runs_once(self):
        call = {"type": "tool_use", "id": "toolu_1", "name": "Bash",
                "input": {"command": "\n".join(f"echo {i} >> out.txt" for i in range(30))}}
        work, codex, _ = self.run_work([call, DONE])
        codex.reading = True
        codex.delegate("run it", "work")
        self.assertEqual(len(codex.asked), 4)  # the overview and three parts
        self.assertEqual((work / "out.txt").read_text().split(), [str(i) for i in range(30)])

    def test_long_background_can_be_read_in_parts(self):
        _, codex, requests = self.run_work([DONE])
        codex.reading = True
        codex.delegate("one", "ask", background="\n".join(f"目的{i}" for i in range(40)) + " plum")
        self.assertTrue(codex.shared[0].startswith("Long text"))
        self.assertIn("plum", codex.shared[-1])
        self.assertIn("plum", json.dumps(requests[-1]["messages"]))

    def test_path_is_short_inside_the_workspace_and_full_outside(self):
        replies = []
        work, codex, _ = self.run_work(replies, answer="deny")
        replies += [write_call(work / "sub/a.txt"), DONE, write_call(work / "../outside.txt"), DONE]
        codex.delegate("write", "work")
        codex.delegate("write", "work")
        self.assertIn("\n\nsub/a.txt\n\n", codex.asked[0])
        self.assertIn(f"\n\n{work.parent}", codex.asked[1])

    def test_at_sign_does_not_attach_a_file(self):
        work, codex, requests = self.run_work([DONE])
        (work / "secret.txt").write_text("SECRET")
        codex.delegate("see @secret.txt", "read")
        self.assertNotIn("SECRET", json.dumps(requests[-1]))


class Account(unittest.TestCase):
    """Which Claude account a run may use. The keys and tokens here are fake."""

    def start(self, replies, settings=None, key=None, keychain=None, **options):
        context = loopback(replies)
        work, env, requests = context.__enter__()
        self.addCleanup(context.__exit__, None, None, None)
        del env["ANTHROPIC_API_KEY"]
        env["CLAUDE_CODE_OAUTH_TOKEN"] = "fake-subscription"  # stands in for a subscription sign-in
        if key:
            env["ANTHROPIC_API_KEY"] = key
        # Stands in for macOS's command, so that the tests never look into a real keychain.
        fake = work.parent / "bin/security"
        fake.parent.mkdir()
        fake.write_text("#!/bin/sh\n" + (
            f'case "$*" in "find-generic-password -s agent-plus-one") ;; '
            f'"find-generic-password -s agent-plus-one -w") echo {keychain} ;; *) exit 2 ;; esac\n'
            if keychain else "exit 44\n"))
        fake.chmod(0o755)
        env["PATH"] = f"{fake.parent}:{env['PATH']}"
        codex = Codex(work, env, **options)
        self.addCleanup(codex.close)
        if settings is not None:
            path = codex.home / "agent-plus-one/config.json"
            path.parent.mkdir(exist_ok=True)
            path.write_text(json.dumps(settings))
        return work, codex, requests

    def assert_nothing_sent(self, codex, requests, result, reason):
        self.assertTrue(result.get("isError"), result)
        self.assertIn(reason, result["content"][0]["text"])
        self.assertEqual(requests, [])
        self.assertEqual(codex.shared, [])  # not asked to share what cannot be sent

    def test_subscription_is_refused_by_default(self):
        _, codex, requests = self.start([DONE])
        codex.say("goal plum")
        self.assert_nothing_sent(codex, requests, codex.delegate("one", "ask"), "no API key is set up")

    def test_model_cannot_turn_the_subscription_on(self):
        _, codex, requests = self.start([DONE])
        result = codex.delegate("one", "ask", allowSubscription=True)
        self.assert_nothing_sent(codex, requests, result, "no API key is set up")

    def test_subscription_runs_when_the_user_turns_it_on(self):
        _, codex, requests = self.start([DONE], {"allowSubscription": True})
        text = codex.delegate("one", "ask")["content"][0]["text"]
        self.assertIn("This ran on your Claude sign-in", text)
        self.assertIn("At API list prices, this would have cost less than $0.01.", text)
        self.assertIsNone(requests[-1]["x_api_key"])

    def test_environment_key_is_used_over_the_sign_in(self):
        _, codex, requests = self.start([DONE], key="fake-env-key")
        text = codex.delegate("one", "ask")["content"][0]["text"]
        self.assertNotIn("sign-in", text)
        self.assertEqual(requests[-1]["x_api_key"], "fake-env-key")

    def test_helper_key_is_used_over_the_sign_in_and_edits_still_ask(self):
        replies = []
        work, codex, requests = self.start(replies, {"apiKeyHelper": "echo fake-helper-key"})
        replies += [write_call(work / "a.txt"), DONE]
        text = codex.delegate("write a.txt", "work")["content"][0]["text"]
        self.assertEqual(len(codex.asked), 1)
        self.assertTrue((work / "a.txt").exists())
        self.assertNotIn("sign-in", text)
        self.assertNotIn("fake-helper-key", text)
        self.assertEqual({r["x_api_key"] for r in requests}, {"fake-helper-key"})

    def test_failing_helper_sends_nothing_even_with_the_subscription_on(self):
        _, codex, requests = self.start([DONE], {"apiKeyHelper": "false", "allowSubscription": True})
        self.assert_nothing_sent(codex, requests, codex.delegate("one", "ask"), "gave no key")

    def assert_check(self, codex, requests, *expected):
        text = codex.check()
        for part in expected:
            self.assertIn(part, text)
        self.assertNotIn("fake-", text)  # no key or token
        self.assertEqual((requests, codex.shared, codex.asked), ([], [], []))

    def test_check_names_the_account_and_sends_nothing(self):
        _, codex, requests = self.start([DONE], {"apiKeyHelper": "echo fake-helper-key"})
        codex.say("goal plum")
        self.assert_check(codex, requests, "is set up", "an API key from apiKeyHelper", "waits for your approval",
                          "can be shared after you agree", "Anthropic accepts the key")

    def test_check_marks_the_subscription(self):
        _, codex, requests = self.start([DONE], {"allowSubscription": True}, sandbox="read-only")
        self.assert_check(codex, requests, "is set up", "not recommended", "this chat is read-only",
                          "log is not on this computer")

    def test_check_says_what_is_wrong(self):
        _, codex, requests = self.start([DONE])
        self.assert_check(codex, requests, "is not ready", "no API key is set up", "security add-generic-password",
                          "Do not paste the key into this chat")
        (codex.home / "agent-plus-one").mkdir(exist_ok=True)
        (codex.home / "agent-plus-one/config.json").write_text('{"apiKeyHelper": "echo fake-helper-key; false"}')
        self.assert_check(codex, requests, "is not ready", "gave no key")

    def test_key_in_the_keychain_needs_no_settings_file(self):
        _, codex, requests = self.start([DONE], keychain="fake-keychain-key")
        self.assert_check(codex, requests, "is set up", "an API key from your keychain", "Anthropic accepts the key")
        codex.delegate("one", "ask")
        self.assertEqual(requests[-1]["x_api_key"], "fake-keychain-key")
        codex.choose("opus", "high")  # saves only these, not the command for the key
        self.assertEqual(json.loads((codex.home / "agent-plus-one/config.json").read_text()),
                         {"model": "opus", "effort": "high"})

    def test_a_key_in_the_keychain_does_not_change_who_pays(self):
        _, codex, requests = self.start([DONE], {"allowSubscription": True}, keychain="fake-keychain-key")
        self.assertIn("This ran on your Claude sign-in", codex.delegate("one", "ask")["content"][0]["text"])
        self.assertIsNone(requests[-1]["x_api_key"])

    def test_environment_key_comes_before_the_keychain(self):
        _, codex, requests = self.start([DONE], key="fake-env-key", keychain="fake-keychain-key")
        self.assert_check(codex, requests, "an API key from ANTHROPIC_API_KEY", "Anthropic accepts the key")
        codex.delegate("one", "ask")
        self.assertEqual(requests[-1]["x_api_key"], "fake-env-key")

    def test_check_says_when_a_key_is_refused(self):
        _, codex, requests = self.start([], keychain="fake-refused-key")
        self.assert_check(codex, requests, "is not ready", "does not accept the API key from your keychain",
                          "security add-generic-password -U")
        path = codex.home / "agent-plus-one/config.json"
        path.parent.mkdir(exist_ok=True)
        for helper in ("echo fake-refused-key", "echo not a key"):
            path.write_text(json.dumps({"apiKeyHelper": helper}))
            self.assert_check(codex, requests, "is not ready", "does not accept the API key from apiKeyHelper")

    def test_chosen_defaults_are_used_and_a_request_can_override_them(self):
        _, codex, requests = self.start([DONE] * 3, {"apiKeyHelper": "echo fake-helper-key", "other": "é"})
        path = codex.home / "agent-plus-one/config.json"
        path.chmod(0o600)
        self.assertIn("haiku, effort: low", codex.choose("haiku", "low"))
        self.assertEqual(codex.offered[0], ["keep Claude Code's default", "opus", "sonnet", "haiku"])
        self.assertEqual(json.loads(path.read_text()),
                         {"apiKeyHelper": "echo fake-helper-key", "other": "é", "model": "haiku", "effort": "low"})
        self.assertEqual(path.stat().st_mode & 0o777, 0o600)
        self.assertEqual(requests, [])
        self.assertIn("Default model: haiku, effort: low", codex.check())
        codex.delegate("one", "ask")
        self.assertIn("haiku", requests[-1]["model"])
        self.assertEqual(requests[-1]["output_config"]["effort"], "low")
        codex.delegate("two", "ask", model="opus", effort="high")
        self.assertIn("opus", requests[-1]["model"])
        self.assertEqual(requests[-1]["output_config"]["effort"], "high")
        codex.choose("Claude Code's default", "keep low")
        self.assertEqual(json.loads(path.read_text()),
                         {"apiKeyHelper": "echo fake-helper-key", "other": "é", "effort": "low"})

    def test_dismissing_either_form_changes_nothing(self):
        _, codex, _ = self.start([])
        self.assertIn("Nothing was changed", codex.choose(None))
        self.assertIn("Nothing was changed", codex.choose("opus", None))
        self.assertFalse((codex.home / "agent-plus-one/config.json").exists())
        codex.choose("opus", "keep Claude Code's default")  # the file is made when there is none
        path = codex.home / "agent-plus-one/config.json"
        self.assertEqual(json.loads(path.read_text()), {"model": "opus"})
        path.write_text('{"model": ')
        self.assertIn("not valid JSON", codex.choose("haiku", "low"))
        self.assertEqual(path.read_text(), '{"model": ')
        path.write_text('{"effort": "huge"}')
        self.assertIn("must be one of", codex.check())

    def test_changing_the_provider_asks_about_sharing_again(self):
        _, codex, requests = self.start([DONE, DONE], key="fake-env-key")
        codex.say("goal plum")
        codex.delegate("one", "ask")
        state = next((codex.home / "agent-plus-one").glob("*.json"))
        state.write_text(json.dumps({**json.loads(state.read_text()), "provider": "bedrock"}))
        codex.delegate("two", "ask")
        self.assertEqual(len(codex.shared), 2)
        self.assertEqual(json.dumps(requests[-1]["messages"]).count("plum"), 1)  # a new Claude session


class Plugin(unittest.TestCase):
    def test_installs_from_the_marketplace_and_answers(self):
        root = SERVER.parents[1]
        with loopback([]) as (work, env, _):
            home = work.parent / "codexhome"
            home.mkdir()
            env = {"HOME": env["HOME"], "PATH": os.environ["PATH"], "CODEX_HOME": str(home)}
            for args in (["marketplace", "add", str(root)], ["add", "agent-plus-one@khakis73-plugins"]):
                subprocess.run([CODEX, "plugin", *args], env=env, check=True, capture_output=True)
            codex = Codex.__new__(Codex)
            codex.home = home
            codex.start([CODEX, "app-server"], work, env, "on-request", "read-only")
            try:
                result = codex.delegate("x", "work")
                self.assertIn("read-only", result["content"][0]["text"])  # said by server.py
                skills = json.dumps(codex.request("skills/list", {"cwds": [str(work)]}))
                self.assertIn("skills/plus-one/SKILL.md", skills)
            finally:
                codex.close()

    def test_bedrock_settings_in_codex_env_file_reach_claude(self):
        """As the app sees them: only ~/.codex/.env, no shell variables."""
        root, replies = SERVER.parents[1], []
        with loopback(replies) as (work, env, requests):
            home = work.parent / "codexhome"
            home.mkdir()
            url = env["ANTHROPIC_BASE_URL"]
            env = {"HOME": env["HOME"], "PATH": os.environ["PATH"], "CODEX_HOME": str(home)}
            for args in (["marketplace", "add", str(root)], ["add", "agent-plus-one@khakis73-plugins"]):
                subprocess.run([CODEX, "plugin", *args], env=env, check=True, capture_output=True)
            arn = "arn:aws:bedrock:us-east-1:123456789012:application-inference-profile/abc"
            bedrock = ("CLAUDE_CODE_USE_BEDROCK=1\nAWS_REGION=us-east-1\nAWS_BEARER_TOKEN_BEDROCK=fake-bedrock-key\n"
                       f"ANTHROPIC_MODEL=us.anthropic.claude-opus-5-5\nANTHROPIC_BEDROCK_BASE_URL={url}\n")
            (home / ".env").write_text(bedrock)
            codex = Codex.__new__(Codex)
            codex.home, codex.answer, codex.sharing, codex.shared = home, "allow", "share", []
            codex.start([CODEX, "app-server"], work, env, "on-request", "workspace-write")
            try:
                self.assertIn("Runs on: bedrock", codex.check())
                self.assertEqual(requests, [])
                replies += [write_call(work / "a.txt"), DONE]
                result = codex.delegate("write a.txt", "work")
                self.assertFalse(result.get("isError"), result)
                self.assertEqual(len(codex.asked), 1)
                self.assertTrue((work / "a.txt").exists())
                self.assertNotIn("sign-in", result["content"][0]["text"])
                self.assertIn("Estimated cost: less than $0.01 at list prices.", result["content"][0]["text"])
                self.assertTrue(all(r.get("bedrock") for r in requests))
                self.assertEqual({r["authorization"] for r in requests}, {"Bearer fake-bedrock-key"})
                self.assertEqual(requests[-1]["model"], "us.anthropic.claude-opus-5-5")
                replies += [DONE]
                self.assertFalse(codex.delegate("one", "ask", model=arn).get("isError"))
                self.assertEqual(requests[-1]["model"], arn)
            finally:
                codex.close()


class Update(unittest.TestCase):
    def test_approval_survives_removal_of_the_installed_files(self):
        replies = []
        with loopback(replies) as (work, env, _):
            replies += [write_call(work / "a.txt"), DONE]
            copy = work.parent / "installed"
            shutil.copytree(SERVER.parent, copy)
            server = subprocess.Popen([sys.executable, "-I", str(copy / "server.py")], env=env, text=True,
                                      stdin=subprocess.PIPE, stdout=subprocess.PIPE)
            def call(message):
                server.stdin.write(json.dumps(message) + "\n")
                server.stdin.flush()
                return json.loads(server.stdout.readline())
            try:
                call({"id": 0, "method": "ping"})
                shutil.rmtree(copy)
                question = call({"id": 1, "method": "tools/call", "params": {
                    "name": "delegate", "arguments": {"task": "write", "mode": "work", "background": ""},
                    "_meta": {"threadId": str(uuid.uuid4()), "codex/sandbox-state": {"sandboxCwd": str(work)}}}})
                self.assertEqual(question.get("method"), "elicitation/create", question)
                call({"id": question["id"], "result": {"action": "accept", "content": {"decision": "allow"}}})
                self.assertTrue((work / "a.txt").exists())
            finally:
                server.kill()
                server.wait()
                server.stdin.close()
                server.stdout.close()


class Cancel(unittest.TestCase):
    """Speaks MCP to server.py directly, since only a model turn makes Codex cancel a call."""

    def test_cancelling_stops_a_running_command(self):
        replies = [{"type": "tool_use", "id": "toolu_1", "name": "Bash", "input": {"command": ""}}, DONE]
        with loopback(replies) as (work, env, _):
            replies[0]["input"]["command"] = f"touch {work}/started; sleep 6; touch {work}/late.txt"
            server = subprocess.Popen([sys.executable, "-I", str(SERVER)], env=env, text=True,
                                      stdin=subprocess.PIPE, stdout=subprocess.PIPE)
            def send(message):
                server.stdin.write(json.dumps(message) + "\n")
                server.stdin.flush()
            try:
                send({"id": 1, "method": "tools/call", "params": {
                    "name": "delegate", "arguments": {"task": "run it", "mode": "work", "background": ""},
                    "_meta": {"threadId": str(uuid.uuid4()), "codex/sandbox-state": {"sandboxCwd": str(work)}}}})
                question = json.loads(server.stdout.readline())
                send({"id": question["id"], "result": {"action": "accept", "content": {"decision": "allow"}}})
                for _ in range(100):
                    if (work / "started").exists():
                        break
                    time.sleep(0.1)
                self.assertTrue((work / "started").exists())
                send({"method": "notifications/cancelled", "params": {"requestId": 1}})
                send({"id": 2, "method": "ping"})
                self.assertEqual(json.loads(server.stdout.readline())["id"], 2)  # no reply to call 1
                time.sleep(7)
                self.assertFalse((work / "late.txt").exists())
            finally:
                server.kill()
                server.wait()
                server.stdin.close()
                server.stdout.close()


if __name__ == "__main__":
    unittest.main()
