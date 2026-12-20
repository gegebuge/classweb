# -*- coding: utf-8 -*-
"""
2026届7班 班级网站 本地服务
- 静态文件：和 python -m http.server 一样，从本脚本所在目录提供
- 保存接口：POST /api/save 接收 {"content": "..."}，写回 data.txt（先备份为 data.txt.bak）
仅监听 127.0.0.1，只允许本机访问。
"""
import json
import os
import shutil
import sys
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler

ROOT = os.path.dirname(os.path.abspath(__file__))
DATA_FILE = os.path.join(ROOT, 'data.txt')
BACKUP_FILE = os.path.join(ROOT, 'data.txt.bak')
PORT = int(os.environ.get('CLASS_SITE_PORT', '8765'))
REQUIRED_TAGS = ('@info', '@notice', '@schedule', '@members', '@rep', '@duty', '@students', '@contact')
MAX_BODY = 1024 * 1024


class Handler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=ROOT, **kwargs)

    def log_message(self, fmt, *args):
        # 静默日志，避免 pythonw 下无控制台出问题
        try:
            sys.stderr.write('%s - %s\n' % (self.address_string(), fmt % args))
        except Exception:
            pass

    def _json(self, code, payload):
        body = json.dumps(payload, ensure_ascii=False).encode('utf-8')
        self.send_response(code)
        self.send_header('Content-Type', 'application/json; charset=utf-8')
        self.send_header('Content-Length', str(len(body)))
        self.send_header('Cache-Control', 'no-store')
        self.end_headers()
        self.wfile.write(body)

    def end_headers(self):
        # 页面 HTML 不缓存，改了立刻生效
        path = self.path.split('?')[0]
        if path in ('/', '/index.html'):
            self.send_header('Cache-Control', 'no-store')
        super().end_headers()

    def do_POST(self):
        if self.path.split('?')[0] != '/api/save':
            self._json(404, {'ok': False, 'error': '接口不存在'})
            return
        if self.client_address[0] not in ('127.0.0.1', '::1'):
            self._json(403, {'ok': False, 'error': '只允许本机保存'})
            return
        try:
            length = int(self.headers.get('Content-Length') or 0)
        except ValueError:
            length = 0
        if length <= 0 or length > MAX_BODY:
            self._json(413, {'ok': False, 'error': '内容大小不合法'})
            return
        raw = self.rfile.read(length)
        try:
            payload = json.loads(raw.decode('utf-8'))
        except Exception:
            self._json(400, {'ok': False, 'error': '请求不是合法 JSON'})
            return
        content = payload.get('content') if isinstance(payload, dict) else None
        if not isinstance(content, str) or not content.strip():
            self._json(400, {'ok': False, 'error': '内容为空'})
            return
        missing = [t for t in REQUIRED_TAGS if t not in content]
        if missing:
            self._json(400, {'ok': False, 'error': '数据缺少区块标识：' + '、'.join(missing)})
            return
        try:
            if os.path.exists(DATA_FILE):
                shutil.copy2(DATA_FILE, BACKUP_FILE)
            tmp = DATA_FILE + '.tmp'
            with open(tmp, 'w', encoding='utf-8', newline='\n') as f:
                f.write(content if content.endswith('\n') else content + '\n')
            os.replace(tmp, DATA_FILE)
        except OSError as e:
            self._json(500, {'ok': False, 'error': '写入失败：%s' % e})
            return
        self._json(200, {'ok': True, 'bytes': len(content.encode('utf-8'))})


def main():
    server = ThreadingHTTPServer(('127.0.0.1', PORT), Handler)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()


if __name__ == '__main__':
    main()
