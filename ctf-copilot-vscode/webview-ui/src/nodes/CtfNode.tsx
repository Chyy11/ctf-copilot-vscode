import { Handle, Position, NodeProps } from "reactflow";
import { AttackNode } from "../types";

const COLORS: Record<string, string> = {
  PENDING: "#888888",
  READY: "#3b82f6",
  IN_PROGRESS: "#f59e0b",
  MET: "#22c55e",
  FAILED: "#ef4444",
};

const NODE_TYPE_ICON: Record<string, string> = {
  Recon: "🔍",
  Exploit: "⚔️",
  PostExploit: "🗝️",
  GetFlag: "🚩",
  Lesson: "📘",
};

export default function CtfNode({ data }: NodeProps<AttackNode>) {
  const color = COLORS[data.status] ?? "#888888";
  const isActive = data.status === "IN_PROGRESS";
  const icon = NODE_TYPE_ICON[data.node_type] ?? "•";

  return (
    <div
      style={{
        borderColor: color,
        borderWidth: 2,
        borderStyle: "solid",
        borderRadius: 8,
        padding: "8px 12px",
        background: "#1e1e1e",
        color: "#fff",
        minWidth: 170,
        boxShadow: isActive ? `0 0 10px ${color}` : "none",
        transition: "border-color .3s ease, box-shadow .3s ease",
      }}
    >
      <Handle type="target" position={Position.Top} style={{ background: color }} />
      <strong style={{ fontSize: 13 }}>
        {icon} {data.title}
      </strong>
      <div style={{ fontSize: 11, opacity: 0.75, marginTop: 4 }}>
        {data.node_type} · <span style={{ color }}>{data.status}</span>
      </div>
      <Handle type="source" position={Position.Bottom} style={{ background: color }} />
    </div>
  );
}
