"""Exercise the installed Claude CLI with a local, scripted Messages API."""

import base64
import contextlib
import gzip
import json
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import re
import shutil
import struct
import tempfile
import threading
from urllib.parse import unquote
import uuid
import zlib


def aws_frame(event):
    """One message of the binary event stream that Bedrock's InvokeModel answers with."""
    def header(name, value):
        return bytes([len(name)]) + name.encode() + b"\x07" + struct.pack(">H", len(value)) + value.encode()
    headers = (header(":message-type", "event") + header(":event-type", "chunk")
               + header(":content-type", "application/json"))
    payload = json.dumps({"bytes": base64.b64encode(json.dumps(event).encode()).decode()}).encode()
    start = struct.pack(">II", len(headers) + len(payload) + 16, len(headers))
    message = start + struct.pack(">I", zlib.crc32(start)) + headers + payload
    return message + struct.pack(">I", zlib.crc32(message))


@contextlib.contextmanager
def loopback(replies, tokens=100):
    requests = []

    class Messages(BaseHTTPRequestHandler):
        def log_message(self, *_):
            pass

        def do_GET(self):
            """The list of models, which --check uses to see whether a key is accepted."""
            self.send_response(401 if "refused" in self.headers.get("x-api-key", "") else 200)
            self.end_headers()

        def do_POST(self):
            data = self.rfile.read(int(self.headers["Content-Length"]))
            if self.headers.get("Content-Encoding") == "gzip":
                data = gzip.decompress(data)
            path = unquote(self.path.split("?")[0])
            bedrock = re.fullmatch(r"/model/(.+)/invoke(-with-response-stream)?", path)
            if not bedrock and not path.endswith("/messages"):
                self.send_error(404)
                return
            body = json.loads(data)
            body["x_api_key"] = self.headers.get("x-api-key")  # the tests only hold fake keys
            body["authorization"] = self.headers.get("authorization")
            if bedrock:
                body.update(bedrock=True, model=bedrock[1], stream=bool(bedrock[2]))
            if bedrock and body.get("max_tokens") == 1:  # Claude Code checks at startup which models it may use
                block = dict(type="text", text=".")
            else:
                requests.append(body)
                if not replies:
                    self.send_error(400)
                    return
                block = replies.pop(0)
            tool = block["type"] == "tool_use"
            msg = dict(id="msg_" + uuid.uuid4().hex, type="message", role="assistant",
                       model=body["model"], content=[], stop_reason=None, stop_sequence=None,
                       usage=dict(input_tokens=tokens, output_tokens=1))
            stop = dict(stop_reason="tool_use" if tool else "end_turn", stop_sequence=None)
            self.send_response(200)
            if not body.get("stream"):
                self.send_header("Content-Type", "application/json")
                self.end_headers()
                self.wfile.write(json.dumps({**msg, **stop, "content": [block]}).encode())
                return
            self.send_header("Content-Type",
                             "application/vnd.amazon.eventstream" if bedrock else "text/event-stream")
            self.end_headers()

            def event(kind, **args):
                if bedrock:
                    self.wfile.write(aws_frame(dict(type=kind, **args)))
                    return
                s = json.dumps(dict(type=kind, **args))
                self.wfile.write(f"event: {kind}\ndata: {s}\n\n".encode())

            event("message_start", message=msg)
            if tool:
                start = dict(block, input={})
                delta = dict(type="input_json_delta", partial_json=json.dumps(block["input"]))
            else:
                start = dict(type="text", text="")
                delta = dict(type="text_delta", text=block["text"])
            event("content_block_start", index=0, content_block=start)
            event("content_block_delta", index=0, delta=delta)
            event("content_block_stop", index=0)
            event("message_delta", delta=stop, usage=dict(output_tokens=30))
            event("message_stop")

    with tempfile.TemporaryDirectory() as temp, ThreadingHTTPServer(("127.0.0.1", 0), Messages) as server:
        base = Path(temp).resolve()
        work = base / "work"
        work.mkdir()
        env = dict(HOME=str(base), PATH=str(Path(shutil.which("claude")).parent) + ":/usr/bin:/bin",
                   ANTHROPIC_API_KEY="local-test-only", CLAUDE_CONFIG_DIR=str(base / ".claude"),
                   ANTHROPIC_BASE_URL=f"http://127.0.0.1:{server.server_port}",
                   CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC="1",
                   CODEX_THREAD_ID=str(uuid.uuid4()), LANG="en_US.UTF-8")
        thread = threading.Thread(target=server.serve_forever, daemon=True)
        thread.start()
        try:
            yield work, env, requests
        finally:
            server.shutdown()
            thread.join()
