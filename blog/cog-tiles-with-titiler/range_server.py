#!/usr/bin/env python3
"""Tiny static HTTP server that honors Range requests and logs every request.

Log line (JSON): method, path, Range header, status, bytes_sent (body bytes), seconds.
Serves files from the directory given as the second argument.
Usage: python range_server.py PORT DIR LOGFILE
"""
import json, os, re, sys, time, threading
from http.server import ThreadingHTTPServer, BaseHTTPRequestHandler

PORT, ROOT, LOG = int(sys.argv[1]), os.path.abspath(sys.argv[2]), sys.argv[3]
lock = threading.Lock()

class H(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"

    def log_message(self, *a):
        pass

    def _log(self, status, sent, t0, rng):
        rec = {"t": time.time(), "method": self.command, "path": self.path,
               "range": rng, "status": status, "bytes_sent": sent,
               "seconds": round(time.time() - t0, 4)}
        with lock:
            with open(LOG, "a") as f:
                f.write(json.dumps(rec) + "\n")

    def do_HEAD(self):
        self._serve(head=True)

    def do_GET(self):
        self._serve(head=False)

    def _serve(self, head):
        t0 = time.time()
        rng = self.headers.get("Range")
        path = os.path.join(ROOT, self.path.lstrip("/").split("?")[0])
        if not os.path.isfile(path) or not os.path.abspath(path).startswith(ROOT):
            self.send_response(404); self.send_header("Content-Length", "0"); self.end_headers()
            self._log(404, 0, t0, rng); return
        size = os.path.getsize(path)
        start, end, status = 0, size - 1, 200
        if rng:
            m = re.match(r"bytes=(\d*)-(\d*)$", rng.strip())
            if m:
                a, b = m.groups()
                if a == "":
                    start = max(0, size - int(b)); end = size - 1
                else:
                    start = int(a); end = int(b) if b else size - 1
                end = min(end, size - 1)
                if start > end or start >= size:
                    self.send_response(416)
                    self.send_header("Content-Range", f"bytes */{size}")
                    self.send_header("Content-Length", "0"); self.end_headers()
                    self._log(416, 0, t0, rng); return
                status = 206
        length = end - start + 1
        self.send_response(status)
        self.send_header("Content-Type", "image/tiff")
        self.send_header("Accept-Ranges", "bytes")
        self.send_header("Content-Length", str(length))
        if status == 206:
            self.send_header("Content-Range", f"bytes {start}-{end}/{size}")
        self.end_headers()
        sent = 0
        if not head:
            with open(path, "rb") as f:
                f.seek(start)
                left = length
                while left > 0:
                    chunk = f.read(min(1 << 20, left))
                    if not chunk:
                        break
                    self.wfile.write(chunk)
                    left -= len(chunk); sent += len(chunk)
        self._log(status, sent, t0, rng)

ThreadingHTTPServer(("127.0.0.1", PORT), H).serve_forever()
