"""本地"漏洞靶机"：故意存在 SQL 注入的登录页面，仅供本插件的 solve/ 脚本练习。

安全边界：只绑定 127.0.0.1，不对局域网/公网开放；数据库为进程内 SQLite 内存库，
不落盘、不含任何真实用户数据；flag 为固定演示字符串。
"""
import secrets
import sqlite3
from http.server import BaseHTTPRequestHandler, HTTPServer
from urllib.parse import parse_qs

HOST = "127.0.0.1"
PORT = 8081
FLAG = "flag{mock_ctf_flag_demo}"

conn = sqlite3.connect(":memory:", check_same_thread=False)
conn.execute("CREATE TABLE users (username TEXT, password TEXT, role TEXT)")
conn.execute("INSERT INTO users VALUES (?, ?, ?)", ("admin", secrets.token_hex(16), "admin"))
conn.execute("INSERT INTO users VALUES (?, ?, ?)", ("guest", "guest123", "user"))
conn.commit()

SESSIONS: dict[str, str] = {}

LOGIN_FORM = b"""<html><body>
<h3>Login</h3>
<form method="POST" action="/login">
username: <input name="username"><br>
password: <input name="password" type="password"><br>
<button type="submit">login</button>
</form>
</body></html>"""


class Handler(BaseHTTPRequestHandler):
    def log_message(self, fmt, *args):  # 静默访问日志，避免刷屏
        pass

    def _session_role(self) -> str | None:
        cookie_header = self.headers.get("Cookie", "")
        for part in cookie_header.split(";"):
            if "=" in part:
                k, v = part.strip().split("=", 1)
                if k == "session":
                    return SESSIONS.get(v)
        return None

    def do_GET(self):
        if self.path == "/login":
            self.send_response(200)
            self.send_header("Content-Type", "text/html")
            self.end_headers()
            self.wfile.write(LOGIN_FORM)
        elif self.path == "/admin":
            if self._session_role() == "admin":
                self.send_response(200)
                self.send_header("Content-Type", "text/html")
                self.end_headers()
                self.wfile.write(b"<html><body><h3>Admin Panel</h3><a href='/admin/flag'>flag</a></body></html>")
            else:
                self.send_response(403)
                self.end_headers()
                self.wfile.write(b"forbidden")
        elif self.path == "/admin/flag":
            if self._session_role() == "admin":
                self.send_response(200)
                self.send_header("Content-Type", "text/plain")
                self.end_headers()
                self.wfile.write(FLAG.encode())
            else:
                self.send_response(403)
                self.end_headers()
                self.wfile.write(b"forbidden")
        else:
            self.send_response(404)
            self.end_headers()

    def do_POST(self):
        if self.path != "/login":
            self.send_response(404)
            self.end_headers()
            return
        length = int(self.headers.get("Content-Length", 0))
        body = self.rfile.read(length).decode()
        form = parse_qs(body)
        username = form.get("username", [""])[0]
        password = form.get("password", [""])[0]

        # 故意存在 SQL 注入漏洞：用字符串拼接构造查询，不使用参数化查询
        query = f"SELECT username, role FROM users WHERE username = '{username}' AND password = '{password}'"
        try:
            row = conn.execute(query).fetchone()
        except sqlite3.Error:
            row = None

        if row:
            token = secrets.token_hex(8)
            SESSIONS[token] = row[1]
            self.send_response(302)
            self.send_header("Location", "/admin")
            self.send_header("Set-Cookie", f"session={token}; Path=/")
            self.end_headers()
        else:
            self.send_response(401)
            self.end_headers()
            self.wfile.write(b"invalid credentials")


def main():
    server = HTTPServer((HOST, PORT), Handler)
    print(f"[*] vulnerable web target listening on http://{HOST}:{PORT}")
    server.serve_forever()


if __name__ == "__main__":
    main()
