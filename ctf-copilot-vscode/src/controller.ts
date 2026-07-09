import * as vscode from "vscode";
import * as fs from "fs";
import * as path from "path";
import { StateMachine } from "./stateMachine";
import { loadAttackTree, extractScriptPath } from "./mockProvider";
import { TerminalRunner } from "./terminalRunner";
import { ensureScenarioServer } from "./targetServers";
import { HostToWebviewMessage, Scenario, WebviewToHostMessage } from "./types";

function getNonce(): string {
  const chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
  let text = "";
  for (let i = 0; i < 32; i++) {
    text += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return text;
}

export class CtfViewProvider implements vscode.WebviewViewProvider {
  private view: vscode.WebviewView | undefined;
  private sm: StateMachine;
  private runner: TerminalRunner;
  private scenario: Scenario = "web";

  constructor(private readonly context: vscode.ExtensionContext) {
    this.sm = new StateMachine(loadAttackTree(context.extensionUri, this.scenario));
    this.runner = new TerminalRunner(context.extensionUri);
    this.warmUpTargetServer(this.scenario);
  }

  resolveWebviewView(webviewView: vscode.WebviewView): void {
    this.view = webviewView;
    webviewView.webview.options = {
      enableScripts: true,
      localResourceRoots: [vscode.Uri.joinPath(this.context.extensionUri, "media")],
    };
    webviewView.webview.html = this.getHtml(webviewView.webview);
    webviewView.webview.onDidReceiveMessage((msg: WebviewToHostMessage) => this.handleMessage(msg));
  }

  private post(msg: HostToWebviewMessage): void {
    this.view?.webview.postMessage(msg);
  }

  private async handleMessage(msg: WebviewToHostMessage): Promise<void> {
    switch (msg.type) {
      case "REQUEST_INIT": {
        this.postInitTree();
        break;
      }
      case "NODE_CLICKED": {
        const node = this.sm.startNode(msg.payload.node_id);
        if (node) {
          const doc = await vscode.workspace.openTextDocument({
            content: node.payload_code,
            language: "python",
          });
          await vscode.window.showTextDocument(doc, vscode.ViewColumn.One);
        }
        this.post({ type: "STATE_UPDATED", payload: { nodes: this.sm.getNodes() } });
        break;
      }
      case "CONFIRM_TAKEOVER": {
        const activeEditor = vscode.window.visibleTextEditors[0];
        const editedCode = activeEditor ? activeEditor.document.getText() : msg.payload.edited_code;
        this.sm.confirmTakeover(msg.payload.node_id, editedCode);
        this.post({ type: "STATE_UPDATED", payload: { nodes: this.sm.getNodes() } });
        break;
      }
      case "RUN_TERMINAL": {
        const node = this.sm.getNode(msg.payload.node_id);
        if (node?.terminal_hint) {
          // 没有 source_file 的节点，编辑区里打开的就是 terminal_hint 实际要执行的那个
          // solve 脚本本身，所以人工改完代码之后，运行前要把编辑区的最新内容写回该脚本
          // 文件，"运行终端" 才会真的执行编辑后的版本，而不是磁盘上的旧版本。
          // 有 source_file 的节点（比如 Reverse 静态分析节点里的 crackme.py）编辑区展示
          // 的是只读分析目标，不是 terminal_hint 要跑的脚本，这种情况不做回写。
          if (!node.source_file) {
            const activeEditor = vscode.window.visibleTextEditors[0];
            const scriptPath = extractScriptPath(node.terminal_hint);
            if (activeEditor && scriptPath) {
              fs.writeFileSync(path.join(this.context.extensionUri.fsPath, scriptPath), activeEditor.document.getText(), "utf-8");
            }
          }
          const output = await this.runner.runAndCapture(node.terminal_hint);
          this.post({ type: "TERMINAL_OUTPUT", payload: { node_id: node.node_id, output } });
        }
        break;
      }
      case "FAIL_NODE": {
        this.sm.failNode(msg.payload.node_id);
        this.post({ type: "STATE_UPDATED", payload: { nodes: this.sm.getNodes() } });
        break;
      }
      case "RETRY_NODE": {
        this.sm.retryNode(msg.payload.node_id);
        this.post({ type: "STATE_UPDATED", payload: { nodes: this.sm.getNodes() } });
        break;
      }
      case "SWITCH_SCENARIO": {
        this.switchScenario(msg.payload.scenario);
        break;
      }
      case "EXPORT_WRITEUP": {
        await this.exportWriteup();
        break;
      }
      case "RESET": {
        this.reset();
        break;
      }
    }
  }

  reset(): void {
    this.sm.reset(loadAttackTree(this.context.extensionUri, this.scenario));
    this.postInitTree();
  }

  switchScenario(scenario: Scenario): void {
    this.scenario = scenario;
    this.reset();
    this.warmUpTargetServer(scenario);
  }

  /** 只是提前拉起靶机，不阻塞状态推进；失败了也没关系，见 targetServers.ts 里的说明 */
  private warmUpTargetServer(scenario: Scenario): void {
    ensureScenarioServer(this.context.extensionUri, scenario).catch((err) => {
      console.error(`[ctf-copilot] 预热 ${scenario} 场景靶机失败，将回退到运行脚本时按需拉起`, err);
    });
  }

  /** INIT_TREE 必须带上当前 scenario，否则从命令面板切场景时 Webview 的下拉框不会跟着同步 */
  private postInitTree(): void {
    this.post({ type: "INIT_TREE", payload: { ...this.sm.getTree(), scenario: this.scenario } });
  }

  async exportWriteup(): Promise<void> {
    const md = this.sm.exportWriteup();
    const doc = await vscode.workspace.openTextDocument({ content: md, language: "markdown" });
    await vscode.window.showTextDocument(doc, vscode.ViewColumn.Two);
  }

  private getHtml(webview: vscode.Webview): string {
    const webviewDir = vscode.Uri.joinPath(this.context.extensionUri, "media", "webview");
    const indexPath = vscode.Uri.joinPath(webviewDir, "index.html");
    let html = fs.readFileSync(indexPath.fsPath, "utf-8");
    const nonce = getNonce();

    html = html.replace(/(src|href)="(\.\/)?([^"]+)"/g, (match, attr, _dotSlash, relPath) => {
      if (/^https?:/.test(relPath)) return match;
      const assetUri = webview.asWebviewUri(vscode.Uri.joinPath(webviewDir, relPath));
      return `${attr}="${assetUri}"`;
    });

    html = html.replace(/<script /g, `<script nonce="${nonce}" `);

    const csp = [
      "default-src 'none'",
      `img-src ${webview.cspSource} https: data:`,
      `style-src ${webview.cspSource} 'unsafe-inline'`,
      `font-src ${webview.cspSource}`,
      `script-src 'nonce-${nonce}'`,
    ].join("; ");
    html = html.replace("<head>", `<head>\n<meta http-equiv="Content-Security-Policy" content="${csp}">`);

    return html;
  }
}
