"use strict";
/**
 * 轻量回归测试：不依赖任何测试框架，纯 Node + esbuild + assert。
 * 覆盖两块之前真的踩过坑的逻辑：
 *   1. stateMachine.ts 的分支/汇合（prerequisite_mode: ANY）状态迁移
 *   2. mock/*.json 数据本身的图结构完整性（id 唯一、引用不悬空、ANY 节点确有多条前置）
 * 目的：以后再改攻击树结构或状态机时，这里能第一时间炸出来，而不是靠人工点一遍才发现。
 */
const assert = require("assert");
const fs = require("fs");
const path = require("path");
const os = require("os");
const esbuild = require("esbuild");

const ROOT = path.resolve(__dirname, "..");
const tmpFile = path.join(os.tmpdir(), `ctf-copilot-statemachine-${Date.now()}.cjs`);

esbuild.buildSync({
  entryPoints: [path.join(ROOT, "src/stateMachine.ts")],
  bundle: true,
  outfile: tmpFile,
  format: "cjs",
  platform: "node",
});
const { StateMachine } = require(tmpFile);
fs.unlinkSync(tmpFile);

let passed = 0;
function test(name, fn) {
  try {
    fn();
    passed++;
    console.log(`  ok - ${name}`);
  } catch (err) {
    console.error(`  FAIL - ${name}`);
    console.error(err);
    process.exitCode = 1;
  }
}

function loadTree(file) {
  return JSON.parse(fs.readFileSync(path.join(ROOT, "mock", file), "utf8"));
}

// ---- 1. 状态机分支逻辑 ----

test("ANY 汇合：一条分支 FAILED 不影响另一条分支推进汇合节点", () => {
  const tree = loadTree("attack_tree.json");
  const sm = new StateMachine(JSON.parse(JSON.stringify(tree)));

  sm.startNode("step_1b_bruteforce");
  sm.failNode("step_1b_bruteforce");
  assert.strictEqual(sm.getNode("step_1b_bruteforce").status, "FAILED");
  assert.strictEqual(sm.getNode("step_2_extract_cookie").status, "PENDING");

  sm.startNode("step_1a_sqli_bypass");
  sm.confirmTakeover("step_1a_sqli_bypass", "payload");
  assert.strictEqual(sm.getNode("step_1a_sqli_bypass").status, "MET");
  assert.strictEqual(
    sm.getNode("step_2_extract_cookie").status,
    "READY",
    "唯一一条分支 MET 后，ANY 汇合节点应变为 READY"
  );
});

test("ANY 汇合：两条分支都未完成时，汇合节点保持 PENDING", () => {
  const tree = loadTree("attack_tree_crypto.json");
  const sm = new StateMachine(JSON.parse(JSON.stringify(tree)));
  assert.strictEqual(sm.getNode("step_2_recover_key").status, "PENDING");
});

test("ALL（默认）：单条前置未满足时不会误放行", () => {
  const tree = loadTree("attack_tree.json");
  const sm = new StateMachine(JSON.parse(JSON.stringify(tree)));
  sm.startNode("step_1a_sqli_bypass");
  sm.confirmTakeover("step_1a_sqli_bypass", "payload");
  // step_3_get_flag 依赖 step_2_extract_cookie（ALL），此时 step_2 还没 MET
  assert.strictEqual(sm.getNode("step_3_get_flag").status, "PENDING");
});

test("exportWriteup 只收录 MET 节点", () => {
  const tree = loadTree("attack_tree.json");
  const sm = new StateMachine(JSON.parse(JSON.stringify(tree)));
  const writeup = sm.exportWriteup();
  assert.ok(writeup.includes("信息收集"), "step_0_recon 本来就是 MET，应该出现在 writeup 里");
  assert.ok(!writeup.includes("测试登录绕过") && !writeup.includes("SQL 注入绕过登录"), "未 MET 的节点不应出现");
});

// ---- 2. mock 数据图结构完整性 ----

function checkGraphIntegrity(name, tree) {
  const ids = new Set(tree.nodes.map((n) => n.node_id));
  assert.strictEqual(ids.size, tree.nodes.length, `${name}: node_id 有重复`);

  for (const node of tree.nodes) {
    for (const ref of [...node.prerequisites, ...node.next_nodes]) {
      assert.ok(ids.has(ref), `${name}: ${node.node_id} 引用了不存在的节点 ${ref}`);
    }
    if (node.prerequisite_mode === "ANY") {
      assert.ok(
        node.prerequisites.length >= 2,
        `${name}: ${node.node_id} 标了 prerequisite_mode=ANY 但只有 ${node.prerequisites.length} 条前置，没意义`
      );
    }
    // next_nodes 里指向的每个节点，反过来也应该把当前节点列在自己的 prerequisites 里
    for (const nextId of node.next_nodes) {
      const next = tree.nodes.find((n) => n.node_id === nextId);
      assert.ok(
        next.prerequisites.includes(node.node_id),
        `${name}: ${node.node_id} -> ${nextId} 的 next_nodes 边，在 ${nextId}.prerequisites 里找不到对应的反向引用`
      );
    }
  }
}

test("attack_tree.json 图结构完整（无悬空引用、边双向一致）", () => {
  checkGraphIntegrity("web", loadTree("attack_tree.json"));
});

test("attack_tree_crypto.json 图结构完整（无悬空引用、边双向一致）", () => {
  checkGraphIntegrity("crypto", loadTree("attack_tree_crypto.json"));
});

test("attack_tree_reverse.json 图结构完整（无悬空引用、边双向一致）", () => {
  checkGraphIntegrity("reverse", loadTree("attack_tree_reverse.json"));
});

test("ANY 汇合（Reverse 场景）：唯一分支 MET 后汇合节点解锁为 READY", () => {
  const tree = loadTree("attack_tree_reverse.json");
  const sm = new StateMachine(JSON.parse(JSON.stringify(tree)));
  sm.startNode("step_1b_guess_common");
  sm.failNode("step_1b_guess_common");
  assert.strictEqual(sm.getNode("step_2_confirm_password").status, "PENDING");

  sm.startNode("step_1a_static_analysis");
  sm.confirmTakeover("step_1a_static_analysis", "payload");
  assert.strictEqual(
    sm.getNode("step_2_confirm_password").status,
    "READY",
    "路线 A MET 后，即便路线 B FAILED，ANY 汇合节点也应变为 READY"
  );
});

test("三套场景都是真正的分支树，不是直线流水线（存在某节点有 >=2 个 next_nodes）", () => {
  for (const file of ["attack_tree.json", "attack_tree_crypto.json", "attack_tree_reverse.json"]) {
    const tree = loadTree(file);
    const hasBranch = tree.nodes.some((n) => n.next_nodes.length >= 2);
    assert.ok(hasBranch, `${file}: 没有任何分支节点`);
  }
});

test("设计成会失败/存疑的备选分支节点都带非空 hint，UI 能提示人工切换路线", () => {
  for (const file of ["attack_tree.json", "attack_tree_crypto.json", "attack_tree_reverse.json"]) {
    const tree = loadTree(file);
    const deadEndish = tree.nodes.filter((n) => n.expected_result.includes("大概率"));
    assert.ok(deadEndish.length > 0, `${file}: 没找到任何标注为大概率失败的备选分支节点`);
    for (const node of deadEndish) {
      assert.ok(typeof node.hint === "string" && node.hint.length > 0, `${file}: ${node.node_id} 缺少 hint`);
    }
  }
});

console.log(`\n${passed} passed${process.exitCode ? ", some FAILED" : ""}`);
