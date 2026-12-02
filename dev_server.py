# -*- coding: utf-8 -*-
"""dev_server.py — 浏览器预览 / 集成测试桥（http://127.0.0.1:8600）

把与 pywebview.api 完全相同的方法暴露为 POST /api/<方法>，
使 web/index.html 可以在普通浏览器里以真实 SQLite 数据运行（api.js 的 http 模式）。
设置环境变量 VOCAB_DB 可指定数据库路径（测试用）。
"""
import json
import os
import sys
from http.server import BaseHTTPRequestHandler, HTTPServer, SimpleHTTPRequestHandler

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, BASE_DIR)

from backend.api import ApiBridge  # noqa: E402

WEB_DIR = os.path.join(BASE_DIR, "web")
API = ApiBridge(os.environ.get("VOCAB_DB"))


class Handler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=WEB_DIR, **kwargs)

    def _json(self, obj):
        body = json.dumps(obj, ensure_ascii=False).encode("utf-8")
        self.send_response(200)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_POST(self):
        if not self.path.startswith("/api/"):
            self._json({"error": "not found"})
            return
        name = self.path[len("/api/"):]
        try:
            length = int(self.headers.get("Content-Length") or 0)
            payload = json.loads(self.rfile.read(length) or b"{}")
            args = payload.get("args", [])
            method = getattr(API, name, None)
            if not callable(method):
                raise AttributeError("unknown method: " + name)
            self._json({"result": method(*args)})
        except Exception as e:
            self._json({"error": str(e)})

    def log_message(self, *args):
        pass


def main():
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 8600
    print("dev server: http://127.0.0.1:%d  (db: %s)" % (port, API.db_path))
    HTTPServer(("127.0.0.1", port), Handler).serve_forever()


if __name__ == "__main__":
    main()
