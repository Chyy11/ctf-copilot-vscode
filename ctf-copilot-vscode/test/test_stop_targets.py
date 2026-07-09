"""验证 targets/stop_targets.py 真的能停掉后台运行的本地靶机进程。

流程：先跑一个 solve 脚本触发 ensure_server() 拉起 Web/Crypto 两个靶机，
确认端口确实监听中；再跑 stop_targets.py，断言两个端口都变回未监听。

用法: python3 test/test_stop_targets.py   (在 ctf-copilot-vscode/ 目录下执行)
"""
import socket
import subprocess
import sys
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
HOST = "127.0.0.1"
PORTS = (8081, 8082)


def is_port_open(port: int) -> bool:
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
        s.settimeout(0.3)
        return s.connect_ex((HOST, port)) == 0


def main() -> int:
    subprocess.run([sys.executable, "solve/test_login.py"], cwd=ROOT, capture_output=True, timeout=30)
    subprocess.run([sys.executable, "solve/xor_analyze.py"], cwd=ROOT, capture_output=True, timeout=30)

    before = {port: is_port_open(port) for port in PORTS}
    if not all(before.values()):
        print(f"FAIL - 靶机没有如预期被 ensure_server 拉起: {before}")
        return 1
    print(f"ok   - 两个靶机端口在停止前均处于监听状态: {before}")

    proc = subprocess.run(
        [sys.executable, "targets/stop_targets.py"], cwd=ROOT, capture_output=True, text=True, timeout=10
    )
    print("     " + proc.stdout.strip().replace("\n", "\n     "))

    time.sleep(0.5)
    after = {port: is_port_open(port) for port in PORTS}
    if any(after.values()):
        print(f"FAIL - stop_targets.py 执行后仍有端口在监听: {after}")
        return 1
    print(f"ok   - stop_targets.py 执行后两个靶机端口均已停止监听: {after}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
