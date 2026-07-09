"""真实密钥恢复：下载密文后按推测密钥长度分块，用英文字母频率分析（chi-squared 风格打分）
逐字节恢复密钥。仅访问本地靶机 127.0.0.1:8082。"""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "targets"))
import common  # noqa: E402,F401
from xor_analyze import fetch_ciphertext, top_keysize_candidates

ENGLISH_FREQ = {
    "a": 8.2, "b": 1.5, "c": 2.8, "d": 4.3, "e": 12.7, "f": 2.2, "g": 2.0, "h": 6.1,
    "i": 7.0, "j": 0.15, "k": 0.77, "l": 4.0, "m": 2.4, "n": 6.7, "o": 7.5, "p": 1.9,
    "q": 0.095, "r": 6.0, "s": 6.3, "t": 9.1, "u": 2.8, "v": 0.98, "w": 2.4, "x": 0.15,
    "y": 2.0, "z": 0.074,
}


ALLOWED_CONTROL_BYTES = {0x09, 0x0A, 0x0D}  # tab, LF, CR


def score_english(data: bytes) -> float:
    if any((b < 32 and b not in ALLOWED_CONTROL_BYTES) or b > 126 for b in data):
        return float("-inf")
    freq: dict[str, int] = {}
    total = 0
    for b in data:
        c = chr(b).lower()
        if c.isalpha():
            freq[c] = freq.get(c, 0) + 1
        if c.isalpha() or c == " ":
            total += 1
    if total == 0:
        return float("-inf")
    score = 0.0
    for c, expected_pct in ENGLISH_FREQ.items():
        observed_pct = freq.get(c, 0) / total * 100
        score -= abs(observed_pct - expected_pct)
    score += data.count(0x20) * 0.3
    return score


def crack_single_byte(block: bytes) -> int:
    best_key, best_score = 0, float("-inf")
    for k in range(256):
        decoded = bytes(c ^ k for c in block)
        s = score_english(decoded)
        if s > best_score:
            best_score, best_key = s, k
    return best_key


def recover_key_for_keysize(data: bytes, keysize: int) -> bytes:
    blocks = [data[i::keysize] for i in range(keysize)]
    return bytes(crack_single_byte(block) for block in blocks)


def recover_key(data: bytes, candidates: list[int]) -> tuple[int, bytes]:
    """错误的 keysize（即使解密结果恰好全是可打印字符）本质上是把若干个不同的
    真实密钥字节交织在同一"列"里做单字节爆破，字母频率分布会明显偏离正常英文；
    只有真实 keysize（及其整数倍，二者解密结果完全相同）才能让全文的英文特征打分
    大幅领先。因此对每个候选实际解密全文并用 score_english 打分，只保留分数不低于
    最高分一半的候选，再从中选最小 keysize（更大的整数倍只是重复同一份密钥）。"""
    scored = []
    for keysize in candidates:
        key = recover_key_for_keysize(data, keysize)
        plaintext = bytes(c ^ key[i % len(key)] for i, c in enumerate(data))
        score = score_english(plaintext)
        if score > float("-inf"):
            scored.append((keysize, key, score))
    if not scored:
        raise ValueError("候选 keysize 均未通过全文解密校验")
    best_score = max(score for _, _, score in scored)
    threshold = best_score / 2 if best_score > 0 else best_score
    valid = [(keysize, key) for keysize, key, score in scored if score >= threshold]
    valid.sort(key=lambda item: item[0])
    return valid[0]


def main():
    data = fetch_ciphertext()
    candidates = top_keysize_candidates(data)
    print(f"[*] 待验证的候选密钥长度: {candidates}")

    keysize, key = recover_key(data, candidates)
    print(f"[+] 校验通过，确认密钥长度为 {keysize}，恢复出密钥: {key!r}")


if __name__ == "__main__":
    main()
