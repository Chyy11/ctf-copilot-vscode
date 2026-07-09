"""路线 B：跳过静态分析，直接拿常见弱口令/序列号字典硬撞 crackme 的校验。

真实调用本地程序做校验（不是模拟），大概率会全部失败——正确口令是按固定公式
算出来的非常规字符串，不会出现在任何常见弱口令字典里。
"""
import subprocess
import sys
from pathlib import Path

CRACKME = Path(__file__).resolve().parent.parent / "targets" / "reverse" / "crackme.py"

COMMON_GUESSES = [
    "password123!", "letmein12345", "admin1234567", "123456789012",
    "qwertyuiopas", "CTF-FLAG-HER", "SerialNumber1", "crackme123!!",
]


def try_password(password: str) -> str:
    proc = subprocess.run([sys.executable, str(CRACKME), password], capture_output=True, text=True)
    return proc.stdout.strip()


def main() -> None:
    print(f"[*] 尝试 {len(COMMON_GUESSES)} 个常见弱口令/序列号猜测 ...")
    for guess in COMMON_GUESSES:
        result = try_password(guess)
        hit = "口令正确" in result
        print(f"    {guess!r:16} -> {'命中' if hit else '未命中'}")
        if hit:
            print(f"[+] 猜中了: {guess}")
            return
    print("[-] 字典耗尽，全部未命中（正确口令是按固定公式计算出来的，不在任何常见字典里）")
    print("[!] 建议：切换到静态分析路线 (step_1a_static_analysis)")


if __name__ == "__main__":
    main()
