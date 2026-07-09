"""备选路线 B：跳过 Hamming 距离分析，直接假设几个 CTF 里常见的 keysize
（如 4、8、16）硬解密文并检验是否得到可读英文。这条路线不做真正的统计分析，
命中概率低，用于演示"攻击树"里另一条大概率走不通的分支——
需要人工判断后改走 Hamming 距离分析 + 频率分析这条路线。
仅访问本地靶机 127.0.0.1:8082。
"""
import re
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "targets"))
import common  # noqa: E402,F401
from xor_analyze import fetch_ciphertext
from xor_recover_key import recover_key

COMMON_CTF_KEYSIZES = [4, 8, 16, 32]


def main():
    data = fetch_ciphertext()
    print(f"[*] 跳过统计分析，直接尝试常见 keysize: {COMMON_CTF_KEYSIZES}")

    try:
        keysize, key = recover_key(data, COMMON_CTF_KEYSIZES)
    except ValueError:
        print("[-] 全部候选 keysize 解密校验均失败，这条路线走不通（真实 keysize 是 6，不在猜测列表里）")
        print("[!] 建议：切换到 Hamming 距离分析路线 (step_1a_keysize_hamming)")
        return

    plaintext = bytes(c ^ key[i % len(key)] for i, c in enumerate(data))
    text = plaintext.decode(errors="replace")
    match = re.search(r"flag\{[^}]+\}", text)
    if match:
        print(f"[+] 猜中了！keysize={keysize} key={key!r}，提取到 flag: {match.group(0)}")
    else:
        print(f"[-] keysize={keysize} 猜测的候选池里恰好像英文（全可打印、字母频率也凑巧不算离谱），"
              "但实际是把多个真实密钥字节交织解密出的伪英文，文中并没有 flag。")
        print("[!] 这条路线给出的是虚假的'成功'，不做 Hamming 距离统计分析容易被误导。")
        print("[!] 建议：切换到 Hamming 距离分析路线 (step_1a_keysize_hamming)")


if __name__ == "__main__":
    main()
