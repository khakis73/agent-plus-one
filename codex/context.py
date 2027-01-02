"""What the server knows about a Codex chat: its visible messages, its Claude session, its files."""

import hashlib
import json
import os
from pathlib import Path
import subprocess
import tempfile
import uuid

LIMIT = 60_000  # characters of conversation sent at once


def codex_home():
    return Path(os.environ.get("CODEX_HOME") or Path.home() / ".codex").expanduser()


def spoken(event):
    """Only what the user and Codex said. No tool output, reasoning or interim remarks."""
    if event.get("type") == "item_completed":
        item = event["item"]
        role = {"UserMessage": "user", "AgentMessage": "codex"}.get(item.get("type"))
        if not role:
            return None
        text = "\n".join(b["text"] for b in item["content"]
                         if b.get("type") in ("text", "Text") and isinstance(b.get("text"), str))
    else:
        item = event
        role = {"user_message": "user", "agent_message": "codex"}.get(event.get("type"))
        text = event.get("message")
    if not role or (role == "codex" and item.get("phase") not in (None, "final_answer", "FinalAnswer")):
        return None
    if isinstance(text, str) and text.strip():
        return role, text.strip()


def read_chat(thread):
    """Messages and approval policy of exactly this chat. Never guesses from the most recent one.
    Returns None for the messages when Codex keeps no log of it."""
    thread = str(uuid.UUID(thread))
    paths = list((codex_home() / "sessions").glob(f"*/*/*/rollout-*-{thread}.jsonl"))
    if len(paths) != 1 or paths[0].is_symlink():
        return None, None
    turns, policy = [], None
    with paths[0].open("rb") as stream:
        meta = json.loads(next(stream, b"{}"))
        if meta.get("type") != "session_meta" or meta["payload"].get("id") != thread:
            raise ValueError("The chat history does not match this chat. Nothing was sent.")
        for line in stream:
            if not line.endswith(b"\n"):  # still being written
                break
            record = json.loads(line)
            event = record.get("payload")
            if record.get("type") == "turn_context":
                policy = event.get("approval_policy")
            if record.get("type") != "event_msg" or event.get("thread_id", thread) != thread:
                continue
            if event.get("type") == "thread_rolled_back":
                if (count := int(event["num_turns"])) > 0:
                    del turns[-count:]
            elif entry := spoken(event):
                if entry[0] == "user" or not turns:
                    turns.append([])
                turns[-1].append(entry)
    return [entry for turn in turns for entry in turn], policy


def digest(messages):
    return hashlib.sha256(json.dumps(messages).encode()).hexdigest()


def newest(messages):
    """The latest messages within LIMIT, and how many characters were left out."""
    kept, left = [], LIMIT
    for role, text in reversed(messages):
        if left <= 0:
            break
        kept.append((role, text[-left:]))
        left -= len(text)
    return kept[::-1], max(0, -left) + sum(len(t) for _, t in messages[:len(messages) - len(kept)])


# One small file per chat: Claude's session id, whether the user agreed to share the chat, and how far it was
# shared. Never its text.

def state_path(thread):
    return codex_home() / "agent-plus-one" / f"{uuid.UUID(thread)}.json"


def load_state(thread, cwd, provider):
    """The link made for this chat, unless it belongs to another workspace or model provider."""
    try:
        state = json.loads(state_path(thread).read_text(encoding="utf-8"))
        return state if (state["cwd"], state["provider"]) == (cwd, provider) else {}
    except (OSError, ValueError, KeyError, TypeError):
        return {}


def save_state(thread, state):
    path = state_path(thread)
    path.parent.mkdir(mode=0o700, parents=True, exist_ok=True)
    fd, temporary = tempfile.mkstemp(dir=path.parent)  # created with mode 0600
    with os.fdopen(fd, "w", encoding="utf-8") as stream:
        json.dump(state, stream)
    os.replace(temporary, path)


def forget_state(thread):
    """Drop the link and the consent with it. Returns whether there was one."""
    try:
        state_path(thread).unlink()
        return True
    except FileNotFoundError:
        return False


# Shell commands do not report what they changed, so compare Git's view before and after.

def git(cwd, *args):
    return subprocess.run(["git", "--no-optional-locks", "-c", "core.fsmonitor=false", "-C", str(cwd), *args],
                          capture_output=True, check=True, stdin=subprocess.DEVNULL).stdout


def paths(output):
    return [os.fsdecode(p) for p in output.split(b"\0") if p]


def mark(path):
    try:
        if path.is_symlink():
            return os.readlink(path)
        if not path.is_file():
            return None
        content = hashlib.sha256()
        with path.open("rb") as stream:
            while chunk := stream.read(1 << 20):
                content.update(chunk)
        return content.hexdigest()
    except OSError:
        return None


def head(cwd):
    try:
        return git(cwd, "rev-parse", "--verify", "--quiet", "HEAD").strip().decode()
    except subprocess.CalledProcessError:
        return ""  # no commit yet


def branch(cwd):
    """The current branch, or None outside Git."""
    try:
        return git(cwd, "symbolic-ref", "--short", "-q", "HEAD").strip().decode(errors="replace")
    except subprocess.CalledProcessError as error:
        return "detached HEAD" if error.returncode == 1 else None
    except OSError:
        return None


def dirty(root):
    return [p[3:] for p in paths(git(root, "status", "--porcelain=v1", "-z", "--untracked-files=all", "--no-renames"))]


def snapshot(cwd):
    """None outside Git. Ignored files are not tracked."""
    try:
        root = Path(os.fsdecode(git(cwd, "rev-parse", "--show-toplevel").rstrip(b"\n")))
        return root, head(root), {p: mark(root / p) for p in dirty(root)}
    except (OSError, subprocess.CalledProcessError):
        return None


def changed_since(before):
    try:
        root, old, marks = before
        now, new = set(dirty(root)), head(root)
        if old and new and old != new:
            now.update(paths(git(root, "diff", "--name-only", "--no-renames", "-z", old, new)))
        found = {p for p in now if p not in marks} | {p for p, m in marks.items() if mark(root / p) != m}
        return sorted(str(root / p) for p in found)
    except (OSError, subprocess.CalledProcessError):
        return None
