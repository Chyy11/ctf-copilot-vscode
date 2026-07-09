import * as fs from "fs";
import * as path from "path";
import * as vscode from "vscode";
import { AttackTree, Scenario } from "./types";

const SCENARIO_FILES: Record<Scenario, string> = {
  web: "attack_tree.json",
  crypto: "attack_tree_crypto.json",
  reverse: "attack_tree_reverse.json",
};

/** terminal_hint 形如 "python3 solve/web_recon.py"，取出脚本相对路径 */
export function extractScriptPath(terminalHint: string): string | undefined {
  const match = terminalHint.match(/solve\/[\w.]+\.py/);
  return match?.[0];
}

export function loadAttackTree(extensionUri: vscode.Uri, scenario: Scenario): AttackTree {
  const filePath = path.join(extensionUri.fsPath, "mock", SCENARIO_FILES[scenario]);
  const raw = fs.readFileSync(filePath, "utf-8");
  const tree = JSON.parse(raw) as AttackTree;

  // payload_code 不再是 JSON 里预写的摘要文本，而是直接读取真实文件内容，保证编辑区
  // 打开的内容和实际情况完全一致：
  // - 有 source_file 的节点（比如逆向题要分析的 crackme.py 本身）优先展示那份源码，
  //   这样人工才有真正读代码做静态分析的机会，而不是直接看到写好答案的 solve 脚本
  // - 否则展示 terminal_hint 真正会执行的那个 solve 脚本
  for (const node of tree.nodes) {
    const targetPath = node.source_file ?? extractScriptPath(node.terminal_hint);
    if (targetPath) {
      node.payload_code = fs.readFileSync(path.join(extensionUri.fsPath, targetPath), "utf-8");
    }
  }
  return tree;
}
