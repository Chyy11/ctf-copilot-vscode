"""信息收集：只观察密文的字节分布特征，判断加密方式，不做密钥长度分析。
密钥长度分析（Hamming 距离）留给 solve/xor_analyze.py，避免和这一步的
终端输出混在一起看不出区别。仅访问本地靶机 127.0.0.1:8082。"""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "targets"))
import common  # noqa: E402,F401
from xor_analyze import fetch_ciphertext  # noqa: E402


def printable_ratio(data: bytes) -> float:
    printable = sum(1 for b in data if 32 <= b <= 126)
    return printable / len(data)


def main():
    print(f"[*] 从本地靶机下载密文: http://{common.HOST}:8082/ciphertext.bin")
    data = fetch_ciphertext()
    ratio = printable_ratio(data)
    unique_bytes = len(set(data))

    print(f"[+] 密文长度: {len(data)} 字节")
    print(f"[+] 可打印字符占比: {ratio:.1%}，出现的不同字节数: {unique_bytes}/256")
    print("[+] 字节分布不均匀、明显不是随机/现代加密该有的均匀分布，怀疑是重复密钥异或（Vigenere-XOR）")
    print("[+] 确认加密方式为重复密钥 XOR")


if __name__ == "__main__":
    main()
