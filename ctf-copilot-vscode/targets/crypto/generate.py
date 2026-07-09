"""生成本地 Crypto 靶机的密文文件，仅用于演示重复密钥 XOR 破解，不含真实敏感信息。"""
import random
from pathlib import Path

KEY = b"ctfkey"

# 用固定种子的伪随机采样拼出一段足够长（几千字节）的英文单词序列：
# 样本越长，Hamming 距离法对 keysize 的判断越准；单词随机排列可避免重复子串
# 引入额外周期性，同时仍保留真实英文字母频率特征，便于后续频率分析破解。
_WORDS = (
    "the quick brown fox jumps over lazy dog while security researchers analyze "
    "network traffic for anomalies capture flag competitions teach practical "
    "skills in cryptography web exploitation reverse engineering forensics a "
    "repeating key xor cipher combines each byte of plaintext with from short "
    "that repeats across entire message frequency analysis exploits fact "
    "english text has distinctive distribution letters common attacker can "
    "split ciphertext into columns solve column as simple single modern "
    "applications should never implement custom instead rely well vetted "
    "libraries authenticated encryption modes demonstration exists purely "
    "educational purposes inside local sandbox environment external access "
    "whatsoever recover secret reveal hidden during study byte pattern order "
    "succeed reliably challenge beginner friendly ctf demo local target"
).split()

_rng = random.Random(1234)
_BODY = " ".join(_rng.choices(_WORDS, k=900))
PLAINTEXT = (_BODY + " ").encode() + b"flag{xor_repeat_key_cracked}"


def main():
    ciphertext = bytes(b ^ KEY[i % len(KEY)] for i, b in enumerate(PLAINTEXT))
    out = Path(__file__).resolve().parent / "ciphertext.bin"
    out.write_bytes(ciphertext)
    print(f"[+] 生成 {out} ({len(ciphertext)} 字节)")


if __name__ == "__main__":
    main()
