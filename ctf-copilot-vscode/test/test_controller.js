"use strict";
/**
 * controller.ts 的消息路由此前完全没有自动化覆盖（之前的报告里写的是"读了几遍代码，
 * 逻辑走查过，没有在真实 VSCode 窗口里点一遍"）。这里用一个手写的最小 vscode mock
 * （只实现 CtfViewProvider 实际用到的那几个 API），把 controller.ts 单独 esbuild
 * 成 CJS 再注入这个 mock，跑一遍 REQUEST_INIT / NODE_CLICKED / CONFIRM_TAKEOVER /
 * FAIL_NODE / RETRY_NODE / SWITCH_SCENARIO / RESET / EXPORT_WRITEUP 的完整消息序列，
 * 断言每一步的状态推进和"打开的文档内容"都符合预期。
 *
 * 基本不覆盖 RUN_TERMINAL 的真实执行效果：那条路径大多会真的 spawn 子进程打本地
 * 靶机，已经在 test_solve.py 里通过直接跑 solve/*.py 覆盖过，这里重复跑一遍只会
 * 更慢，不会增加信心。但 RUN_TERMINAL 里"先把编辑区当前内容写回磁盘脚本，再执行"
 * 这一步是纯本地逻辑，用不发起网络请求的 Lesson 节点（solve/web_defense_tips.py）
 * 单独测一次，覆盖"改完代码点运行，跑的应该是改过的版本"这条链路。
 */
const assert = require("assert");
const path = require("path");
const os = require("os");
const fs = require("fs");
const Module = require("module");
const esbuild = require("esbuild");

const ROOT = path.resolve(__dirname, "..");

function makeUri(fsPath) {
  return { fsPath, toString: () => `file://${fsPath}` };
}

// 记录 openTextDocument 打开过的每一份文档，供断言使用
const openedDocs = [];

const vscodeMock = {
  Uri: {
    joinPath: (uri, ...parts) => makeUri(path.join(uri.fsPath, ...parts)),
  },
  ViewColumn: { One: 1, Two: 2 },
  window: {
    visibleTextEditors: [],
    showTextDocument: async (doc) => ({ document: doc }),
    createTerminal: () => ({ show: () => {}, sendText: () => {}, exitStatus: undefined }),
  },
  workspace: {
    openTextDocument: async (opts) => {
      const doc = { getText: () => opts.content, languageId: opts.language };
      openedDocs.push({ content: opts.content, language: opts.language });
      return doc;
    },
  },
};

const originalLoad = Module._load;
Module._load = function (request, ...rest) {
  if (request === "vscode") return vscodeMock;
  return originalLoad.call(this, request, ...rest);
};

const tmpFile = path.join(os.tmpdir(), `ctf-copilot-controller-${Date.now()}.cjs`);
esbuild.buildSync({
  entryPoints: [path.join(ROOT, "src/controller.ts")],
  bundle: true,
  outfile: tmpFile,
  format: "cjs",
  platform: "node",
  external: ["vscode"],
});
const { CtfViewProvider } = require(tmpFile);
fs.unlinkSync(tmpFile);

let passed = 0;
async function test(name, fn) {
  try {
    await fn();
    passed++;
    console.log(`  ok - ${name}`);
  } catch (err) {
    console.error(`  FAIL - ${name}`);
    console.error(err);
    process.exitCode = 1;
  }
}

function createHarness() {
  const context = { extensionUri: makeUri(ROOT) };
  const provider = new CtfViewProvider(context);
  const posted = [];
  let onMessage;
  const webviewView = {
    webview: {
      options: undefined,
      html: undefined,
      set html(v) {
        this._html = v;
      },
      get html() {
        return this._html;
      },
      asWebviewUri: (uri) => makeUri(`vscode-webview://${uri.fsPath}`),
      postMessage: (msg) => posted.push(msg),
      onDidReceiveMessage: (cb) => {
        onMessage = cb;
      },
    },
  };
  provider.resolveWebviewView(webviewView);
  return {
    provider,
    posted,
    send: async (msg) => {
      await onMessage(msg);
    },
    lastPosted: () => posted[posted.length - 1],
  };
}

function nodeStatus(stateUpdatedMsg, nodeId) {
  return stateUpdatedMsg.payload.nodes.find((n) => n.node_id === nodeId).status;
}

(async () => {
  await test("REQUEST_INIT 返回 Web 场景初始树", async () => {
    const h = createHarness();
    await h.send({ type: "REQUEST_INIT" });
    const msg = h.lastPosted();
    assert.strictEqual(msg.type, "INIT_TREE");
    assert.strictEqual(msg.payload.challenge.category, "Web");
    assert.strictEqual(msg.payload.scenario, "web", "INIT_TREE 应该带上当前 scenario，供 Webview 下拉框同步");
  });

  await test("NODE_CLICKED: READY -> IN_PROGRESS，并打开该节点的 payload_code 文档", async () => {
    const h = createHarness();
    openedDocs.length = 0;
    await h.send({ type: "NODE_CLICKED", payload: { node_id: "step_1a_sqli_bypass" } });
    const msg = h.lastPosted();
    assert.strictEqual(msg.type, "STATE_UPDATED");
    assert.strictEqual(nodeStatus(msg, "step_1a_sqli_bypass"), "IN_PROGRESS");
    assert.strictEqual(openedDocs.length, 1);
    assert.strictEqual(openedDocs[0].language, "python");
    assert.ok(openedDocs[0].content.includes("OR '1'='1'"));
  });

  await test("CONFIRM_TAKEOVER: 读取「当前激活编辑器」文本而不是消息里的 edited_code", async () => {
    const h = createHarness();
    await h.send({ type: "NODE_CLICKED", payload: { node_id: "step_1a_sqli_bypass" } });
    vscodeMock.window.visibleTextEditors = [{ document: { getText: () => "# 人工改过的 payload" } }];
    await h.send({
      type: "CONFIRM_TAKEOVER",
      payload: { node_id: "step_1a_sqli_bypass", edited_code: "# 消息里带的旧内容，应该被忽略" },
    });
    vscodeMock.window.visibleTextEditors = [];
    const msg = h.lastPosted();
    const node = msg.payload.nodes.find((n) => n.node_id === "step_1a_sqli_bypass");
    assert.strictEqual(node.status, "MET");
    assert.strictEqual(node.payload_code, "# 人工改过的 payload");
  });

  await test("ANY 汇合：确认路线 A 后，汇合节点解锁；FAIL_NODE/RETRY_NODE 不影响另一分支", async () => {
    const h = createHarness();
    await h.send({ type: "NODE_CLICKED", payload: { node_id: "step_1b_bruteforce" } });
    await h.send({ type: "FAIL_NODE", payload: { node_id: "step_1b_bruteforce" } });
    let msg = h.lastPosted();
    assert.strictEqual(nodeStatus(msg, "step_1b_bruteforce"), "FAILED");
    assert.strictEqual(nodeStatus(msg, "step_2_extract_cookie"), "PENDING");

    await h.send({ type: "RETRY_NODE", payload: { node_id: "step_1b_bruteforce" } });
    msg = h.lastPosted();
    assert.strictEqual(nodeStatus(msg, "step_1b_bruteforce"), "IN_PROGRESS");

    await h.send({ type: "NODE_CLICKED", payload: { node_id: "step_1a_sqli_bypass" } });
    await h.send({ type: "CONFIRM_TAKEOVER", payload: { node_id: "step_1a_sqli_bypass", edited_code: "x" } });
    msg = h.lastPosted();
    assert.strictEqual(
      nodeStatus(msg, "step_2_extract_cookie"),
      "READY",
      "路线 A 完成后，ANY 汇合节点应该解锁，不应该被仍在 IN_PROGRESS 的路线 B 卡住"
    );
  });

  await test("SWITCH_SCENARIO 切到 crypto 场景，节点集合随之替换", async () => {
    const h = createHarness();
    await h.send({ type: "SWITCH_SCENARIO", payload: { scenario: "crypto" } });
    const msg = h.lastPosted();
    assert.strictEqual(msg.type, "INIT_TREE");
    assert.strictEqual(msg.payload.challenge.category, "Crypto");
    assert.strictEqual(msg.payload.scenario, "crypto");
  });

  await test("SWITCH_SCENARIO 切到 reverse 场景，节点集合随之替换", async () => {
    const h = createHarness();
    await h.send({ type: "SWITCH_SCENARIO", payload: { scenario: "reverse" } });
    const msg = h.lastPosted();
    assert.strictEqual(msg.type, "INIT_TREE");
    assert.strictEqual(msg.payload.challenge.category, "Reverse");
    assert.strictEqual(
      msg.payload.scenario,
      "reverse",
      "即便是从命令面板（而不是 Webview 下拉框）触发的切换，INIT_TREE 也要带上新 scenario，否则下拉框会显示旧场景"
    );
    assert.ok(
      msg.payload.nodes.some((n) => n.node_id === "step_1b_guess_common"),
      "应该加载到 attack_tree_reverse.json 里的节点，而不是残留上一个场景的节点"
    );
  });

  await test("RESET 把已经推进过的节点状态还原回初始快照", async () => {
    const h = createHarness();
    await h.send({ type: "NODE_CLICKED", payload: { node_id: "step_1a_sqli_bypass" } });
    await h.send({ type: "CONFIRM_TAKEOVER", payload: { node_id: "step_1a_sqli_bypass", edited_code: "x" } });
    await h.send({ type: "RESET" });
    const msg = h.lastPosted();
    assert.strictEqual(msg.type, "INIT_TREE");
    const node = msg.payload.nodes.find((n) => n.node_id === "step_1a_sqli_bypass");
    assert.strictEqual(node.status, "READY", "重置后应该回到 mock JSON 里的初始状态，而不是保留上次推进的结果");
  });

  await test("EXPORT_WRITEUP 打开一份包含已完成节点的 Markdown 文档", async () => {
    const h = createHarness();
    openedDocs.length = 0;
    await h.send({ type: "NODE_CLICKED", payload: { node_id: "step_1a_sqli_bypass" } });
    await h.send({ type: "CONFIRM_TAKEOVER", payload: { node_id: "step_1a_sqli_bypass", edited_code: "x" } });
    await h.send({ type: "EXPORT_WRITEUP" });
    const writeupDoc = openedDocs.find((d) => d.language === "markdown");
    assert.ok(writeupDoc, "应该打开一份 markdown 文档");
    assert.ok(writeupDoc.content.includes("SQL 注入绕过登录"));
  });

  await test("走完整条链路后，收官课 Lesson 节点解锁，写入 Writeup 会带上场景目标和技能标签", async () => {
    const h = createHarness();
    openedDocs.length = 0;
    await h.send({ type: "NODE_CLICKED", payload: { node_id: "step_1a_sqli_bypass" } });
    await h.send({ type: "CONFIRM_TAKEOVER", payload: { node_id: "step_1a_sqli_bypass", edited_code: "x" } });
    await h.send({ type: "NODE_CLICKED", payload: { node_id: "step_2_extract_cookie" } });
    await h.send({ type: "CONFIRM_TAKEOVER", payload: { node_id: "step_2_extract_cookie", edited_code: "x" } });
    await h.send({ type: "NODE_CLICKED", payload: { node_id: "step_3_get_flag" } });
    let msg = h.lastPosted();
    assert.strictEqual(
      nodeStatus(msg, "step_4_defense_lesson"),
      "PENDING",
      "flag 节点还没确认接管前，收官课节点应该还是 PENDING"
    );
    await h.send({ type: "CONFIRM_TAKEOVER", payload: { node_id: "step_3_get_flag", edited_code: "x" } });
    msg = h.lastPosted();
    assert.strictEqual(nodeStatus(msg, "step_4_defense_lesson"), "READY", "拿到 flag 后收官课节点应该解锁为 READY");

    await h.send({ type: "NODE_CLICKED", payload: { node_id: "step_4_defense_lesson" } });
    await h.send({ type: "CONFIRM_TAKEOVER", payload: { node_id: "step_4_defense_lesson", edited_code: "x" } });
    await h.send({ type: "EXPORT_WRITEUP" });
    const writeupDoc = openedDocs.find((d) => d.language === "markdown");
    assert.ok(writeupDoc.content.includes("skills:"), "writeup 应该包含 skills 元信息行");
    assert.ok(writeupDoc.content.includes("收官课"), "writeup 应该包含已完成的收官课节点");
  });

  await test("RUN_TERMINAL: 先把编辑区改过的内容写回磁盘脚本，再执行", async () => {
    const h = createHarness();
    const scriptPath = path.join(ROOT, "solve", "web_defense_tips.py");
    const original = fs.readFileSync(scriptPath, "utf-8");
    const marker = `# ctf-copilot-test-edit-${passed}`;
    try {
      await h.send({ type: "NODE_CLICKED", payload: { node_id: "step_4_defense_lesson" } });
      vscodeMock.window.visibleTextEditors = [{ document: { getText: () => `${original}\n${marker}\n` } }];
      await h.send({ type: "RUN_TERMINAL", payload: { node_id: "step_4_defense_lesson" } });
      const onDisk = fs.readFileSync(scriptPath, "utf-8");
      assert.ok(
        onDisk.includes(marker),
        "RUN_TERMINAL 应该先把编辑区的最新内容写回 solve 脚本，再执行，而不是运行编辑前的旧文件"
      );
    } finally {
      vscodeMock.window.visibleTextEditors = [];
      fs.writeFileSync(scriptPath, original, "utf-8");
    }
  });

  await test("RUN_TERMINAL: 有 source_file 的节点不回写编辑区内容（编辑区展示的是只读分析目标）", async () => {
    const h = createHarness();
    await h.send({ type: "SWITCH_SCENARIO", payload: { scenario: "reverse" } });
    const scriptPath = path.join(ROOT, "solve", "reverse_static_analysis.py");
    const original = fs.readFileSync(scriptPath, "utf-8");
    try {
      await h.send({ type: "NODE_CLICKED", payload: { node_id: "step_1a_static_analysis" } });
      vscodeMock.window.visibleTextEditors = [{ document: { getText: () => "# 这是 crackme.py，改了也不该回写 solve 脚本" } }];
      await h.send({ type: "RUN_TERMINAL", payload: { node_id: "step_1a_static_analysis" } });
      const onDisk = fs.readFileSync(scriptPath, "utf-8");
      assert.strictEqual(
        onDisk,
        original,
        "source_file 节点编辑区展示的是分析目标而不是可执行脚本，RUN_TERMINAL 不应该改动 solve 脚本文件"
      );
    } finally {
      vscodeMock.window.visibleTextEditors = [];
      fs.writeFileSync(scriptPath, original, "utf-8");
    }
  });

  console.log(`\n${passed} passed${process.exitCode ? ", some FAILED" : ""}`);
})();
