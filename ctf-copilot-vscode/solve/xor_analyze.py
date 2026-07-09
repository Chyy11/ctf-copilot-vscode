"""真实密钥长度推测：从本地靶机文件服务器下载密文，计算归一化 Hamming 距离。
仅访问 127.0.0.1:8082，不发起任何公网请求。靶机的启停由插件在选中场景时
统一负责，这里是纯粹的攻击逻辑，不掺杂拉起靶机这类环境准备工作。"""
import http.client
import itertools
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "targets"))
import common  # noqa: E402

HOST = common.HOST
PORT = 8082


def fetch_ciphertext() -> bytes:
    conn = http.client.HTTPConnection(HOST, PORT, timeout=3)
    conn.request("GET", "/ciphertext.bin")
    resp = conn.getresponse()
    data = resp.read()
    conn.close()
    return data


def hamming_distance(a: bytes, b: bytes) -> int:
    return sum(bin(x ^ y).count("1") for x, y in zip(a, b))


def guess_keysize(data: bytes, max_keysize: int = 20) -> list[tuple[float, int]]:
    scores = []
    for keysize in range(2, max_keysize + 1):
        chunks = [data[i : i + keysize] for i in range(0, len(data) - keysize, keysize)]
        sample = chunks[:20]
        if len(sample) < 4:
            continue
        pairs = list(itertools.combinations(sample, 2))
        dist = sum(hamming_distance(a, b) for a, b in pairs) / len(pairs) / keysize
        scores.append((dist, keysize))
    scores.sort()
    return scores


def top_keysize_candidates(data: bytes, n: int = 8) -> list[int]:
    """Hamming 距离法只能给出候选列表：真实 keysize 的整数倍（比如 12 是 6 的 2 倍）
    往往得分同样很低，单凭这一步无法唯一确定，需要留给下一步频率分析实际解密验证。"""
    return [keysize for _dist, keysize in guess_keysize(data)[:n]]


def main():
    print(f"[*] 从本地靶机下载密文: http://{HOST}:{PORT}/ciphertext.bin")
    data = fetch_ciphertext()
    print(f"[+] 密文长度: {len(data)} 字节")

    scores = guess_keysize(data)
    print("[mock->real] 归一化 Hamming 距离最小的候选 keysize（多个候选，含真实 keysize 的整数倍）:")
    for dist, keysize in scores[:5]:
        print(f"    keysize={keysize:2d}  score={dist:.3f}")

    print("[+] 无法仅凭 Hamming 距离唯一确定 keysize，候选值将交给下一步频率分析 + 解密校验来择优确认。")


if __name__ == "__main__":
    main()
