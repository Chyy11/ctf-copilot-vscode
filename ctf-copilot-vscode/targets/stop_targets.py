"""停掉本机已经在后台运行的 Web/Crypto 本地靶机进程。

`common.ensure_server()` 用 `start_new_session=True` 拉起靶机，是为了不让某一次
solve 脚本被中断/终端关闭时连带杀掉其他脚本还在依赖的共享靶机——代价是这些靶机
进程会一直在后台运行，不会随 VSCode 或某次脚本调用退出而自动结束，需要手动停掉。

用法: python3 targets/stop_targets.py
"""
import os
import signal
import subprocess

TARGET_SCRIPTS = ["targets/web/app.py", "targets/crypto/serve.py"]


def find_pids(script_name: str) -> list[int]:
    proc = subprocess.run(["ps", "-eo", "pid,args"], capture_output=True, text=True)
    pids = []
    for line in proc.stdout.splitlines():
        if script_name in line and "grep" not in line:
            pid = int(line.strip().split()[0])
            pids.append(pid)
    return pids


def main() -> None:
    stopped = 0
    for script in TARGET_SCRIPTS:
        for pid in find_pids(script):
            try:
                os.kill(pid, signal.SIGTERM)
                print(f"[+] 已停止 {script} (pid={pid})")
                stopped += 1
            except ProcessLookupError:
                pass
    if stopped == 0:
        print("[*] 没有发现正在运行的本地靶机进程")


if __name__ == "__main__":
    main()
