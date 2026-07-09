import { useEffect } from "react";
import AttackTree from "./AttackTree";
import { useStore } from "./store";
import { post } from "./vscodeApi";
import { HostToWebviewMessage, Scenario } from "./types";

const STATUS_LABEL: Record<string, string> = {
  PENDING: "未开始",
  READY: "可开始",
  IN_PROGRESS: "待人工审核",
  MET: "已完成",
  FAILED: "失败",
};

const DIFFICULTY_COLOR: Record<string, string> = {
  入门: "#22c55e",
  进阶: "#f59e0b",
  挑战: "#ef4444",
};

const SCENARIO_OPTIONS: { value: Scenario; label: string; difficulty: string }[] = [
  { value: "web", label: "Web 场景", difficulty: "入门" },
  { value: "crypto", label: "Crypto 场景", difficulty: "进阶" },
  { value: "reverse", label: "Reverse 场景", difficulty: "进阶" },
];

export default function App() {
  const challenge = useStore((s) => s.challenge);
  const nodes = useStore((s) => s.nodes);
  const selectedNodeId = useStore((s) => s.selectedNodeId);
  const terminalLines = useStore((s) => s.terminalLines);
  const scenario = useStore((s) => s.scenario);
  const setTree = useStore((s) => s.setTree);
  const updateNodes = useStore((s) => s.updateNodes);
  const appendTerminal = useStore((s) => s.appendTerminal);
  const setScenario = useStore((s) => s.setScenario);

  useEffect(() => {
    function onMessage(event: MessageEvent<HostToWebviewMessage>) {
      const msg = event.data;
      switch (msg.type) {
        case "INIT_TREE":
          setTree(msg.payload.challenge, msg.payload.nodes);
          setScenario(msg.payload.scenario);
          break;
        case "STATE_UPDATED":
          updateNodes(msg.payload.nodes);
          break;
        case "TERMINAL_OUTPUT":
          appendTerminal(`$ [${msg.payload.node_id}]\n${msg.payload.output}`);
          break;
      }
    }
    window.addEventListener("message", onMessage);
    post({ type: "REQUEST_INIT" });
    return () => window.removeEventListener("message", onMessage);
  }, [setTree, updateNodes, appendTerminal, setScenario]);

  const selectedNode = nodes.find((n) => n.node_id === selectedNodeId);
  const metCount = nodes.filter((n) => n.status === "MET").length;
  const progressPct = nodes.length === 0 ? 0 : Math.round((metCount / nodes.length) * 100);

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 10, fontFamily: "var(--vscode-font-family)" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <div>
          <strong>{challenge?.title ?? "加载中..."}</strong>
          <div style={{ fontSize: 11, opacity: 0.7 }}>{challenge?.category}</div>
        </div>
        <select
          value={scenario}
          onChange={(e) => {
            const next = e.target.value as Scenario;
            setScenario(next);
            post({ type: "SWITCH_SCENARIO", payload: { scenario: next } });
          }}
        >
          {SCENARIO_OPTIONS.map((opt) => (
            <option key={opt.value} value={opt.value}>
              {opt.label} · {opt.difficulty}
            </option>
          ))}
        </select>
      </div>

      {challenge && (
        <div style={{ border: "1px solid #333", borderRadius: 6, padding: 10 }}>
          <div style={{ display: "flex", gap: 8, alignItems: "center", marginBottom: 6, flexWrap: "wrap" }}>
            <span
              style={{
                fontSize: 10,
                fontWeight: 600,
                color: "#fff",
                background: DIFFICULTY_COLOR[challenge.difficulty] ?? "#888",
                borderRadius: 4,
                padding: "1px 6px",
              }}
            >
              {challenge.difficulty}
            </span>
            <span style={{ fontSize: 11, opacity: 0.7 }}>⏱ 预计 {challenge.estimated_minutes} 分钟</span>
          </div>
          <div style={{ fontSize: 12, lineHeight: 1.5 }}>
            <strong>本场景目标：</strong>
            {challenge.goal}
          </div>
          <div style={{ display: "flex", gap: 4, flexWrap: "wrap", marginTop: 6 }}>
            {challenge.skills.map((skill) => (
              <span
                key={skill}
                style={{
                  fontSize: 10,
                  border: "1px solid #444",
                  borderRadius: 10,
                  padding: "1px 8px",
                  opacity: 0.85,
                }}
              >
                {skill}
              </span>
            ))}
          </div>
        </div>
      )}

      <div>
        <div style={{ display: "flex", justifyContent: "space-between", fontSize: 11, opacity: 0.8 }}>
          <span>进度</span>
          <span>
            {metCount}/{nodes.length} 节点已完成
          </span>
        </div>
        <div style={{ height: 6, background: "#333", borderRadius: 3, marginTop: 3, overflow: "hidden" }}>
          <div
            style={{
              height: "100%",
              width: `${progressPct}%`,
              background: "#22c55e",
              transition: "width .3s ease",
            }}
          />
        </div>
      </div>

      <AttackTree />

      <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
        {(["PENDING", "READY", "IN_PROGRESS", "MET", "FAILED"] as const).map((s) => (
          <span key={s} style={{ fontSize: 10, opacity: 0.8 }}>
            ● {STATUS_LABEL[s]}
          </span>
        ))}
      </div>

      {selectedNode && (
        <div style={{ border: "1px solid #333", borderRadius: 6, padding: 10 }}>
          <strong>{selectedNode.title}</strong>
          <div style={{ fontSize: 11, opacity: 0.7, margin: "4px 0" }}>
            状态: {STATUS_LABEL[selectedNode.status]} · 预期结果: {selectedNode.expected_result}
          </div>
          {selectedNode.why && (
            <div style={{ fontSize: 11, opacity: 0.85, margin: "4px 0", lineHeight: 1.5 }}>
              💡 <strong>为什么这么做：</strong>
              {selectedNode.why}
            </div>
          )}
          {selectedNode.hint && (selectedNode.status === "FAILED" || selectedNode.status === "IN_PROGRESS") && (
            <div
              style={{
                fontSize: 11,
                background: "#f59e0b22",
                border: "1px solid #f59e0b",
                borderRadius: 4,
                padding: "4px 6px",
                margin: "4px 0",
              }}
            >
              提示: {selectedNode.hint}
            </div>
          )}
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: 8 }}>
            <button
              disabled={selectedNode.status !== "IN_PROGRESS"}
              onClick={() =>
                post({
                  type: "CONFIRM_TAKEOVER",
                  payload: { node_id: selectedNode.node_id, edited_code: selectedNode.payload_code },
                })
              }
            >
              确认接管并继续
            </button>
            <button
              disabled={selectedNode.status === "PENDING"}
              onClick={() => post({ type: "RUN_TERMINAL", payload: { node_id: selectedNode.node_id } })}
            >
              运行终端
            </button>
            <button
              disabled={selectedNode.status !== "IN_PROGRESS"}
              onClick={() => post({ type: "FAIL_NODE", payload: { node_id: selectedNode.node_id } })}
            >
              标记失败（演示）
            </button>
            <button
              disabled={selectedNode.status !== "FAILED"}
              onClick={() => post({ type: "RETRY_NODE", payload: { node_id: selectedNode.node_id } })}
            >
              重试
            </button>
          </div>
        </div>
      )}

      <div style={{ display: "flex", gap: 6 }}>
        <button onClick={() => post({ type: "EXPORT_WRITEUP" })}>导出 Writeup</button>
        <button onClick={() => post({ type: "RESET" })}>重置状态</button>
      </div>

      <div
        style={{
          background: "#111",
          color: "#0f0",
          fontFamily: "monospace",
          fontSize: 11,
          padding: 8,
          borderRadius: 6,
          maxHeight: 160,
          overflowY: "auto",
          whiteSpace: "pre-wrap",
        }}
      >
        {terminalLines.length === 0 ? "终端输出将显示在这里 ..." : terminalLines.join("\n\n")}
      </div>
    </div>
  );
}
