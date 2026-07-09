# CTF Copilot（CTF 赛博副驾）

VSCode 插件：侧边栏攻击树（Webview / React Flow）+ 主编辑区 payload + 终端区三区联动，由本地 Mock JSON 状态机驱动，演示"AI 副驾提出解题步骤 → 人类审核修改 → 确认接管 → 状态推进"的人机协同 CTF 解题流程。

详细设计见仓库根目录 `设计方案.md`，开发过程记录见 `docs/report.md`。

## 安全边界

- 不接入真实大模型，所有攻击树 / payload / AI 建议均来自本地 `mock/*.json`。
- `solve/*.py` 会真实执行本地漏洞利用（真实 HTTP 请求 + 真实密码学分析），但目标是插件自带、随进程按需自动拉起的**本地靶机**（`targets/`），全部只绑定 `127.0.0.1`，不监听 `0.0.0.0`、不接入局域网/公网、不访问任何真实 CTF 平台或第三方系统。
- payload 仅作为文本在编辑器中展示与人工审核，不向任何外部系统发送。

## 本地靶机（`targets/`）

| 靶机 | 地址 | 漏洞 | 对应场景 |
| - | - | - | - |
| Web 登录页 | `http://127.0.0.1:8081` | 字符串拼接 SQL 注入（`' OR '1'='1' -- ` 绕过登录） | Web 场景 |
| Crypto 密文文件服务器 | `http://127.0.0.1:8082` | 无（用于分发重复密钥 XOR 密文，供本地破解练习） | Crypto 场景 |
| Reverse crackme | 本地子进程（无端口） | 位置相关异或口令校验，需静态分析源码还原 | Reverse 场景 |

Web/Crypto 这两个靶机不需要手动启动：`solve/*.py` 里的 `common.ensure_server()` 会在目标端口未监听时，自动以子进程方式在后台拉起对应服务，仅用于本机练习。Reverse 靶机不是网络服务，是每次直接以子进程调用的本地程序（`python3 targets/reverse/crackme.py <password>`），不涉及端口、不需要预先拉起。

**注意**：Web/Crypto 这两个后台靶机进程会一直运行、不会随 VSCode 关闭自动退出（`ensure_server()` 用 `start_new_session=True` 拉起，是为了不让某次 solve 脚本中断时带死其他脚本还在依赖的共享靶机），不用的时候执行 `npm run stop-targets` 手动停掉即可（只是本地回环地址上的两个练习服务，不用担心暴露风险，纯粹是手动清理的问题）。

## 目录结构

```
ctf-copilot-vscode/
├── package.json          插件清单
├── src/                   插件宿主源码（TypeScript）
├── webview-ui/            侧边栏 Webview 前端（React + Vite + React Flow + Zustand）
├── mock/                  Mock 状态机数据（Web / Crypto / Reverse 三套场景，含分支/汇合结构）
├── solve/                 终端调用的真实攻击/分析脚本（含至少一条会失败的备选路线）
├── targets/               本地漏洞靶机（仅监听 127.0.0.1，按需自动拉起）
├── media/                 图标 + 打包后的 webview 静态资源（构建产物）
└── docs/report.md         开发过程报告
```

## 安装与构建

需要 Node.js 18+。

```bash
# 1. 安装插件宿主依赖
npm install

# 2. 一键构建（会自动进入 webview-ui 安装依赖并构建，再打包插件宿主）
npm run build
```

构建产物：
- `dist/extension.js` — esbuild 打包后的插件宿主入口
- `media/webview/` — vite 打包后的 Webview 前端静态资源

## 运行 / 调试

1. 用 VSCode 打开 `ctf-copilot-vscode/` 目录。
2. 按 `F5`（或运行「Run CTF Copilot Extension」调试配置），会自动执行 `npm run build` 并启动一个"扩展开发宿主"窗口。
3. 在新窗口左侧 Activity Bar 找到 **CTF Copilot** 图标，点击打开侧边栏"攻击树"视图。

## 使用说明（完整交互闭环）

1. 侧边栏展示当前场景（Web / Crypto / Reverse，可下拉切换）的攻击树，节点按状态着色：
   - 灰色 `PENDING` 未开始 / 蓝色 `READY` 可开始 / 黄色 `IN_PROGRESS` 待审核 / 绿色 `MET` 已完成 / 红色 `FAILED` 失败
2. 点击一个 `READY` 状态的节点：
   - 状态变为 `IN_PROGRESS`
   - 主编辑区自动打开该节点的 `payload_code`（虚拟文档）
3. 在编辑区直接修改 payload 内容。
4. 在侧边栏节点详情卡片点击「确认接管并继续」：
   - 插件宿主读取当前编辑区文本，写回节点状态机
   - 该节点变为 `MET`（绿色），其后继节点若前置条件全部满足则变为 `READY`（蓝色）
5. 点击「运行终端」：会打开一个真实 VSCode 终端执行该节点绑定的命令（`solve/*.py`），脚本会按需自动拉起本地靶机并发出真实请求，侧边栏底部的终端输出面板也会同步打印捕获到的真实输出。
6. 攻击树不是一条直线：部分节点之后会分出两条可尝试的路线（比如 Web 场景里"SQL 注入"和"弱口令爆破"，Crypto 场景里"Hamming 距离统计分析"和"直接盲猜常见密钥长度"，Reverse 场景里"静态分析还原公式"和"常见弱口令字典硬撞"）。运行终端后如果发现这条路线走不通或结果可疑，节点详情面板会出现一条橙色「提示」文案，指向应该切换过去的兄弟路线；可以点击「标记失败」进入 `FAILED`，再点击「重试」，或者直接改点旁边另一条路线的节点。两条路线中任意一条被确认 `MET`，后面汇合的步骤就会解锁为 `READY`。
7. 「导出 Writeup」：遍历所有 `MET` 节点，在新编辑区生成 Markdown 解题报告。
8. 「重置状态」：重新从 mock JSON 加载当前场景的初始状态。

## 命令面板

- `CTF Copilot: 重置状态`
- `CTF Copilot: 导出 Writeup`
- `CTF Copilot: 切换到 Web 场景`
- `CTF Copilot: 切换到 Crypto 场景`
- `CTF Copilot: 切换到 Reverse 场景`

## 开发命令

| 命令 | 说明 |
| - | - |
| `npm run build` | 构建 webview + 插件宿主（发布前也会自动执行） |
| `npm run build:ext` | 仅用 esbuild 打包插件宿主 |
| `npm run build:webview` | 仅构建 webview-ui（Vite） |
| `npm run typecheck` | 对 `src/` 做 TypeScript 类型检查（不产出文件） |
| `npm test` | 回归测试（共 32 条断言）：状态机分支/汇合逻辑 + mock 数据图结构完整性（`test/run.js`）+ 插件宿主消息路由（`test/test_controller.js`，用手写 vscode mock 跑一遍 `controller.ts` 的完整消息序列，含三套场景切换）+ 全部 `solve/*.py` 端到端真实打靶（`test/test_solve.py`）+ 靶机停止脚本的集成验证（`test/test_stop_targets.py`，跑完后会顺手把测试过程中拉起的后台靶机停掉） |
| `npm run stop-targets` | 停掉后台运行的 Web/Crypto 本地靶机进程（它们不会随 VSCode 关闭自动退出，见上文"本地靶机"一节） |
| `cd webview-ui && npm run dev` | 独立在浏览器中调试 Webview UI（脱离 VSCode，便于快速改样式） |

## 已知限制

本地无图形界面（Xvfb）环境下无法完整跑通 `F5` 的图形化扩展开发宿主冒烟测试；已通过 `tsc`/`esbuild`/`vite build` 三项静态构建校验，以及 `npm test`（状态机 + 消息路由 + 端到端 solve 脚本 + 靶机停止脚本共 32 条自动化断言）确保代码可编译、可打包、核心逻辑行为符合预期，实际图形交互流程建议在本地桌面 VSCode 中按上文步骤验证。
