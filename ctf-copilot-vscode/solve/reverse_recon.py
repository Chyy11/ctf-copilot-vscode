"""信息收集：先直接跑一遍本地 crackme.py，看看它要什么输入、给什么反馈。

纯本地子进程调用（不发起任何网络请求），确认它是一个"口令校验"程序，
真正的校验逻辑需要读源码才能搞清楚。
"""
import subprocess
import sys
from pathlib import Path

CRACKME = Path(__file__).resolve().parent.parent / "targets" / "reverse" / "crackme.py"


def run_crackme(args: list[str]) -> str:
    proc = subprocess.run([sys.executable, str(CRACKME), *args], capture_output=True, text=True)
    return proc.stdout.strip()


def main() -> None:
    print("[*] 不带参数运行 crackme.py ...")
    print(run_crackme([]))
    print("[*] 随便试一个错误口令 ...")
    print(run_crackme(["wrongpassword"]))
    print("[+] 程序会对输入口令做校验，接下来需要静态分析源码里的校验逻辑（或者先试试常见弱口令）。")


if __name__ == "__main__":
    main()
