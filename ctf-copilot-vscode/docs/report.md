# 开发过程记录（非正式，随手记）

课题：CTF 赛博副驾 VSCode 多视窗人机协同工作台。目标是照着仓库根目录的 `设计方案.md` 把 D2→D3 那套"攻击树 + payload 编辑 + 终端"的完整闭环跑起来，全程 Mock，不碰真实靶场。

## 大致时间线

1. 先读了一遍 `设计方案.md`，方案里已经把技术选型、目录结构、消息协议、状态机伪代码都写死了，所以没再另外设计，直接照抄结构开干，省了对齐的功夫。
2. 按方案第六节的目录结构搭骨架：`src/`（插件宿主）、`webview-ui/`（独立 Vite 工程）、`mock/`、`solve/`、`media/`、`docs/`。
3. 先写 Mock 数据（`mock/attack_tree.json` + 新增的 `attack_tree_crypto.json`），再写 `solve/*.py`，再写插件宿主 TS，最后写 Webview 前端。基本是"数据先行"，因为状态机和 UI 都依赖这份 schema。
4. 每写完一块就跑一次构建/类型检查，没有攒到最后一把梭。

## Mock 数据 + 本地脚本

- `mock/attack_tree.json`：Web 场景，登录绕过 → 提 Cookie → 拿 flag，照抄方案里的示例，只是把 `step_1_test_payload` 的初始状态从示例里的 `IN_PROGRESS` 改成了 `READY`——因为按状态机规则，`IN_PROGRESS` 只应该在用户点击节点之后才出现，初始快照给 `IN_PROGRESS` 会导致一进来就"卡"在待审核状态，不符合状态迁移规则，索性修正。
- 又加了一套 `attack_tree_crypto.json`（重复密钥异或破解），对应方案第十一节"多场景切换"的加分项。
- `solve/*.py` 全部是纯本地打印脚本，不发任何网络请求，写死 mock 响应/密文样本。写 `xor_recover_key.py` 时本来想认真写个频率分析算法，跑起来发现样本文本空格太多，频率分析误判成"全恢复出空格"，不是真 bug 只是demo数据不够真实——干脆改成跟其他 solve 脚本一致的风格：直接打印"模拟分析过程 + 已知结果"，没必要为了一个演示脚本引入一个真的能跑但脆弱的密码分析实现。

## 插件宿主（src/）

- `types.ts` 定义了 `AttackNode`/`AttackTree`/两个方向的消息类型，跟方案里 4.3 节的协议一一对应。
- `stateMachine.ts` 基本就是把方案 5.2 节的伪代码翻译成 TS：`startNode`（READY→IN_PROGRESS）、`confirmTakeover`（IN_PROGRESS→MET，顺带推进后继节点到 READY）、外加 `failNode`/`retryNode`（对应方案里的"可选失败重试"）和 `exportWriteup`（对应加分项"Writeup 导出"）。
- `mockProvider.ts` 读盘 JSON，按场景名映射文件。
- `terminalRunner.ts` 两件事：一是真开一个 VSCode 终端 `sendText` 执行 `solve/*.py`（对应加分项"真实本地终端"），二是用 `child_process.exec` 捕获输出发回 Webview 面板（对应协议里的 `TERMINAL_OUTPUT`）。这里要强调一下安全边界：能跑的命令只来自 mock JSON 里固定的 `terminal_hint` 字段，不是用户输入拼出来的，所以不存在命令注入的问题。
- `controller.ts` 是消息路由 + 副作用的地方。有一个和方案稍微不一样的实现细节：方案里 `CONFIRM_TAKEOVER` 消息体带了 `edited_code`，但实际上代码编辑发生在真正的 VSCode 编辑器里（不是 Webview 内部），Webview 侧其实拿不到编辑器里的最新文本。所以我让宿主在收到"确认接管"时直接读当前激活编辑器的文档内容，而不是信 Webview 传来的 `edited_code`（那个字段现在只是兜底）。这样更符合"宿主持有权威状态"的设计原则。

## Webview 前端（webview-ui/）

- 独立的 Vite + React 19 + TypeScript 工程，用 `reactflow`（`react-flow-renderer` 已经是废弃包，改用现在维护的 `reactflow`）画攻击树，`zustand` 存前端状态，`acquireVsCodeApi()` 走消息通信。
- 节点没有预置坐标，写了个简单的按 `prerequisites` 深度分层的布局函数，同一层横向排开，跑起来对这种线性链条的攻击树够用。
- `CtfNode.tsx` 按状态换边框颜色，`IN_PROGRESS` 时加个发光效果，边在源节点 `MET` 时高亮+动画，对应方案里"状态动画"的加分项。
- 界面上做了：场景切换下拉框、节点详情卡片（确认接管/运行终端/标记失败/重试四个按钮，按当前状态禁用不该点的）、终端输出面板、导出 Writeup / 重置按钮。
- 构建产物直接吐到 `../media/webview`，交给插件宿主 `controller.ts` 的 `getHtml()` 读取、重写资源路径成 `asWebviewUri`，并注入 nonce + CSP。

## 构建与验证

因为这台机器是没有图形界面的 Linux 环境（没有 Xvfb），没法真的按 `F5` 拉起图形化的"扩展开发宿主"跑一遍完整点击流程，所以验证手段是分层做的静态检查：

```bash
npm install && npx tsc -p ./ --noEmit      # 插件宿主类型检查，过
cd webview-ui && npm install && npm run build   # tsc + vite build，过
npm run build:ext                           # esbuild 打包 dist/extension.js，过
npx @vscode/vsce package --no-dependencies  # 校验 package.json manifest + 打包 vsix，过（只有缺 repository/LICENSE 的警告，不影响功能）
```

全部通过，`dist/extension.js`、`media/webview/*` 产物都生成了，vsix 里能看到 `mock/`、`solve/`、`media/webview` 都打进去了。

这里如实说一下限制：真正的"点节点 → 编辑区打开 → 改代码 → 确认接管 → 状态变色 → 终端出结果"这条端到端交互链路，只在代码逻辑层面走查过（读了几遍 `controller.ts` 的消息分支，逻辑是通的），没有在真实 VSCode 窗口里用鼠标点一遍。建议在有桌面环境的机器上打开这个目录按 `F5` 实测一次，`README.md` 里写了具体步骤。

## 和设计方案的偏差点小结

1. `step_1_test_payload` 初始状态 `IN_PROGRESS` → 改成 `READY`（状态机规则要求）。
2. `CONFIRM_TAKEOVER` 的 `edited_code` 来源：从"Webview 传值"改成"宿主读当前编辑器文本"（Webview 侧根本拿不到编辑器内容）。
3. `react-flow-renderer` → `reactflow`（前者已废弃，包名换了）。
4. 加了一个 `FAIL_NODE` 消息类型和对应按钮，方案里没明说这条消息但提到了"失败重试"这个可选加分项，补了这条链路才能让 `FAILED` 状态在 UI 上可达。

## 安全边界（照方案第十二节，实际实现确认一遍，含后续迭代后的现状）

- 没有接入任何真实大模型，所有"AI 建议"就是 `mock/*.json` 里写死的 `payload_code`。
- 终端只执行插件自带的 `solve/*.py`；这些脚本现在会真的发 HTTP 请求、真的做密码学分析，但访问的都是 `targets/` 下只绑定 `127.0.0.1` 的本地靶机（`common.ensure_server()` 按需自动拉起），不监听 `0.0.0.0`、不连接局域网/公网、不访问任何真实 CTF 平台或第三方系统。**如实说明一点**：这些靶机进程用 `start_new_session=True` 拉起，是特意让它们脱离单次脚本调用的生命周期（避免中断一个 solve 脚本就带死其他脚本还在用的共享靶机），代价是它们不会随 VSCode 窗口关闭自动退出，会一直占用 `127.0.0.1:8081`/`8082` 直到手动执行 `npm run stop-targets`（或重启机器）——只是本地回环地址上的两个练习用服务，没有暴露风险，但确实需要手动清理，不是"自动跟随生命周期"。
- payload 只在编辑器里展示/编辑，`CONFIRM_TAKEOVER` 只是把文本写回内存状态机，不会发到任何外部接口。

## 后续迭代一：从纯 Mock 改成本地真靶机

第一版跑通之后，用户问了一句"靶机在哪？"——确实，`solve/*.py` 全是写死的打印，没有真的打过任何东西。用户接着明确要求"在本地写几个漏洞程序，用 python 起 http server"，于是加了一层 `targets/`：

- `targets/web/app.py`：一个真的有 SQL 注入的登录页（`f"... WHERE username = '{username}' AND password = '{password}'"` 字符串拼接），内存 SQLite，admin 密码随机生成、guest 密码写死。`/admin/flag` 只有拿到 admin 身份的 session 才能读到。
- `targets/crypto/`：`generate.py` 用固定密钥 `ctfkey` 对一段英文文本做重复密钥异或，`serve.py` 用标准库 `SimpleHTTPRequestHandler` 把生成的 `ciphertext.bin` 当静态文件发出去。
- `targets/common.py`：`ensure_server()`，`solve/*.py` 跑之前先探测端口，没监听就用 `subprocess.Popen(..., start_new_session=True)` 后台拉起对应靶机，不用手动开终端起服务。
- 安全边界重新收紧了一遍：所有 `HTTPServer`/`socketserver` 都显式 `bind` 在 `127.0.0.1`，一次没写 `0.0.0.0`，纯本地练习，不接局域网/公网。

`solve/test_login.py`/`extract_cookie.py`/`get_flag.py` 改成了真的发 HTTP 请求：POST 一个 `' OR '1'='1' -- ` payload 真的绕过登录、真的拿到 session cookie、真的读到 flag，用 `curl` 手工复核过一遍，结果一致。

Crypto 这条线踩了个坑：`solve/xor_analyze.py` 用 Hamming 距离猜密钥长度，一开始密文样本太短（几百字节的重复段落），猜出来的 keysize 是错的（12、15，真实是 6）。加长明文、把 Hamming 距离采样从"前 4 段"扩到"前 20 段两两组合平均"之后，候选列表里真实 keysize 6 和它的整数倍（12、18）总算排到了前面，但同时 6 的约数（2、4）也混在里面、分数差距只有几个百分点——原来那版 `best_keysize()` 用"5% 容差内取最小 keysize"来选，容差太宽把约数也框进来了，直接返回 2，是错的。

修法：不再靠 Hamming 距离的分数容差去猜，而是把 Hamming 距离阶段的候选列表都真的拿去做频率分析、真的解密全文，再用一个"全文英文特征打分"（`score_english`）做二次校验——错误的 keysize 就算解密结果凑巧全是可打印字符，字母频率分布也会明显跑偏，打分会比真实 keysize 低一个数量级（实测真实值 244 分 vs 错误候选十几到二十几分），据此就能可靠地把约数过滤掉，剩下的（真实值 + 它的整数倍）里取最小的即可。改完之后 `xor_analyze.py`/`xor_recover_key.py`/`get_flag_crypto.py` 三个脚本重新跑一遍，稳定恢复出 `key=b'ctfkey'`、拿到 `flag{xor_repeat_key_cracked}`。

## 后续迭代二：从"流水线"改成真的攻击树

第二条反馈："现在不是攻击树，只是流水线，可以拓展一些复杂逻辑"——确实，之前 Web/Crypto 两套场景都是 `step_0 → step_1 → step_2 → step_3` 一条直线，`next_nodes`/`prerequisites` 字段虽然设计成数组（本来就支持一对多），但数据里从没真的用过分支。

这次没改状态机的核心结构（`prerequisites`/`next_nodes` 本来就是数组，天然能表示分叉和汇合），只做了两件事：

1. **给"汇合"加一个 OR 语义**：`AttackNode` 新增可选字段 `prerequisite_mode?: "ALL" | "ANY"`，`stateMachine.ts` 的 `prereqSatisfied()` 在 `ANY` 模式下只要有一个前置 `MET` 就放行（原来 `allPrereqMet` 永远是"全部满足"的 AND 逻辑）。
2. **把两套场景的数据从直线改成"分叉再汇合"**：
   - Web 场景：`step_0_recon` 之后分两条路——路线 A 是原来的 SQL 注入绕过；路线 B 是"直接爆破 admin 弱口令"，新写了 `solve/bruteforce_login.py`，因为靶机 admin 密码是启动时随机生成的 16 位 hex，这条路线现实中大概率真的爆破不出来（跑起来就是真实的 6 个 401），用来演示"一条走不通、需要人工判断切回另一条"的分支，两条路线汇合到 `step_2_extract_cookie`（`prerequisite_mode: "ANY"`）。
   - Crypto 场景：`step_0_analyze` 之后也分两条——路线 A 是原来的 Hamming 距离统计分析；路线 B 是"跳过统计分析、直接盲猜常见 CTF keysize（4/8/16/32）"，新写了 `solve/xor_guess_common_keysize.py`。这条路线更有意思：盲猜的 keysize（比如 16）解密出来的文本可能凑巧看起来像"人畜无害的乱码英文"（此前 `score_english` 的控制字符判断有个边界写错的小 bug，`\x0b`/`\x0c` 被漏判成"可打印"，导致这条本该失败的路线一度被误判为"成功"；连带把 `recover_key()` 的校验从"能否解密成可打印文本"升级成"解密出的全文英文特征打分是否够高"，两处修完之后，这条盲猜路线会如实报告"像英文但其实是交织出来的伪文本，没有 flag，建议切回路线 A"）——这是刻意保留的一个"虚假成功"演示，比单纯报错更贴近真实密码分析里"统计显著性不够会被误导"的教训。
   - 两个场景的汇合节点都改成 `prerequisite_mode: "ANY"`，任意一条路线被人工确认 `MET`，后续步骤才会解锁为 `READY`。
   - Webview 那边完全不用改：`AttackTree.tsx` 的分层布局函数本来就是按 `prerequisites` 深度分层、同层横向排开，`buildEdges()` 本来就是遍历 `next_nodes` 建边，一开始就是按"图"而不是"链表"设计的，只是数据一直没用上这个能力。

## 后续迭代三：补回归测试 + 补 UI 提示（两轮小改进）

前两次迭代（真靶机、攻击树分叉）都是靠"改完手工跑一遍命令核对"来验证的，包括那次 keysize 误判 bug，也是手工跑出来才发现的——这种验证方式不可持续，改完不测就容易递归引入新 bug。所以趁着继续改进的机会，补了两轮偏"工程质量"而不是"新功能"的东西：

**第一轮：回归测试**

- `test/run.js`：不引入任何测试框架，直接用 esbuild 现场把 `stateMachine.ts` 编译成 CJS 再 `require` 进来，配合 Node 内置 `assert` 写了 7 条断言——覆盖"ANY 汇合节点在一条分支 FAILED 时不受影响、唯一分支 MET 后能解锁"这两个刚加的分支逻辑，外加对 `mock/*.json` 做图结构体检（id 不重复、`prerequisites`/`next_nodes` 没有悬空引用、两个方向的边互相对得上、确实存在真正的分支节点）。
- `test/test_solve.py`：把之前每次改完都要手动敲的那八条 `python3 solve/xxx.py` 命令，收进一个脚本里自动跑并断言输出里该出现的关键字符串都出现了（包括两条"故意设计成会失败"的备选路线，断言它们确实失败/给出预期的误导性结果，而不是意外变成功）。
- 挂到 `npm test`（`node test/run.js && python3 test/test_solve.py`），跑起来 7+8 全过。

**第二轮：把"走不通该切哪条路线"的提示做到 UI 里**

- 加了一个可选字段 `hint`，挂在两个"故意设计成大概率失败"的备选分支节点上（Web 的弱口令爆破、Crypto 的盲猜密钥长度），文案是人话版的"这条走不通，切到旁边那条"。
- Webview 的节点详情面板（`App.tsx`）在节点处于 `FAILED` 或 `IN_PROGRESS` 时，如果有 `hint` 就渲染一条橙色提示条——之前这个信息只印在终端输出里，容易被忽略，现在详情面板里抬头就能看到。
- 补了一条测试断言：所有 `expected_result` 里标注"大概率"失败的节点必须带非空 `hint`，防止以后加新分支时漏配提示文案。

这两轮改完之后重新跑了一遍 `npm run typecheck && npm run build && npm test`，插件宿主/Webview 两个 TS 工程类型检查、esbuild、vite build、7 条状态机测试、8 条端到端 solve 脚本测试全部通过。

## 后续迭代四：补消息路由测试 + 清理 vsix 打包（又两轮）

**第一轮：controller.ts 的消息路由此前是真正的测试盲区**

前面加的 `test/run.js` 只覆盖了 `stateMachine.ts`——因为它不 `import "vscode"`，能直接拿 esbuild 编译成 CJS 就跑。但真正接收 Webview 消息、决定"该不该开编辑器文档""该信谁的 payload_code"这些副作用逻辑都在 `controller.ts` 里，之前一直是"读代码走查，没自动跑过"的状态。这次写了 `test/test_controller.js`：手搓一个最小 `vscode` mock（只实现 `CtfViewProvider` 实际会用到的 `Uri.joinPath`/`window.showTextDocument`/`window.visibleTextEditors`/`workspace.openTextDocument` 等几个 API），用 `Module._load` 劫持把这个 mock 注入到 esbuild 编译出的 `controller.ts` 里，然后真的把 `REQUEST_INIT → NODE_CLICKED → CONFIRM_TAKEOVER → FAIL_NODE/RETRY_NODE → SWITCH_SCENARIO → RESET → EXPORT_WRITEUP` 这一整条消息序列跑一遍，断言每一步该打开的文档内容、该变成的节点状态都对。特意没覆盖 `RUN_TERMINAL`——那条路径会真的 spawn 子进程打本地靶机，`test_solve.py` 已经从"跑真实脚本"这个角度覆盖过了，这里再跑一遍只会更慢，不会多验证什么。中途踩了个小坑：test 辅助函数一开始没 `await` 异步用例，导致断言失败时是"进程崩了才发现"而不是"打印 FAIL"，加上 `await` 就好了。挂进 `npm test`，现在一共 8+7+8 三段、23 条自动化检查全过。

**第二轮：vsix 打包体积/内容体检**

跑了一下 `npx @vscode/vsce ls --no-dependencies` 看真正会被塞进 vsix 的文件列表，发现几个之前没注意到的问题：`.vscodeignore` 没排除 `test/`（新加的测试代码不该进产物包）、没排除 `webview-ui/package.json`/`package-lock.json`/`index.html`（Webview 已经构建成 `media/webview/` 静态资源了，这几份源码级配置文件混进去纯属多余）、也没排除本地跑 Python 脚本时生成的 `__pycache__/*.pyc` 缓存文件和 `targets/crypto/ciphertext.bin`（这个文件本来就是 `generate.py` 生成的产物，`serve.py` 首次请求时如果发现文件不存在会自动重新生成，没必要打进包里携带一份"内容取决于最后一次本地调试生成了什么"的密文快照）。补齐 `.vscodeignore` 之后重新 `vsce ls` 核对，产物包里只剩下真正需要随插件分发的东西：`dist/extension.js`、`media/`、`mock/*.json` + `schema.md`、`solve/*.py`、`targets/*.py`（不含生成的密文和缓存）、`package.json`、`README.md`。顺手把 `.gitignore` 也补了 `__pycache__/`、`*.pyc`、`targets/crypto/ciphertext.bin` 这几条，并清掉了本地已经生成的 `__pycache__` 目录。

## 后续迭代五：补第三套场景 Reverse（又两轮）

**第一轮：把方案里"加分与亮点建议"里唯一还没做的一项补上**

`设计方案.md` 第十一节列了 5 条加分建议：状态动画、多场景切换（Web/Crypto/**Reverse**）、失败重试、Writeup 导出、真实本地终端。前四轮迭代已经把前面几条做完甚至做超了（真实终端那条从"打印模拟结果"变成了真打靶），唯独"Reverse"这第三套场景一直没建。翻了一遍现有代码确认这不是"顺手加个新皮肤"就完事——`Scenario` 类型、`mockProvider.ts` 的文件映射、`extension.ts` 的命令注册、`App.tsx` 的下拉框都是硬编码的两个值，得真的照着 Web/Crypto 那一套模式补齐。

新加的东西：

- `targets/reverse/crackme.py`：本地 Reverse 靶机，和 Web/Crypto 不一样——它不监听端口，是一个纯本地子进程（`python3 crackme.py <password>`）。核心校验是"逐字符按位置相关异或"（`plaintext[i] ^ ((i*7+3) & 0xFF)`），需要静态分析源码里的混淆常量和公式才能稳定还原正确口令，常见弱口令字典基本撞不中。
- `mock/attack_tree_reverse.json`：延续第二次迭代定下的"分叉再汇合"结构——`step_0_recon` 之后分两条路，路线 A 是静态分析还原公式（真实可行），路线 B 是直接拿常见弱口令字典硬撞（真实会失败，带 `hint` 提示切换路线），两条路线通过 `prerequisite_mode: "ANY"` 汇合到确认口令、最后提取 flag。
- 四个新 solve 脚本（`reverse_recon.py`/`reverse_static_analysis.py`/`reverse_guess_common_passwords.py`/`reverse_get_flag.py`），全部真实调用本地 crackme 子进程，不是打印固定文本。
- 把 `Scenario` 类型（`src/types.ts` + `webview-ui/src/types.ts`）、`mockProvider.ts` 的场景-文件映射、`extension.ts` 的 `switchScenarioReverse` 命令、`package.json` 的命令清单、`App.tsx` 的场景下拉框都补上第三个选项。

**第二轮：把新场景纳入既有的三层测试体系，而不是"加完就算"**

前面已经搭好的 23 条自动化断言（`test/run.js` + `test/test_controller.js` + `test/test_solve.py`）如果不把新场景接进去，等于给自己留了一个"没人验证过"的角落。补的内容：

- `test/run.js`：新增对 `attack_tree_reverse.json` 的图结构完整性检查、一条 ANY 汇合状态迁移断言（复用 Crypto 场景那次验证过的模式：一条分支 FAILED 不影响另一条分支把汇合节点解锁为 READY），并把"三套场景都是真分支树""大概率失败节点都带 hint"这两条原本只查两个文件的断言扩展成查三个文件。
- `test/test_solve.py`：加了四条新 case，对应四个新 solve 脚本各自的预期输出关键字（包括故意设计成会失败的字典硬撞路线，断言它确实失败并给出切换建议，而不是意外命中）。
- `npm test` 现在是 10 + 7 + 12 = 29 条自动化断言，全过；`npm run typecheck`（两个 TS 工程）、`npm run build`、`npx @vscode/vsce ls` 也都重新跑过一遍，确认新增的 6 个 Reverse 相关文件（`mock/attack_tree_reverse.json`、`targets/reverse/crackme.py`、`solve/reverse_*.py` 四个）正确被打进 vsix，没有漏掉也没有多余的调试产物混进去。

## 后续迭代六：补场景切换测试盲区 + 清掉打包老警告（两轮）

**第一轮：`test_controller.js` 里 `SWITCH_SCENARIO` 只测过切到 crypto，没测过新加的 reverse**

上一轮加完 Reverse 场景后测试都是绿的，但仔细看 `test/test_controller.js` 会发现 `SWITCH_SCENARIO` 这条消息只写了一条断言（切到 crypto），没有覆盖切到 reverse——万一以后 `mockProvider.ts` 里 `SCENARIO_FILES` 的映射打错字（比如 `reverse` 却映射到 crypto 的 JSON），这条回归漏洞不会被任何测试炸出来。补了一条对称的断言：切到 reverse 场景后校验 `challenge.category === "Reverse"`，并且节点集合里确实出现了 `attack_tree_reverse.json` 独有的节点 id（`step_1b_guess_common`），而不是残留上一个场景的节点。

**第二轮：`vsce package` 从第一版起就一直有两条警告，从没修过**

`docs/report.md` 最早的"构建与验证"一节其实早就写了"只有缺 repository/LICENSE 的警告，不影响功能"——但既然发现了就顺手修一下，没道理放着不管。加了根目录 `LICENSE`（MIT），`vsce` 打包时会自动重命名成 `LICENSE.txt` 塞进 vsix，`package.json` 也补了 `"license": "MIT"` 字段，`LICENSE 缺失` 这条警告就没了。`repository` 字段那条警告特意没有硬编数据处理——这个项目本身不是一个真实的 git 仓库（`git status` 直接报"不是 Git 仓库"），也没有要发布到插件市场的打算（`package.json` 里本来就是 `"private": true`），瞎编一个不存在的仓库地址填进去反而是造假，所以保留这条警告，只在这里如实记一笔。

两轮改完重新跑了 `npm run typecheck && npm run build && npm test && npx @vscode/vsce package`，测试从 29 条涨到 30 条（`test/run.js` 10 + `test/test_controller.js` 8 + `test/test_solve.py` 12）全部通过，vsix 打包警告从两条降到一条（且那一条是刻意保留、如实反映项目性质的）。

## 后续迭代七：靶机进程"一直不退出"的问题（两轮）

**第一轮：发现问题——靶机进程根本不会随 VSCode 退出，文档写的是错的**

这轮改进不是先想好要做什么，是先去翻实际运行状态查出来的：用 `ps aux` / `lsof -i :8081 -i :8082` 一看，之前几轮迭代里跑测试时拉起的 Web/Crypto 两个靶机进程，隔了几个小时还在后台监听着，早就不是"跟着当次调试跑"了。回头看 `common.ensure_server()` 用的是 `subprocess.Popen(..., start_new_session=True)`——这个参数本来是故意的（避免某次 solve 脚本被中断或者关终端时，把其他脚本还依赖的共享靶机一起带死），但连带的后果是这两个靶机进程会完全脱离父进程、终端甚至 VSCode 窗口的生命周期，只要不手动杀掉就会一直占着 127.0.0.1:8081/8082 这两个端口，跟 `docs/report.md`/`README.md` 里写的"进程随 VSCode 插件宿主环境的生命周期存在"根本对不上——这句话是错的，之前几轮都没人验证过它，只是想当然写上去的。

**第二轮：补一个真正能停掉靶机的脚本，并写集成测试验证它真的有效**

加了 `targets/stop_targets.py`：用 `ps -eo pid,args` 找到匹配 `targets/web/app.py` / `targets/crypto/serve.py` 的进程，`os.kill(pid, SIGTERM)` 停掉，挂到 `npm run stop-targets`。为了不是"写完脚本自己觉得能行"，补了 `test/test_stop_targets.py`：先跑一个 solve 脚本真的把两个靶机拉起来、用 socket 连接确认端口确实在监听，再跑 `stop_targets.py`，断言两个端口都变回不监听——真的验证了这个脚本有效，而不是停留在"逻辑上应该没问题"。顺手把这条测试挂进 `npm test` 的最后一步，这样每次跑完整个测试套件不会再像之前几轮那样，把两个后台靶机进程留在开发机上一直没人管。同时改正了 `docs/report.md`/`README.md` 里那句不准确的描述，如实说明这两个靶机进程会一直在后台运行到被手动停掉或者机器重启为止。

`npm test` 现在是 10 + 8 + 12 + 2 = 32 条自动化断言，全部通过；重新跑了一遍 `npx @vscode/vsce ls` 确认新脚本 `targets/stop_targets.py` 被正确打进 vsix（它是给用户用的真实工具，不是测试代码），而 `test/test_stop_targets.py` 按预期被 `.vscodeignore` 里已有的 `test/**` 规则排除在外。

## 交付物对照

- [x] 插件源码（TS）：`src/*.ts`
- [x] Mock JSON 规范 + 三套场景（含分支/汇合）：`mock/attack_tree.json`、`mock/attack_tree_crypto.json`、`mock/attack_tree_reverse.json`、`mock/schema.md`
- [x] 攻击树可视化：`webview-ui/src/AttackTree.tsx`（React Flow，天然支持分叉/汇合布局）
- [x] 编辑器联动：`controller.ts` 里的 `NODE_CLICKED`/`CONFIRM_TAKEOVER` 分支
- [x] 终端调用真实本地脚本：`terminalRunner.ts` + `solve/*.py` + `targets/`（仅 127.0.0.1 本地靶机）
- [x] README：安装/运行/调试/命令面板说明
- [x] 本报告
- [ ] 演示视频：没有桌面环境录不了屏，留给实测阶段补
