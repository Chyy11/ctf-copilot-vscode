export type NodeStatus = "PENDING" | "READY" | "IN_PROGRESS" | "MET" | "FAILED";

export interface AttackNode {
  node_id: string;
  title: string;
  status: NodeStatus;
  node_type: string;
  payload_code: string;
  expected_result: string;
  terminal_hint: string;
  prerequisites: string[];
  /** ALL(默认): 所有 prerequisites 都 MET 才 READY；ANY: 任一条替代路径 MET 即可 READY */
  prerequisite_mode?: "ALL" | "ANY";
  next_nodes: string[];
  /** 该节点要人工静态分析的目标源码文件相对路径（比如 crackme.py），优先于 terminal_hint 脚本展示在编辑区 */
  source_file?: string;
  /** 该节点走不通/结果存疑时给人工的提示，比如建议切换到哪条兄弟路线 */
  hint?: string;
  /** 该步骤在教学上想说明的道理，展示在节点详情面板，帮助人工理解"为什么这么做" */
  why?: string;
}

export interface Challenge {
  id: string;
  title: string;
  category: string;
  flag_format: string;
  /** 该场景想演示/教会使用者什么，展示在场景横幅里 */
  goal: string;
  difficulty: "入门" | "进阶" | "挑战";
  estimated_minutes: number;
  skills: string[];
}

export interface AttackTree {
  challenge: Challenge;
  nodes: AttackNode[];
}

export type Scenario = "web" | "crypto" | "reverse";

export type WebviewToHostMessage =
  | { type: "REQUEST_INIT" }
  | { type: "NODE_CLICKED"; payload: { node_id: string } }
  | { type: "CONFIRM_TAKEOVER"; payload: { node_id: string; edited_code: string } }
  | { type: "RUN_TERMINAL"; payload: { node_id: string } }
  | { type: "FAIL_NODE"; payload: { node_id: string } }
  | { type: "RETRY_NODE"; payload: { node_id: string } }
  | { type: "SWITCH_SCENARIO"; payload: { scenario: Scenario } }
  | { type: "EXPORT_WRITEUP" }
  | { type: "RESET" };

export type HostToWebviewMessage =
  | { type: "INIT_TREE"; payload: AttackTree & { scenario: Scenario } }
  | { type: "STATE_UPDATED"; payload: { nodes: AttackNode[] } }
  | { type: "TERMINAL_OUTPUT"; payload: { node_id: string; output: string } };
