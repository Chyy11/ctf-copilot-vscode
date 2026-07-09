import { create } from "zustand";
import { AttackNode, Challenge, Scenario } from "./types";

interface CtfState {
  challenge: Challenge | null;
  nodes: AttackNode[];
  selectedNodeId: string | null;
  terminalLines: string[];
  scenario: Scenario;
  setTree: (challenge: Challenge, nodes: AttackNode[]) => void;
  updateNodes: (nodes: AttackNode[]) => void;
  selectNode: (id: string | null) => void;
  appendTerminal: (line: string) => void;
  setScenario: (scenario: Scenario) => void;
}

export const useStore = create<CtfState>((set) => ({
  challenge: null,
  nodes: [],
  selectedNodeId: null,
  terminalLines: [],
  scenario: "web",
  setTree: (challenge, nodes) => set({ challenge, nodes }),
  updateNodes: (nodes) => set({ nodes }),
  selectNode: (id) => set({ selectedNodeId: id }),
  appendTerminal: (line) => set((s) => ({ terminalLines: [...s.terminalLines, line] })),
  setScenario: (scenario) => set({ scenario }),
}));
