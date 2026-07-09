"""信息收集：只确认登录接口路径与表单字段，不提交任何登录尝试。
仅访问本地靶机 127.0.0.1:8081，靶机的启停由插件在选中场景时统一负责，
这里是纯粹的攻击逻辑，不掺杂拉起靶机这类环境准备工作。"""
import http.client
import re
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "targets"))
import common  # noqa: E402

HOST = common.HOST
PORT = 8081


def main():
    conn = http.client.HTTPConnection(HOST, PORT, timeout=3)
    print(f"[*] GET http://{HOST}:{PORT}/login  （只观察，不提交任何登录尝试）")
    conn.request("GET", "/login")
    resp = conn.getresponse()
    html = resp.read().decode()
    conn.close()

    print(f"[mock->real] HTTP {resp.status}")
    fields = re.findall(r'<input name="(\w+)"', html)
    print("[+] 确认登录接口路径: /login")
    print(f"[+] 观察到表单字段: {fields}")


if __name__ == "__main__":
    main()
