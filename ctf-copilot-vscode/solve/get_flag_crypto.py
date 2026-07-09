"""真实解密：用恢复出的密钥解密从本地靶机下载的密文，提取 flag。
仅访问本地靶机 127.0.0.1:8082。"""
import re
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "targets"))
import common  # noqa: E402,F401
from xor_analyze import fetch_ciphertext, top_keysize_candidates
from xor_recover_key import recover_key


def main():
    data = fetch_ciphertext()
    keysize, key = recover_key(data, top_keysize_candidates(data))

    print(f"[*] 确认密钥长度为 {keysize}，使用恢复的密钥 {key!r} 解密全文 ...")
    plaintext = bytes(c ^ key[i % len(key)] for i, c in enumerate(data))
    text = plaintext.decode(errors="replace")
    print(f"[mock->real] 解密文本预览: ...{text[-80:]}")

    match = re.search(r"flag\{[^}]+\}", text)
    if match:
        print(f"[+] 提取到 flag: {match.group(0)}")
    else:
        print("[-] 未在解密结果中找到 flag")


if __name__ == "__main__":
    main()
