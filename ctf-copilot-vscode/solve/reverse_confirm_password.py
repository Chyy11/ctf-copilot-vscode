"""用静态分析还原出的口令，实际运行 crackme.py 确认校验通过。

口令的推导逻辑见 solve/reverse_static_analysis.py（这里直接复用其
recover_password），这一步只做"拿推导结果去实际验证"，不重复推导过程，
避免和静态分析节点的终端输出混在一起看不出区别。
"""
import subprocess
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from reverse_static_analysis import recover_password  # noqa: E402

CRACKME = Path(__file__).resolve().parent.parent / "targets" / "reverse" / "crackme.py"


def main() -> None:
    password = recover_password()
    print(f"[*] 用还原出的口令运行 crackme.py: {password!r}")
    proc = subprocess.run([sys.executable, str(CRACKME), password], capture_output=True, text=True)
    print(proc.stdout.strip())


if __name__ == "__main__":
    main()
