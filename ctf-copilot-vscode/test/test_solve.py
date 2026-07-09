"""solve/*.py 端到端回归测试：真的跑一遍每个脚本（真实打靶本地 127.0.0.1 靶机），
断言输出里出现预期的关键字符串。之前 Crypto 场景的 keysize 误判问题就是在这种
端到端跑法里才会暴露，靠读代码看不出来，所以补一个能自动跑的版本，而不是每次
改完都得手动跑八条命令去核对。

solve/*.py 现在是纯粹的攻击逻辑，不会自己拉起靶机——靶机的启停在插件里由
src/targetServers.ts 在选中场景时统一负责。这里直接绕开插件，所以由测试脚本
自己负责在跑 CASES 之前把两个靶机端口准备好，模拟"插件已经预热过"的前提。

用法: python3 test/test_solve.py   (在 ctf-copilot-vscode/ 目录下执行)
"""
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "targets"))
import common  # noqa: E402

CASES = [
    ("solve/web_recon.py", ["确认登录接口路径: /login", "表单字段"]),
    ("solve/test_login.py", ["登录逻辑异常触发，SQL 注入绕过成功"]),
    ("solve/bruteforce_login.py", ["字典耗尽，弱口令爆破未命中", "建议：切换到 SQL 注入路线"]),
    ("solve/extract_cookie.py", ["提取到 admin session cookie"]),
    ("solve/get_flag.py", ["flag{mock_ctf_flag_demo}"]),
    ("solve/crypto_recon.py", ["确认加密方式为重复密钥 XOR"]),
    ("solve/xor_analyze.py", ["无法仅凭 Hamming 距离唯一确定 keysize"]),
    ("solve/xor_guess_common_keysize.py", ["并没有 flag", "建议：切换到 Hamming 距离分析路线"]),
    ("solve/xor_recover_key.py", ["确认密钥长度为 6", "ctfkey"]),
    ("solve/get_flag_crypto.py", ["flag{xor_repeat_key_cracked}"]),
    ("solve/reverse_recon.py", ["程序会对输入口令做校验"]),
    ("solve/reverse_static_analysis.py", ["Ctf-Rev3rse!"]),
    ("solve/reverse_confirm_password.py", ["口令正确"]),
    ("solve/reverse_guess_common_passwords.py", ["字典耗尽，全部未命中", "建议：切换到静态分析路线"]),
    ("solve/reverse_get_flag.py", ["flag{reverse_static_analysis_beats_guessing}"]),
    ("solve/web_defense_tips.py", ["参数化查询", "防御建议已生成"]),
    ("solve/crypto_defense_tips.py", ["AES-GCM", "防御建议已生成"]),
    ("solve/reverse_defense_tips.py", ["bcrypt/scrypt/Argon2", "防御建议已生成"]),
]


def main() -> int:
    failed = 0
    for script, expected_substrings in CASES:
        proc = subprocess.run(
            [sys.executable, script], cwd=ROOT, capture_output=True, text=True, timeout=30
        )
        ok = proc.returncode == 0 and all(s in proc.stdout for s in expected_substrings)
        print(f"{'ok  ' if ok else 'FAIL'} - {script}")
        if not ok:
            failed += 1
            print(f"     exit={proc.returncode}")
            for s in expected_substrings:
                if s not in proc.stdout:
                    print(f"     缺少预期字符串: {s!r}")
            print("     ---- stdout ----")
            print("     " + proc.stdout.replace("\n", "\n     "))
            if proc.stderr:
                print("     ---- stderr ----")
                print("     " + proc.stderr.replace("\n", "\n     "))

    total = len(CASES)
    print(f"\n{total - failed}/{total} passed")
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())
