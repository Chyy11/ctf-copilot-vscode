import * as vscode from "vscode";
import { CtfViewProvider } from "./controller";

export function activate(context: vscode.ExtensionContext): void {
  const provider = new CtfViewProvider(context);

  context.subscriptions.push(
    vscode.window.registerWebviewViewProvider("ctfCopilot.treeView", provider),
    vscode.commands.registerCommand("ctfCopilot.reset", () => provider.reset()),
    vscode.commands.registerCommand("ctfCopilot.exportWriteup", () => provider.exportWriteup()),
    vscode.commands.registerCommand("ctfCopilot.switchScenarioWeb", () => provider.switchScenario("web")),
    vscode.commands.registerCommand("ctfCopilot.switchScenarioCrypto", () => provider.switchScenario("crypto")),
    vscode.commands.registerCommand("ctfCopilot.switchScenarioReverse", () => provider.switchScenario("reverse"))
  );
}

export function deactivate(): void {}
