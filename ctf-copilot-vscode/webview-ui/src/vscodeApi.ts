import { WebviewToHostMessage } from "./types";

const vscode = acquireVsCodeApi();

export function post(message: WebviewToHostMessage): void {
  vscode.postMessage(message);
}
