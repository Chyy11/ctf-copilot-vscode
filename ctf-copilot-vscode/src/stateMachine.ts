import { AttackNode, AttackTree } from "./types";

export class StateMachine {
  private tree: AttackTree;

  constructor(tree: AttackTree) {
    this.tree = tree;
  }

  getTree(): AttackTree {
    return this.tree;
  }

  getNodes(): AttackNode[] {
    return this.tree.nodes;
  }

  getNode(nodeId: string): AttackNode | undefined {
    return this.tree.nodes.find((n) => n.node_id === nodeId);
  }

  reset(tree: AttackTree): void {
    this.tree = tree;
  }

  private prereqSatisfied(node: AttackNode): boolean {
    const statuses = node.prerequisites.map((id) => this.getNode(id)?.status === "MET");
    return node.prerequisite_mode === "ANY" ? statuses.some(Boolean) : statuses.every(Boolean);
  }

  /** READY --(用户点击节点)--> IN_PROGRESS，编辑区打开 payload */
  startNode(nodeId: string): AttackNode | undefined {
    const node = this.getNode(nodeId);
    if (!node) return undefined;
    if (node.status === "READY") {
      node.status = "IN_PROGRESS";
    }
    return node;
  }

  /** IN_PROGRESS --(确认接管并继续)--> MET，推进后继节点 */
  confirmTakeover(nodeId: string, editedCode: string): AttackNode | undefined {
    const node = this.getNode(nodeId);
    if (!node) return undefined;
    node.payload_code = editedCode;
    node.status = "MET";

    for (const nextId of node.next_nodes) {
      const next = this.getNode(nextId);
      if (next && next.status === "PENDING" && this.prereqSatisfied(next)) {
        next.status = "READY";
      }
    }
    return node;
  }

  /** IN_PROGRESS --(模拟失败)--> FAILED */
  failNode(nodeId: string): AttackNode | undefined {
    const node = this.getNode(nodeId);
    if (!node) return undefined;
    if (node.status === "IN_PROGRESS") {
      node.status = "FAILED";
    }
    return node;
  }

  /** FAILED --(重试)--> IN_PROGRESS */
  retryNode(nodeId: string): AttackNode | undefined {
    const node = this.getNode(nodeId);
    if (!node) return undefined;
    if (node.status === "FAILED") {
      node.status = "IN_PROGRESS";
    }
    return node;
  }

  /** 遍历 MET 节点，导出 Markdown 解题报告 */
  exportWriteup(): string {
    const { challenge } = this.tree;
    const metNodes = this.tree.nodes.filter((n) => n.status === "MET");
    const lines: string[] = [
      `# ${challenge.title} - Writeup`,
      "",
      `- category: ${challenge.category}`,
      `- flag_format: ${challenge.flag_format}`,
      `- difficulty: ${challenge.difficulty}（预计 ${challenge.estimated_minutes} 分钟）`,
      `- skills: ${challenge.skills.join(", ")}`,
      "",
      `> ${challenge.goal}`,
      "",
      `进度: ${metNodes.length}/${this.tree.nodes.length} 个节点已完成`,
      "",
    ];
    for (const node of metNodes) {
      lines.push(`## ${node.title}`);
      lines.push("");
      lines.push(`**类型**: ${node.node_type}`);
      lines.push("");
      lines.push("```");
      lines.push(node.payload_code);
      lines.push("```");
      lines.push("");
      lines.push(`**预期结果**: ${node.expected_result}`);
      if (node.why) {
        lines.push("");
        lines.push(`**为什么这么做**: ${node.why}`);
      }
      lines.push("");
    }
    return lines.join("\n");
  }
}
