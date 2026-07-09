"""共享工具：仅用于管理本机 127.0.0.1 靶机进程。

安全边界：这里的所有服务器只绑定 127.0.0.1（回环地址），不监听 0.0.0.0，
不对局域网/公网暴露，纯粹用于本地练习，进程随 VSCode 插件运行环境启动。
"""
import socket
import subprocess
import sys
import time
from pathlib import Path

HOST = "127.0.0.1"


def is_port_open(port: int, host: str = HOST, timeout: float = 0.3) -> bool:
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
        s.settimeout(timeout)
        return s.connect_ex((host, port)) == 0


def ensure_server(port: int, script: Path, wait: float = 3.0) -> None:
    """若目标端口未监听，则以子进程方式在后台拉起对应靶机脚本。"""
    if is_port_open(port):
        return
    subprocess.Popen(
        [sys.executable, str(script)],
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
        start_new_session=True,
    )
    deadline = time.time() + wait
    while time.time() < deadline:
        if is_port_open(port):
            return
        time.sleep(0.1)
    raise RuntimeError(f"{wait}s 内检测不到 127.0.0.1:{port} 端口有服务在监听（本次尝试拉起的脚本: {script}）")
