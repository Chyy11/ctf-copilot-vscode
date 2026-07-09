import { useMemo } from "react";
import ReactFlow, { Background, Controls, Edge, Node, NodeTypes } from "reactflow";
import { AttackNode } from "./types";
import CtfNode from "./nodes/CtfNode";
import { useStore } from "./store";
import { post } from "./vscodeApi";

const nodeTypes: NodeTypes = { ctf: CtfNode };

function layoutNodes(nodes: AttackNode[]): Node<AttackNode>[] {
  const byId = new Map(nodes.map((n) => [n.node_id, n]));
  const levelMap = new Map<string, number>();

  function levelOf(id: string): number {
    if (levelMap.has(id)) return levelMap.get(id)!;
    const node = byId.get(id);
    if (!node) return 0;
    const level = node.prerequisites.length === 0 ? 0 : Math.max(...node.prerequisites.map(levelOf)) + 1;
    levelMap.set(id, level);
    return level;
  }
  nodes.forEach((n) => levelOf(n.node_id));

  const countPerLevel = new Map<number, number>();
  return nodes.map((n) => {
    const level = levelMap.get(n.node_id) ?? 0;
    const idx = countPerLevel.get(level) ?? 0;
    countPerLevel.set(level, idx + 1);
    return {
      id: n.node_id,
      type: "ctf",
      position: { x: idx * 220, y: level * 130 },
      data: n,
    };
  });
}

function buildEdges(nodes: AttackNode[]): Edge[] {
  const edges: Edge[] = [];
  for (const node of nodes) {
    for (const nextId of node.next_nodes) {
      edges.push({
        id: `${node.node_id}->${nextId}`,
        source: node.node_id,
        target: nextId,
        animated: node.status === "MET",
        style: { stroke: node.status === "MET" ? "#22c55e" : "#555" },
      });
    }
  }
  return edges;
}

export default function AttackTree() {
  const nodes = useStore((s) => s.nodes);
  const selectNode = useStore((s) => s.selectNode);

  const flowNodes = useMemo(() => layoutNodes(nodes), [nodes]);
  const flowEdges = useMemo(() => buildEdges(nodes), [nodes]);

  return (
    <div style={{ height: 320, border: "1px solid #333", borderRadius: 6 }}>
      <ReactFlow
        nodes={flowNodes}
        edges={flowEdges}
        nodeTypes={nodeTypes}
        onNodeClick={(_evt, node) => {
          selectNode(node.id);
          post({ type: "NODE_CLICKED", payload: { node_id: node.id } });
        }}
        fitView
        proOptions={{ hideAttribution: true }}
      >
        <Background color="#333" gap={16} />
        <Controls showInteractive={false} />
      </ReactFlow>
    </div>
  );
}
