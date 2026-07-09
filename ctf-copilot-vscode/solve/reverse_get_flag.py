"""用静态分析路线还原出的口令运行 crackme.py，从真实输出里提取 flag。"""
import re
import subprocess
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from reverse_static_analysis import recover_password  # noqa: E402

CRACKME = Path(__file__).resolve().parent.parent / "targets" / "reverse" / "crackme.py"


def main() -> None:
    password = recover_password()
    proc = subprocess.run([sys.executable, str(CRACKME), password], capture_output=True, text=True)
    output = proc.stdout.strip()
    print(output)
    match = re.search(r"flag\{[^}]+\}", output)
    if match:
        print(f"[+] 提取到 flag: {match.group(0)}")
    else:
        print("[-] 未在输出中找到 flag")


if __name__ == "__main__":
    main()
