#!/usr/bin/env python3
"""
Baby Shop - Steadfast Proxy Server (safe way to use API keys)
Run:  STEADFAST_API_KEY=xxx STEADFAST_SECRET_KEY=yyy python3 server.py
Then open: http://localhost:8000

Why proxy?
- Browser directly calling portal.packzy.com gets CORS-blocked + exposes Secret-Key.
- This proxy keeps keys on YOUR computer/server, frontend calls /api/steadfast/*.
"""
import json, os, urllib.request, urllib.error
from http.server import SimpleHTTPRequestHandler, HTTPServer

BASE = "https://portal.packzy.com/api/v1"
API_KEY = os.environ.get("STEADFAST_API_KEY", "")
SECRET_KEY = os.environ.get("STEADFAST_SECRET_KEY", "")
PORT = int(os.environ.get("PORT", "8000"))

class Handler(SimpleHTTPRequestHandler):
    def _cors(self):
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Headers", "Content-Type, Api-Key, Secret-Key")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")

    def do_OPTIONS(self):
        self.send_response(200); self._cors(); self.end_headers()

    def do_GET(self):
        if self.path.startswith("/api/steadfast/"):
            return self._proxy()
        return super().do_GET()

    def do_POST(self):
        if self.path.startswith("/api/steadfast/"):
            return self._proxy()
        return super().do_GET()

    def _proxy(self):
        sub = self.path.replace("/api/steadfast", "")
        url = BASE + sub
        length = int(self.headers.get("Content-Length", 0) or 0)
        body = self.rfile.read(length) if length else None
        # Keys: env first, else allow frontend-passed (dev convenience)
        key = API_KEY or self.headers.get("Api-Key", "")
        sec = SECRET_KEY or self.headers.get("Secret-Key", "")
        if not key:
            self.send_response(400); self._cors()
            self.send_header("Content-Type", "application/json"); self.end_headers()
            self.wfile.write(json.dumps({"error": "STEADFAST_API_KEY missing. Run with env vars."}).encode())
            return
        req = urllib.request.Request(url, data=body, method=self.command,
            headers={"Content-Type": "application/json", "Api-Key": key, "Secret-Key": sec})
        try:
            with urllib.request.urlopen(req, timeout=20) as r:
                data = r.read()
            self.send_response(200); self._cors()
            self.send_header("Content-Type", "application/json"); self.end_headers()
            self.wfile.write(data)
            print(f"OK {self.command} {sub}")
        except urllib.error.HTTPError as e:
            msg = e.read()[:2000]
            self.send_response(e.code); self._cors()
            self.send_header("Content-Type", "application/json"); self.end_headers()
            self.wfile.write(msg)
            print(f"ERR {e.code} {sub} {msg[:120]}")
        except Exception as e:
            self.send_response(500); self._cors()
            self.send_header("Content-Type", "application/json"); self.end_headers()
            self.wfile.write(json.dumps({"error": str(e)[:300]}).encode())

if __name__ == "__main__":
    print(f"Serving {os.getcwd()} on http://localhost:{PORT}")
    print(f"Steadfast base: {BASE} | key set: {bool(API_KEY)}")
    HTTPServer(("0.0.0.0", PORT), Handler).serve_forever()
