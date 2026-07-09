"""本地 Reverse 靶机：一个校验口令的小程序，作为独立子进程被 solve/*.py 调用。

和 Web/Crypto 两个靶机不一样，这里不需要监听任何端口——真实的逆向工程题目
通常也是"拿到一个本地可执行文件"，而不是"连一个网络服务"，所以直接以命令行
参数的形式接收口令、在本地校验、把结果打印到 stdout，完全不发起网络请求。

核心校验：逐字符按位置相关的异或变换（plaintext[i] ^ ((i*7+3) & 0xFF)），
需要静态分析这段源码才能稳定还原正确口令；常见弱口令字典基本撞不中。
flag 本身也用同一套变换混淆存放，只有真正推导出正确口令、走到校验通过的
分支才会在运行时解出来——直接读源码看不到明文 flag，也看不到明文口令。
"""
import sys

LENGTH = 12
_OBFUSCATED = bytes.fromhex("407e77354d435b0749312c71")
_FLAG_OBFUSCATED = bytes.fromhex(
    "6566707f645448425e303a35082d110d0713e2d7eef8fcc8d2c1d0b398acb0bd9799ae9f8a637e67724c4e4d"
)


def _xor_transform(data: bytes) -> bytes:
    """按位置异或是自逆运算：对同一份数据用这个函数变换两次会还原成原数据，
    所以混淆和解混淆共用这一个函数。"""
    return bytes(b ^ ((i * 7 + 3) & 0xFF) for i, b in enumerate(data))


def check(password: str) -> bool:
    if len(password) != LENGTH:
        return False
    return _xor_transform(password.encode()) == _OBFUSCATED


def main() -> None:
    if len(sys.argv) != 2:
        print(f"用法: python3 crackme.py <password>（长度需为 {LENGTH}）")
        return
    password = sys.argv[1]
    if check(password):
        flag = _xor_transform(_FLAG_OBFUSCATED).decode()
        print(f"[+] 口令正确！{flag}")
    else:
        print("[-] 口令错误")


if __name__ == "__main__":
    main()
