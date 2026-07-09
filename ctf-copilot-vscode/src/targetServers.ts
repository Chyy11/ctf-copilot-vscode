import { exec } from "child_process";
import { promisify } from "util";
import * as vscode from "vscode";
import { Scenario } from "./types";

const execAsync = promisify(exec);

const SCENARIO_TARGETS: Partial<Record<Scenario, { port: number; script: string }>> = {
  web: { port: 8081, script: "targets/web/app.py" },
  crypto: { port: 8082, script: "targets/crypto/serve.py" },
};

/**
 * 选中某个场景时就把它对应的本地靶机（仅监听 127.0.0.1）提前拉起来，不用等到
 * 人工点开第一个节点执行"运行终端"才临时启动。复用 targets/common.py 里已经
 * 测过的 ensure_server，避免在 TS 这边重新实现一遍"检测端口 + 拉子进程"的逻辑。
 * Reverse 场景没有对应条目，直接跳过——它靠子进程调用 crackme.py，不监听端口。
 *
 * 这里只是提前"预热"，就算失败（比如启动超时）也不影响正确性：每个
 * solve/*.py 脚本自己在真正执行时仍然会调用一次 ensure_server 兜底。
 */
export async function ensureScenarioServer(extensionUri: vscode.Uri, scenario: Scenario): Promise<void> {
  const target = SCENARIO_TARGETS[scenario];
  if (!target) return;
  const code =
    "import sys; sys.path.insert(0, 'targets'); import common; common.ensure_server(int(sys.argv[1]), sys.argv[2])";
  await execAsync(`python3 -c "${code}" ${target.port} ${target.script}`, {
    cwd: extensionUri.fsPath,
    timeout: 5000,
  });
}
