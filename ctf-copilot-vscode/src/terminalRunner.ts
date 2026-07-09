import * as vscode from "vscode";
import { exec } from "child_process";
import { promisify } from "util";
import * as fs from "fs";
import * as os from "os";
import * as path from "path";

const execAsync = promisify(exec);

/**
 * 仅执行本插件自带的 mock 命令（terminal_hint 来自受信任的本地 JSON，
 * 不含用户输入），不连接公网、不访问真实靶场。
 */
export class TerminalRunner {
  private terminal: vscode.Terminal | undefined;
  private readonly cwd: string;

  constructor(private readonly extensionUri: vscode.Uri) {
    this.cwd = extensionUri.fsPath;
  }

  /**
   * 真实执行一次本地 mock 命令并捕获输出，然后把同一份输出原样回显到可见终端。
   * 只跑一次，而不是"可见终端里跑一遍 + 后台再跑一遍去捕获输出"——命令背后打的是
   * 真实本地靶机，像 extract_cookie.py 这类脚本每次请求服务端都会生成新的随机
   * session token，跑两遍会在可见终端和 Webview 面板里显示出两个不同的值，
   * 看起来像是同一次操作却对不上，容易让人误以为出了 bug。
   */
  async runAndCapture(hint: string): Promise<string> {
    const output = await this.simulate(hint);
    this.echoInVisibleTerminal(hint, output);
    return output;
  }

  private echoInVisibleTerminal(hint: string, output: string): void {
    if (!this.terminal || this.terminal.exitStatus !== undefined) {
      this.terminal = vscode.window.createTerminal({ name: "CTF Copilot", cwd: this.cwd });
    }
    this.terminal.show(true);
    const tmpFile = path.join(os.tmpdir(), `ctf-copilot-output-${process.pid}-${Date.now()}.txt`);
    fs.writeFileSync(tmpFile, output);
    const escapedHint = hint.replace(/'/g, "'\\''");
    this.terminal.sendText(`echo '$ ${escapedHint}'; cat '${tmpFile}'; rm -f '${tmpFile}'`);
  }

  /** 真实执行本地 mock 命令并捕获输出 */
  private async simulate(hint: string): Promise<string> {
    try {
      const { stdout, stderr } = await execAsync(hint, { cwd: this.cwd, timeout: 5000 });
      return stdout || stderr || "(无输出)";
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      return `[mock 执行失败] ${message}`;
    }
  }
}
