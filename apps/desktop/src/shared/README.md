# shared — 共享消息协议

三个进程共用的唯一类型定义：渲染 ↔ 主进程 ↔ agent 的请求、事件、错误。

规则：消息类型只在这里定义；新增消息先在这里加，再在两端实现。

同时导出：

- `IPC_CHANNEL` / `SETTINGS_CHANNEL` / `DATA_CHANNEL`：Electron IPC 通道名（main 与 preload 共用，不手写字符串）。
- `isHostToAgentMessage()`：渲染进程 → 主进程请求的运行时类型守卫。
- `DesktopSettings` / `DEFAULT_DESKTOP_SETTINGS` / `isDesktopSettings()` / `normalizeDesktopSettings()`：界面设置的类型、默认值与校验（主进程与渲染进程共用），含 `bodyFont`、`disabledSkills`、`courseStartedOn`。
- `CommandInfo`：`/` 菜单的技能条目。
- `lesson-asked.ts`：会话自定义条目 `xuegen.lesson-asked` 的类型名常量与读取函数 `lessonAskedFrom()`（数据为 `{ entryId, askId, cardN }`，`askId` 是非空白字符串才带上，旧行可只有 `{ entryId, cardN }`，坏数据返回 `null`）。
- `assertNever()`：联合类型穷尽检查。
- `busy-sessions.ts`：`busy-sessions` 事件（会话池里正在回答的会话文件列表，`{ sessionFiles }`）的类型与 `isBusySessionsEvent()` 守卫（#178）。
- `session-trash.ts`：会话回收站的请求与返回类型（`sessions.trash` / `trashList` / `restore`）与 `isSessionTrashRequest()` 守卫（#175）。
- `canvas-doc.ts` / `canvas-doc-types.ts` / `canvas-doc-patch.ts` / `canvas-guard.ts`：画布文件格式、`rest` 保留、补丁与请求守卫；文档 `xuegen.worked` 是可选的「真的学过或改过」时间（空字符串表示还没学过、没改过；没有这个字段时列表用 `updated`），界面补丁不能带 `worked`，只由 `applyCanvasPatch` 按改动算；补丁 `quiet: true` 不写进文件，补高度、因高度推开别的卡时不算真的改动，`worked` 不动（老文件没有 `worked` 时记改之前的 `updated`），`updated` 照旧变（#678）。
- `canvas-types.ts`：画布类型登记表 `CANVAS_TYPES`（`note` 画布笔记「空白画布，自己写」、`book` 书籍学习「放一本书，学根跟着讲」的 id、名字、一句说明与 `pluginDefault(id)`：`note` 对任何插件都给 `false`、`book` 对任何插件都给 `true`，按规则算不逐个列插件名）、`isCanvasType()`、`canvasTypeOf({ type, home, hasMaterial })`（存了类型用存的；没存时 `home` 是 `true` 或放过资料算 `book`，否则 `note`）。
- `plugins.ts`：画布插件登记表（`PLUGINS`：`course` / `teach` / `ask` / `link` / `find` 的 id、surface、名称、说明与 `defaultOn`）、`canvasPluginOn({ plugins?, home?, type? }, id)`（用户拨过的 → 存着的 `type` 默认 → 没有 `type` 时老默认：课程进度看 `home`，其余看 `defaultOn`；推出来的类型不参与）、`allCanvasPluginsOff()`（按 `PLUGINS` 算出的全关对象）、`clearCanvasPlugins()`（#571、#623、#700、#613）；纯数据与纯函数，供画布和以后的学桌共用。
- `canvas-teach.ts` / `canvas-teach-placement.ts` / `canvas-placement.ts`：画布讲课的请求/回复类型与守卫、卡片节点与小节进度类型、卡片摆位与找空位纯函数（#571）。
- `canvas-ask.ts` / `canvas-answer-placement.ts` / `canvas-answer-chain.ts`：画布提问与答题的请求/回复类型与守卫、回答卡节点与字段校验、回答卡摆位与追问整串取最下面一张的纯函数（#571）。
- `canvas-card-push.ts`：卡片变高与回答卡摆位共用的推列纯函数：同列（左边线 ± 8px）里会被压到的讲解卡 / 回答卡 / 笔记 / 链接依次往下推并保持原间距，拖过和资料卡不动。
- `canvas-link.ts`：学根自己连线的请求 / 回复类型与守卫（`canvas-link` / `canvas-link-reply`），标签、理由、每节上限、上下文上限和 `ai` 连线颜色常量（#571）。
- `canvas-find.ts`：画布「找资料」的请求 / 回复类型与守卫（`canvas-find` / `canvas-find-reply`），条目上限、理由字数上限和 `cleanFindItems()` 清洗（丢掉没标题、网址不合法、不能加又没有链接的条目，去重，截到 3 份，`why` 截到 60 字；#571）。
- `canvas-concept.ts`：概念卡节点类型与守卫（`kind: "concept"`、`type: "file"`、`file` / `xuegen.path` 只在 `wiki/knowledge/concepts/` 下的 `.md`，宽 480、收起高 260），`isCardKind()` / `isCardNode()` 统一认得 `card` / `answer` / `concept`，以及 `parsePagesLabel()`、`conceptBodyFromMarkdown()`（#571）。
- `canvas-course.ts`：`canvas.fromCourse` / `canvas.fromCoursePreview` / `canvas.openSubject` / `canvas.startLesson` 请求、结果类型与守卫；`lesson-sections.ts`：`sectionsForLesson()` 与 `overlappingSources()`，按书的目录和课次分段页码找出一节课覆盖的书里小节，科目页和画布「学这节」共用（#571、#623）。
- `sidebar-layout.ts`（拆出 `sidebar-layout-core.ts` / `sidebar-layout-ops.ts` / `sidebar-layout-groups.ts` / `sidebar-layout-guard.ts`）：侧栏顺序文件 `sidebar.json` 的纯函数：`SidebarLayout`（`version: 1`、`pins`、`areas`、`loose`、可选 `hint: "done"`、可选 `trashed: [{ key: "subject:<id>", at }]`、不认识的字段留在 `rest`）、`isSubjectTrashed()` / `trashedSubjects()`（回收站页列还在的科目，带名字和时间）、`trashItem()` / `restoreItem()`（只收 `subject:` 键，键仍留在原位，恢复回去；已经在回收站里的不会被 `seed` / `insert` 再插，`suggestAreas` / `applySuggestion` 不收）、`normalizeSidebarLayout()`（「领域 + `loose`」里一项只留第一处，`pins` 另外算，`pins` 里别处没有的补到 `loose` 最前）、`parseSidebarLayout()`（坏了返回原因不抛）、`serializeSidebarLayout()`、`layoutAnchorOf()`（科目没了画布还在时用原科目的位置，`applyLayout` 和 `groupSidebar` 共用）、`applyLayout()`（按文件顺序排，文件里有现在没有的跳过但保留，新项放最前面）、`seedLayout()` / `insertNew()`（只算新内容不写，可传入已经归了科目的课，跳过对应 `course:` 键）、领域和置顶操作 `createArea()`（建过写 `hint: "done"`）/ `renameArea()`（去首尾空白，空的不改，最长 40 字）/ `deleteArea()`（里面的按原顺序放到 `loose` 最前，对话也留着）/ `moveArea()` / `moveItem()` / `pinItem()` / `unpinItem()` / `applySuggestion()`（和已有领域重名时并进那个领域，写 `hint: "done"`）/ `dismissHint()` / `importFolders()`（旧自建文件夹搬成同名领域，`id` 沿用，文件变 `chat:<文件名>`，同一条对话留第一处，空文件夹也搬，已有同 `id` 跳过，不写 `hint`）/ `applySidebarLayoutOp()`、`groupSidebar()`（置顶只在 `pins`，领域的 `today` / `waiting` / `busy` 不含置顶的）、`suggestAreas()`（层名去掉开头单个字母和空格，同名合一组，只收 `loose` 里的科目，没有层的、画布笔记不收；不足两个科目、`hint` 是 `done` 返回空）、`sameSidebarLayout()`；`isSidebarRequest()` 守卫 `sidebar.read` / `sidebar.update` 的 `seed`、`insert`、`replace` 和上面每一种操作，逐种校验，多余字段拒绝；`SidebarUpdateResult` 另带 `previous`（锁里读到的改之前布局），撤销的 `replace` 用它当 `next`；主进程写文件在 `agent/sidebar-store.ts`、`main/data/sidebar.ts`（#678）。
- `canvas-home.ts`：`pickSubjectHomeCanvas()` 从画布列表（或 agent 的 `CanvasEntry`）里选一科的科目画布：只看 `home: true` 且 `subject` 对的，坏文件不参与，取 `created` 最早、再按 id；agent 的 `canvas.openSubject` 和界面共用这一处规则（#623）。
- `book-pages.ts`：`toPdfRange()` / `toPrintedRange()` / `pagesLabel()`，书内页码与 PDF 页码按 `page_offset` 换算并写给人看的页码；`section-body.ts`：`isBodySection()` 只看标题判断是不是正文小节；`section-number.ts`：`labelNumber()` / `extractSectionNumber()`，从目录标签和资料小节标题取小节号（#623）。
- `learning-flow/flow.ts`：学习流程数据（`flow.json`）的类型、`parseFlow()` 校验与 `LEARNING_FLOW`（#570）；文档站的技能地图和学习框架页读同一份数据。

`data-protocol.ts`：数据通道（`DATA_CHANNEL`）的请求/响应类型；`isDataRequest()` 守卫拆在 `data-guards.ts`（文件行数上限），由这里 re-export。请求按 `kind` 判别（`courses.list`、`reading.*`、`cards.*`、`anki.status`、`calendar.*`、`skills.*`、`check.*`、`prefs.*`、`course.stop/resume`），响应是 `{ok:true,data} | {ok:false,error,code}`。含学习周期的 cycle.day / cycle.month（CycleDay、CycleMonth）。
