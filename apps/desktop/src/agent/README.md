# agent — agent 进程（utilityProcess）

负责：用 Pi SDK 创建与 CLI 等价的 Xuegen 会话（隔离环境变量须在 import Pi 前设置；加载仓库 `skills/` 与存在时的 `~/.xuegen/skills/`；追加 `instructions.md`；只启用 MCP 与 tool-search，不加载 codemode；拒绝项目信任，等价 CLI `--no-approve`），把 Pi 事件转换成 `shared/` 定义的消息。

不负责：窗口、文件监听、界面状态。bash 子进程拿不到 `*_API_KEY` / `*_TOKEN` 等变量（`secret-env.ts` 在每个 bash 命令前 `unset` 它们，有沙盒和没沙盒都一样）。

模块：

- `environment.ts`：环境隔离与 `findRepoRoot()`（main 也 import 这一份，避免重复实现）；`stableRoot(home)` 把 `<home>/app` 指到当前安装根，让 Pi 写进系统提示的技能路径不随版本/安装位置变化。
- `session.ts`：`createXuegenSession()`、模型列举与查找、`skillPaths()`、`readInstructions(home)`、`listCommands()`（按 `disabledSkills` 过滤 `/` 菜单）。Pi 的**值**导入必须保持动态（`applyXuegenEnvironment()` 之后）；顶层 `import type` 会被擦除，不违反该约束。
- `start-gate.ts`：启动完成前收到的请求先排队，免得回一个空的「准备好了」。
- `resume-session.ts`：解析 `XUEGEN_RESUME_SESSION`（校验格式、角色与会话目录，读完从环境里删掉）。`start-session.ts`：启动时按它打开原会话和角色，打不开或没有就退回最近的会话。
- `role-skills.ts`：技能按角色加载的固定表（`ROLE_SKILLS`，总控 / 课程 / 领域 / 自由各一组；用户自装的技能不在此表、所有角色都加载），以及追加在 `instructions.md` 之后的一句角色说明 `rolePrompt(role)`。
- `skill-paths.ts`：建会话时决定加载哪些技能目录。`readDisabledSkills(home)` 只读 `desktop.json` 的 `disabledSkills`（文件缺/坏按「没有关掉的」算）；`enabledSkillDirs(root, disabled, keep?)` 列出 `root` 下含 `SKILL.md`、没被关掉且通过 `keep` 角色过滤的子目录。**关掉的技能不加载**（12-01 定），不只是不出现在 `/` 菜单。
- `event-mapper.ts`：纯函数 `mapPiEvent(state, event, nextId)`，把 Pi 事件映射为协议消息；工具调用归属到「最近一条助手消息」，因此 `message_end` 清空流式 id 后工具事件仍能定位；`auto_retry_start` / `auto_retry_end` 给失败的那条消息打 `retry` 标记（重试中／已恢复）。
- `history.ts`：纯函数 `historyFromEntries()` / `historyFromMessages()`；还原旧会话时，失败消息后面紧跟一条正常回答就标 `retry = "recovered"`，并按 `entryId` 把 `xuegen.lesson-asked` 读回用户消息的 `askedCardN` 和 `askId`（有记录的 `askId` 用它，旧条目用 `entryId`；同一条多行取最后一行，坏数据忽略）。
- `asked-card.ts`：每个会话（`Entry`）各一个记录器，按提问次序记下每轮发的 `askId` 和 `cardN`（没有 `cardN` 也占位；重试时标记保留 `askId`，即使没有 `cardN` 也写），收到该会话用户消息的 `message_end` 后在下个事件把分支上最后一条用户消息的 `entryId` 和票据的 `askId`、`cardN` 写成 `xuegen.lesson-asked` 自定义条目；后台会话也写，写失败不打断回答；停止 / 撤回清队列时从队尾拿掉同样个数。
- `index.ts`：只剩进程通信与会话驱动；保存最新快照，收到 `init` 时完整重发；`list-commands` 返回 `/` 菜单条目；`ready`/`state` 带当前会话 `role`（总控 / 课程 / 自由）与 `sessionId`。会话由会话池（`pool.ts`）管：切会话不打断正在回答的会话，最多 4 个同时回答，只转发当前会话的事件，`busy-sessions` 报正在回答的会话文件。
- `model-control.ts`：模型设置与刷新；纯函数 `pickModelForSession()` 选默认模型（不在可用列表里就用第一个），`fillMissingModels()` 给没有模型且没在回答的会话补选（`persist: false`，不改存着的默认模型）；`index.ts` 的 `reloadKeys` 刷新模型后调它补选，先发状态再发模型列表。
- `side-call-routing.ts`：把侧调用请求（答题、路线阅读、拆材料、画布讲课、提问、批改、连线、对照原书、找资料、补写学习记录与课程卡）分给 `side-calls.ts` / 各画布模块，`index.ts` 的 `handle` 先经它判断。
- `snapshot.ts`：纯函数 `sessionState()`，Pi 会话（可为 null）+ 外壳状态 → `SessionStatePayload`，不依赖 SDK 即可测。
- `session-request.ts`：`withSessionId()`（给每条发出的消息盖章）与 `isStaleRequest()`（判断请求是否属于当前会话）。
- `turn.ts`：`prompt` / `compact` / `abort` / `retract` 四条会话内请求的执行与错误上报；先做陈旧校验，不通过就回 `error`、不碰会话；撤回和带 `retryAskId` 的重试先退回最后一条提问之前（重试沿用原编号，失败未写进分支时把原话放回输入框）；撤回和重试各防连点。
- `rewind.ts`：退回最后一条提问之前；把画布摆放和提问之后的段落小问答、核对记录带到新分支。
- `turn-deps.ts`：把 `index.ts` 的会话、传输与转写缓存组装成 `TurnDeps`，含撤回/停止后同步缓存与重发 `history` 的接线。
- `exercise.ts`：答题栏的批改 / 提示 / 追问，一次单独的模型调用，不进会话。
- `guard/`：工具层权限拦截（路线阶段 2，见 `guard/README.md`）。`session.ts` 把它注册为第一个 extension；角色由 `new-session`/`open-session` 消息带来，缺省或恢复的会话从转录文件开头的开课标记与 `desktop.json` 映射推断，推不出按 `free`。阶段 4a 起，被放行的 `bash` 调用还把命令改写成沙盒包装形式（`sandbox/`），被沙盒拦下的 stderr 经 `tool_result` 补回原因。
- `sandbox/`：bash 命令的系统沙盒（阶段 4a，见 `sandbox/README.md`）。`session.ts` 在 macOS 上创建 runner 传给 guard；`XUEGEN_SANDBOX=off` 时整个不建。
- `tools/`：专用工具。`run-script.ts` 是共用的「在应用自己的 Node 里跑 `skills/` 脚本」子进程封装。`course-close-tool.ts` 的 `course_close`（阶段 3c）在 agent 进程里用 `ELECTRON_RUN_AS_NODE=1` 子进程调 `skills/course/course-close.mjs`，不经 bash；谁可用、收哪门课由 guard 判（`guard/README.md`「专用工具」）。`course-plan-tool.ts` 的 `course_plan`（阶段 4a）照同一模式调 `course-state.mjs` / `course-schedule.mjs` / `render-board.mjs`，只有总控会话能用。`calendar-write-tool.ts` 的 `calendar_write`（阶段 4a）调 `skills/calendar/calendar.mjs write`，任何会话都能记日历笔记（正文为空即删除）。
- `canvas-teach/`：画布讲课（见 `canvas-teach/README.md`）。`canvas-teach` 请求每张卡单独一次模型调用，程序把卡、连线和小节进度写进画布文件；同小节请求合并、全局最多 2 次模型调用。画布关了 `teach` 插件时 `prepare` 直接成功返回、不调模型、不改画布；`next` 不拦。
- `canvas/`：画布共用件（读原文、JSON/LaTeX 修复、文字规整、并发上限、连线卡、节点小工具）。
- `canvas-ask/`：画布提问（见 `canvas-ask/README.md`）；`canvas-grade/`：画布答「想一想」（见 `canvas-grade/README.md`）；`canvas-link/`：学根自己连线（见 `canvas-link/README.md`），新卡出来时单独问一次模型要不要连一条 `ai` 线，模块级排队一次只跑一个；画布关了 `link` 插件时不调模型、不写线；`canvas-find/`：画布「找资料」（见 `canvas-find/README.md`），接口与示例提供者（开发版读 `XUEGEN_FIND_SAMPLE`），不写画布、不开会话、不调模型；接 Exa 时新加 `exa.ts` 并在 `pickProvider` 按密钥选它。
- `canvas-finish/`：画布「学完了」的后台补写（见 `canvas-finish/README.md`）；`write` / `stop` / `status` 请求，单队列同一时间只跑一个，后台课程会话用 `SessionManager.inMemory` 不写会话文件，只装守卫、外来文字标记、`course_close`（补写模式：模型不能 `undo` / `shift`、stage 自动带 `--record`、只提交本条记录、讲课原文用材料拼），不装 `book_pages`（不翻原书、不读 `raw/` 和 `clippings/`、不联网；读了外来资料那一轮 `course_close` 仍被拒）；`stop` 停会话并清自己的暂存，成败都关会话、按 `--status` 判断是否真的写好并记运行日志。
- `canvas-course/`：把学过的概念页放到画布（见 `canvas-course/README.md`）；纯函数挑页、分组、摆位、补页，真实接线写画布文件、调 `addMaterial({ shelf })`、备份并记 `xuegen.placed`；不调模型。
- `sidebar-store.ts`：`wiki/canvases/sidebar.json` 的读写（锁 `.sidebar.lock`、临时文件替换、不许符号链接；坏了先改名成 `sidebar.bad-<时间>.json` 再写新的；每次改前重读最新文件再算再写，`replace` 发现别人改过就不写并返回「侧栏又有新改动，没撤回」）。
- `canvas/hydrate.ts`：`hydrateConcepts(vault, doc)` 读画布后把 concept 节点的 `text` 填成概念页正文（去 frontmatter、H1、`## Sources`、`## Related Concepts`，最多 6000 字），只在内存里，不写回文件。
- `smoke.ts`：集成冒烟，不发模型请求。

会话编号（`sessionId`）：agent 发出的每条消息都带它（`SessionStatePayload` 里也有），main 原样转发给 renderer。`prompt` / `abort` / `compact` / `retract` 四条「作用于当前会话」的请求可带目标 `sessionId`，与 agent 当前会话对不上即在 `turn.ts` 里丢弃并回 `error`（不碰会话），防止切换会话间隙的旧请求落到新会话上；不带编号照常执行。renderer 在收到 `ready` / `state` 时立即更新自己记的编号（不只靠 effect），所以切换会话后的第一条请求带的是新编号；收到的消息暂不按 `sessionId` 过滤，路由留给路线阶段 4 的多进程。
