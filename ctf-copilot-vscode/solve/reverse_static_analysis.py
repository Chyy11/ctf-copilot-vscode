"""路线 A：静态分析 crackme.py 源码里的校验逻辑，直接算出正确口令。

从源码里能读到两个关键信息：混淆后的目标字节序列 _OBFUSCATED，以及变换公式
plaintext[i] ^ ((i*7+3) & 0xFF)。这个变换按位置独立、逐字节可逆，不需要
任何猜测或统计分析，直接按公式反推即可。
是否真的正确留给 solve/reverse_confirm_password.py 去实际跑一遍程序验证，
这里只做静态推导本身，避免和确认步骤的终端输出混在一起看不出区别。
"""

# 以下常量是从 crackme.py 源码里读出来的（模拟"静态分析"这一步）
OBFUSCATED = bytes.fromhex("407e77354d435b0749312c71")


def recover_password() -> str:
    return "".join(chr(b ^ ((i * 7 + 3) & 0xFF)) for i, b in enumerate(OBFUSCATED))


def main() -> None:
    password = recover_password()
    print("[*] 还原公式: plaintext[i] = obfuscated[i] ^ ((i*7+3) & 0xFF)")
    print(f"[+] 还原出口令: {password!r}")


if __name__ == "__main__":
    main()
