# Mock 数据规范

## 文件

- `attack_tree.json` — Web 场景（登录绕过与后台访问）
- `attack_tree_crypto.json` — Crypto 场景（重复密钥异或破解）
- `attack_tree_reverse.json` — Reverse 场景（本地 crackme 口令校验）

三套文件结构完全一致，插件通过下拉框切换场景时只是切换加载的 JSON 文件。

## 顶层结构

```jsonc
{
  "challenge": {
    "id": "string，场景唯一标识",
    "title": "string，场景标题",
    "category": "Web | Crypto | Reverse | ...",
    "flag_format": "string，flag 格式提示",
    "goal": "string，本场景想演示/教会使用者什么，展示在插件顶部的场景横幅里",
    "difficulty": "入门 | 进阶 | 挑战",
    "estimated_minutes": "number，预计完成耗时（分钟），帮助使用者判断要不要现在开始",
    "skills": "string[]，本场景涉及的知识点标签，展示为横幅里的小标签"
  },
  "nodes": [ /* Node[] */ ]
}
```

## Node 字段

| 字段 | 类型 | 说明 |
| - | - | - |
| `node_id` | string | 节点唯一 id |
| `title` | string | 节点标题，展示在攻击树卡片上 |
| `status` | enum | 见下方状态枚举 |
| `node_type` | string | `Recon` / `Exploit` / `PostExploit` / `GetFlag` / `Lesson` |
| ~~`payload_code`~~ | string | 不写在 JSON 里，见下方"约定" |
| `expected_result` | string | 该步骤预期达成的结果，展示在节点详情 |
| `terminal_hint` | string | 终端区可执行的模拟命令 |
| `prerequisites` | string[] | 前置节点 id 列表 |
| `prerequisite_mode` | `"ALL"` \| `"ANY"`（可选，默认 `ALL`） | `ALL`：所有前置都 MET 才 READY；`ANY`：任一条替代路线 MET 即可 READY，用于攻击树里"多条路线汇合到同一步"的场景 |
| `next_nodes` | string[] | 后继节点 id 列表，可以指向多个节点形成分支（同一步之后有多条可尝试的路线） |
| `source_file`（可选） | string | 需要人工静态分析的目标源码相对路径（比如 Reverse 场景里的 `targets/reverse/crackme.py`）。设置了这个字段的节点，编辑区打开的是这份目标源码本身，而不是 `terminal_hint` 对应的 solve 脚本——这样人工才有真正读代码分析的机会，不会一上来就看到写好答案的脚本 |
| `hint` | string（可选） | 该节点走不通/结果存疑时给人工的提示文案，在节点详情面板里于 `FAILED`/`IN_PROGRESS` 状态下展示，通常用来指向应该切换过去的兄弟路线 |
| `why` | string（可选） | 该步骤在教学上想说明的道理（为什么这么做/为什么这条路线行不通），在节点详情面板里常驻展示，帮助使用者理解而不是照抄 payload |

`node_type: "Lesson"` 用于每套场景末尾的"收官课"节点（`step_4_defense_lesson`）：flag 到手之后，再走一步"如果我是开发者该怎么修"，把攻防串成闭环，而不是拿到 flag 就结束。它的 `terminal_hint` 指向 `solve/*_defense_tips.py`，只打印本地修复建议文本，不做任何真实攻击/网络操作。

`terminal_hint` 里的命令现在会真实执行 `solve/*.py` 脚本——它们会按需自动拉起 `targets/` 下仅监听 127.0.0.1 的本地漏洞靶机（SQLi 登录页 / XOR 密文文件服务器），发出真实的本地 HTTP 请求并返回真实结果；Reverse 场景则是真实以子进程调用本地 `targets/reverse/crackme.py`（不涉及网络端口）。不再是提前写好的固定文本。部分节点（如弱口令爆破、盲猜密钥长度、常见口令字典硬撞）设计成大概率会真实失败或给出误导性结果，用来演示攻击树里"走不通/需要人工判断切换路线"的分支，而不是一条直线流水线。

Web/Crypto 两个场景对应的靶机不是等到人工点开第一个节点执行"运行终端"才临时拉起：插件启动加载默认场景、以及每次切换场景（`SWITCH_SCENARIO`）时，`src/targetServers.ts` 就会立刻预热对应端口的靶机进程（复用 `targets/common.py` 的 `ensure_server`），失败了也不影响正确性，因为每个 `solve/*.py` 脚本自己执行时仍会再兜底调用一次。Reverse 场景没有端口靶机，不做这个预热。

## 状态枚举

| status | 含义 | 颜色 |
| - | - | - |
| `PENDING` | 未开始，前置未满足 | 灰色 `#888` |
| `READY` | 前置已满足，可开始 | 蓝色 `#3b82f6` |
| `IN_PROGRESS` | AI 已给出建议，等待人工审核 | 黄色 `#f59e0b` |
| `MET` | 人工确认完成 | 绿色 `#22c55e` |
| `FAILED` | 尝试失败，可重试回到 IN_PROGRESS | 红色 `#ef4444` |

## 约定

- JSON 文件本身只是**初始状态**的快照；运行期间的权威状态由宿主进程 `stateMachine.ts` 在内存中维护，不会回写磁盘 JSON（每次重置命令会重新从 JSON 加载）。
- `payload_code` 不是写死在 JSON 里的摘要文本：`loadAttackTree`（`src/mockProvider.ts`）加载时会解析每个节点的 `terminal_hint`，找到它指向的 `solve/*.py` 脚本，把该脚本的真实源码读进来填进 `payload_code`。这样点击节点在编辑区看到的代码，和点"运行终端"实际执行的是同一份东西，不会出现两者对不上的情况。
- 用户编辑的内容只有在点击"确认接管并继续"（`CONFIRM_TAKEOVER`）后才会写回内存节点，磁盘 mock 文件不变。
- 点击"运行终端"（`RUN_TERMINAL`）时，如果该节点没有 `source_file`（编辑区打开的就是 `terminal_hint` 要执行的那个 solve 脚本本身），会先把编辑区当前内容写回对应的 `solve/*.py` 文件，再真实执行——这样改完代码点运行，跑的就是改过的版本，而不是磁盘上的旧文件。有 `source_file` 的节点（编辑区展示的是只读分析目标，不是可执行脚本）不做这个回写，`RUN_TERMINAL` 始终运行原始 `terminal_hint` 脚本。
