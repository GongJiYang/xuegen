---
order: 100
---

# 会话与侧栏

> 本页对应功能清单「会话与标签页」一组；核对于 2026-12-08，代码提交 19bb1fb。

这一组是「同时开着好几个会话时怎么找回来」。v0.22.0 起标题栏的页签条已经撤掉，改由左侧侧栏接管：科目、没连上科目的课程和画布按领域分组（置顶 → 各领域 → 未归类），以前的上课对话和书的对话收在每一项的「⋯ → 以前的对话 N」里，往日总控沉底，搜索在侧栏顶上，书名、问课、总控也都从这里进。标题栏中间只留当前页名，点它仍是会话列表。

## 侧栏找会话

**在哪、怎么用**：Bear 左侧侧栏（`navStrings.label`「导航」）分成左边一条窄图标栏（`sidebar-rail.tsx`，宽 52）和右边一块面板（`.bear-side-panel`，宽 248；展开时整列 308）。窄栏从上到下是学根头像、「总控 / 计划本 / 地图 / 书房 / 每日必做」（`navStrings.today`、`planbook`、`map`、`shelf`、`routine`）、收起时的搜索图标、收起时的「画布」图标、收起时的置顶块和领域块（置顶一项一块，下面每个领域一块，里面没有东西的不出现，未归类写「…」）、空白撑开、「技能与设置」（`navStrings.skills`）；展开时不留空着的那一格，所以五个入口位置不变。按钮只有图标，鼠标停上去或键盘走到时在右边出名字，名字后面接角标数字，例如「总控 · 0 / 4 项」「书房 · 3 本在读」，学根在总控里等你答时写「等你答」并带一个点，当前页带 `aria-current="page"`（`apps/desktop/src/renderer/skins/bear/sidebar-rail.tsx`、`sidebar-item.tsx`）。右边面板顶上是一整行「搜索」，⌘K / Ctrl+K 开合（`navStrings.searchRow`；`apps/desktop/src/renderer/core/nav/use-sidebar-search.ts`）；下面只有一个「画布」标题和一个「＋」（`navStrings.create`「新建」），点开画布笔记、书籍学习两项，再一条分隔线加「领域」（把同一类的放在一起）：画布笔记新建一张 `type: "note"` 的画布并打开、在侧栏那一行直接改名（空着回车或点别处留「没有标题的画布」，画布不抢焦点），书籍学习在目标领域最上面出输入框（占位「想学什么，比如 操作系统」），回车新建科目、Esc 取消（和总控空库卡同一份 `useCreateSubject`）；点「领域」在最后一个领域后面行内起名（占位「领域名，比如 数学」）。再往下是分组的列表：「置顶」（有才出现）、各个领域、「未归类」（空了不出现），领域行高 30，有叠层图标、收起 / 展开、更多、在这里新建，置顶 / 未归类用 12px `--soft` 且不能改名、删或拖；领域里的项缩进 10px，行还是原来的 34px 高；最下面是「往日总控」「其他」「回收站」和周期那一行。旧的自建文件夹在列表和顺序读到后搬成同名领域（本机旧键改名为 `xuegen.sidebar.folders.imported` 留着）。收起 / 展开用 ⌘B 或左上角 ◧（`apps/desktop/src/renderer/core/nav/use-sidebar-collapsed.ts`）。收起时右边面板不显示，窄栏里的方块写前两个字（`railTileText`：去掉空白按用户看到的字取前两个，表情和附加符号算一个，名字空写「…」）；置顶块点了直接打开，底色照类型；领域块用中性底色，`aria-label` 写「<领域名>，N 项」并念出今天有课、待答，里面有正在看的那一项时选中但不写 `aria-current`（全侧栏最多一处）；今天有课、待答和单项块同一套点和位置，置顶项不算进领域块；悬停提示写全名。点领域块在旁边弹出里面的列表（宽 248、自己滚、不改窄栏宽度）：点一项打开它并关掉列表、窄栏不展开，点「待答」打开那条对话，每项和展开时的 `SidebarListRow` 一样（不能拖），「⋯」照常能用，改名在原地改、Esc 只取消改名，移走或删掉最后一项列表自己关；回车、空格打开，焦点进正在看的那一项或第一项，上下键走，Esc 关焦点回块上，点外面、按 ⌘B 展开侧栏或同一时间点别的领域也会关掉，开着列表不出悬停提示。窗口不到 1400 宽时，展开的侧栏浮在上面（宽 320），点旁边或按 Esc 收回；菜单从面板里浮出来，点菜单不会把侧栏收掉。

**会发生什么**：列表数据全来自 `core/nav/canvas-list.ts`（`buildCanvasList` / `selectedEntryKey` / `filterCanvasList` / `agoLabel`）。每行高 34，前面 26×26 圆角 7 的图标底块（画布笔记 `--gray-4` + `--rule` 边、`--ink` 图标；书籍学习 `--accent-3`、`--accent-11` 图标；对话项是对话气泡），名字单行省略；右边依次是领域名小标签（置顶和搜索时）、「待答」标签、在忙的点、今天有课的蓝点、多久以前（12px `--soft`）；鼠标停上去或焦点在行内时「多久以前」换成「⋯」，宽度不跳；坏文件写「打不开」。选中行是 `--side-row-on` 底加 `--shadow-1`，带 `aria-current="page"`，全侧栏最多一个。点一行按 `entry.open`：画布打开那张画布；科目走现有的 `onOpenSubject`（回到上次离开的地方；画布右上角「科目资料」进科目页）；课程有今天 / 下一节时和点原来课程那一行一样（`todayRows[0]`），只有对话时打开最新一条，`none` 不动作。「待答」是单独的按钮（读屏名字 `askStrings.waitingDot`），点了直接打开那条对话，不打开画布。右键、菜单键、Shift+F10 和「⋯」打开同一份菜单（内容只写一份，领域名右键也一样；输入框里右键仍是系统菜单；同时只开一个），浮在列表上、不在列表 DOM 里，键盘能开、上下选、Esc 关，关了焦点回「⋯」：三组按顺序排，没有内容的组连分隔线不出现——科目资料、以前的对话 N ｜ 置顶 / 取消置顶、移到领域…（子菜单列出全部领域和「未归类」，当前打勾）、改名、换成书籍学习或画布笔记 ｜ 移到回收站（`--danger`）；科目和画布笔记有改名、移到回收站，课程和对话按各自没有的不出现，坏文件没有换用法。领域上的「⋯」是「改名」「上移」「下移」（到头不出现）、分隔线和「删掉领域（里面的留着）」。「以前的对话 N」子菜单列出这一项全部对话（最高 360、自己滚），一行写课次、日期、主题或标题，书的对话前面有书图标，待答和在忙照样标出来，正在看的那条打勾；没课号的写日期和标题，标题是「开今天的课」「接着上次」时换成科目名，悬停仍显示原来的标题；点哪条开哪条，点更早的课次只是看旧会话，不会把今天的课顶掉（`use-course-session-file.ts` 的 `isOldSession`、`session-freshness.ts:54`；#500）。改名在行内变输入框，回车或失焦保存、Esc 取消，输入法回车不算，输入框不带图标；科目也能改名（菜单和 F2，空的和没改不发请求，保存后马上显示，提示带撤销，失败退回并写原因，正在改的同一科不能再改），改完各处跟着变。系统开了「减少动态效果」时呼吸点不闪（`skin.css` 的 `prefers-reduced-motion` 规则）。没有排期的课、没科目的课（`course:<slug>`）仍是一行，有今天 / 下一节时标题接上课次，点了走旧的上课；它算哪一节和画布顶上那一行是同一处（`core/board/current-lesson.ts`）：画布列表里这科选中的科目画布（`pickSubjectHomeCanvas`）的 `learning` 是这门课、那节还没学完（学没学完只看课程页同一份完成记录：`course.today` 的 `doneLessons`，旧数据没有这个字段时看 `course.today` 里的课次完成标记，`lessonDoneOf`）→ 这一行写这一节，点了打开科目画布、不开旧的上课（和点科目名同一条 `useSubjectCanvas` 的 `open`，会先作废还没回来的别科请求），蓝点只看今天有没有排着还没学的课（不因为在学就亮）；否则今天这门课有正在上的会话（`settings.courseSessions`）而且那一节还没学完 → 显示那一节（课次从 `courseLessonSessions` 反查）；那一节学完了，或今天还没开过，这一行和原来一样。点「今天」「明天」那一行开的就是这一行写的那一节；「在学」那一行点开的是画布。今天没排这门课、明天有课时这一行写「明天 Dn 主题」，只点开会话不算开课，点开场卡上的「开始上课」、学根开始回答（`busy`）才变「今天 Dn」，答完会话列表在每轮回答结束后重取（`apps/desktop/src/renderer/core/board/use-session-list.ts`），库里的文件变了（学根自己写、Obsidian、终端改）界面也会自动刷新。只读列表，不写库、不调模型。这一行的课次与主题来自同一条「今天这节 / 下一节」（`course.today`，即 `skills/course/course-today.mjs` 的 `lessonToday`），正在学、正在上的那一节排在那之前；今天排的那节学完了就写「今天上完 Dn · 下一节 Dm 日期」，这门课没有排期表就写「没有排期」，停用的课不出现；同一科目下有两门课时各占一行（`apps/desktop/src/renderer/core/nav/folder-today.ts`、`core/board/course-today.ts`）。

**规则与限制**：
- **排序**：顺序固定按 `<库>/wiki/canvases/sidebar.json`（`core/nav/canvas-list.ts` 的 `applyLayout`，读写见[画布 · 侧栏按领域分组](/canvas#侧栏按领域分组)），点开、学习、改画布、时间变了都不改顺序；没有顺序文件时按原来那套（今天有课的在前、最近用过的在前、名字）排一次就固定住；置顶自己钉，取消置顶回原位，各领域顺序自己拖，删除领域里面的移到未归类；往日总控和「其他」沉底（`core/nav/folders.ts`）。全部列出，不再有「更多 N 张」。
- **接着上课时记着的文件打不开**：不会把 `courseSessions` 改成空白新会话，而是在新打开的会话里重新出开场卡并暂存开场提示词；点「开始上课」发出去之后才把新会话文件记回 `courseSessions`（`use-course-sessions.ts` 的 `switchOnly` / `use-pending-course-file.ts`）。
- **每天一个总控会话**：今天的总控不放进列表（它就是当前页）；第二天开新的，旧的按日期进「往日总控」（`folders.ts`，另见下方「每天一个总控会话」）。
- **问这门课进「其他」**：「问这门课」的会话不单独建文件夹，统一进「其他」（`folders.ts`）。
- **搜索**：用 `filterCanvasList`，搜的时候不分组平铺，每项右边写领域名，按名字对上的留下；对话标题对上的，把那几条列在这一项下面，点了直接打开；清空后回到原样，收起的还是收起的；往日总控、其他照旧按标题搜（`filterFolders`）；都没有时写「没有找到」。不搜正文。
- **多会话同时回答**：学根能同时答几个会话，最多 4 个（`MAX_STREAMING`，`apps/desktop/src/agent/pool.ts:8`）；切走不打断、不弹框，正在答的会话在侧栏行上亮呼吸点，收在「以前的对话 N」里的那条在菜单里也亮（`apps/desktop/src/renderer/core/chat/use-busy-sessions.ts`）。开满 4 个还发，会提示「已有 4 个会话在回答，等一个答完再发。」（`apps/desktop/src/agent/index.ts:173-181`）。
- **页签快捷键失效**：⌃Tab / ⌘0 还绑在旧的页签视图上，但侧栏模式收到的 `tabs` 恒为 `null`，按了不会有反应（`apps/desktop/src/renderer/skins/bear/shell.tsx:170`、`apps/desktop/src/renderer/skins/bear/use-tab-shortcuts.ts:12`）。⌘1–⌘5 仍是「课程与计划」抽屉里五个工具的快捷键（`shell.tsx:152-166`）。

**背后是谁**：侧栏 [bear/sidebar.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/sidebar.tsx)、[bear/sidebar-areas.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/sidebar-areas.tsx)、[bear/sidebar-area-head.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/sidebar-area-head.tsx)、[bear/sidebar-list.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/sidebar-list.tsx)、[bear/sidebar-list-row.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/sidebar-list-row.tsx)、[bear/sidebar-list-menu.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/sidebar-list-menu.tsx)、[bear/sidebar-new-menu.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/sidebar-new-menu.tsx)、[bear/sidebar-rail.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/sidebar-rail.tsx)、[bear/sidebar-rail-area.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/sidebar-rail-area.tsx)、[bear/sidebar-folders.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/sidebar-folders.tsx)、[bear/sidebar-session-row.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/sidebar-session-row.tsx)；数据 [core/nav/canvas-list.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/nav/canvas-list.ts)、分组与排序 [core/nav/folders.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/nav/folders.ts)；文案 [core/nav/strings.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/nav/strings.ts)。
**相关**：[标题栏的会话列表](#标题栏的会话列表) · [每天一个总控会话](#每天一个总控会话) · [功能清单的「会话与标签页」一组](/FEATURES#会话与标签页) · [架构图](https://gongjiyang.github.io/xuegen/graph/)

## 标题栏的会话列表

**在哪、怎么用**：标题栏中间显示当前页名：今天、课程名、「问 · 科目名」或书的短名（`apps/desktop/src/renderer/App.tsx:287-296`；总控会话前带一个小机器人）。点它打开会话列表（`apps/desktop/src/renderer/skins/bear/shell.tsx:180-183`、`apps/desktop/src/renderer/skins/bear/sessions-popover.tsx:119-146`）。也能从 ⋯ 菜单「会话列表」（`strings.topBar.sessionList`）打开。弹层头行「会话」（`strings.sessions.title`）+「＋ 新会话」（`strings.sessions.newSession`）。
**会发生什么**：弹层里先「开一门课」（`strings.sessions.openCourse`）列出本周期还有课的课程，其余课程收进「其他课程 N 门」（`strings.sessions.otherCourses`）；再按天分组——「今天 · 11-17 周一」/「昨天 · …」/「MM-DD 周X」（`strings.sessions.today`/`yesterday`）——每组列「时间 · tag · 标题 · N 条」（`strings.sessions.count`）。读不到显示「读不到会话列表。」（`strings.sessions.failed`），一条没有显示「还没有会话。」（`strings.sessions.none`）。点一行打开那条会话。只读列表，不写库、不调模型。课程会话的课次与内容也会按 `courseLessonSessions` 反查（同一个会话记了两节写最后在讲的那节），D8 的会话写 D8，不都写默认那节（`apps/desktop/src/renderer/core/board/session-list.ts`、`session-tabs.ts`）。
**规则与限制**：
- 每个文件夹最多读 80 个 `.jsonl`，按文件名倒序（`apps/desktop/src/main/data/sessions.ts:22,93`）。
- 主列表除当前会话所在文件夹外，还会并入其他会话文件夹里当天开始的会话、认得出的课程会话（开课标记 / 今日要点）和设置里记住的课程会话文件，所以今天落盘的课一定看得到（`main/data/sessions.ts` 的 `listSessions`、`main/data/handler.ts` 的 `sessions.list`）。
- 标题按行推断：总控是「今日简报」，课程按课次，其余取第一条消息首行、最多 30 字、超出加「…」（`apps/desktop/src/renderer/core/board/session-list.ts:174-215`、`:63-64,85-88`）。认不出时用「自由提问」兜底（`strings.chat.freeSession`）。
- 行按开始时间倒序、按本地日分组合并（`session-list.ts:295-307`）；开始时间取自会话文件名的时间戳（`apps/desktop/src/main/data/sessions.ts:19`）。
- 点一行经 `guardSwitch`，打开时的角色由行推断：总控→control、课程→course、问答→只读 domain、书→book、其余→free（`session-list.ts:161-171`、`apps/desktop/src/renderer/core/board/use-session-list.ts:139-151`）。
- 列表在每次打开时重新拉一次，新开的会话才看得到（`use-session-list.ts:74-90`）。
- 「开一门课」只列没学完的课，本周期主课（`day.roles[slug] === "main"`）在前、导读（`aux`）在后，其余按标题排序（`apps/desktop/src/renderer/core/board/open-courses.ts:48-81`）。

**背后是谁**：界面 [bear/sessions-popover.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/sessions-popover.tsx)；纯函数 [core/board/session-list.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/board/session-list.ts)、[core/board/open-courses.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/board/open-courses.ts)；取数 [core/board/use-session-list.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/board/use-session-list.ts)；数据种类 `sessions.list`；脚本 [main/data/sessions.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/main/data/sessions.ts)。
**相关**：[其他位置的会话](#其他位置的会话) · [自由会话](#自由会话) · [功能清单的「会话与标签页」一组](/FEATURES#会话与标签页) · [架构图](https://gongjiyang.github.io/xuegen/graph/)

## 每天一个总控会话

**在哪、怎么用**：侧栏最上面的「总控」，或会话列表里 tag 为「总控」的行。标题是「总控 · {周期}」（`strings.control.title`）。
**会发生什么**：一天一个总控会话。第二天再进来时，昨天那个不再当今天的用，而是新开一个，并把脚本整理的「昨天的交接」（改了计划、还欠着的、你说过的偏好）作为第一段前言放进对话（`apps/desktop/src/renderer/core/board/use-control-session.ts:100-157`、`apps/desktop/src/renderer/core/board/use-handoff.ts`、`strings.control.handoffPrompt`）。旧的按日期归到「往日总控」，点进去还能翻。
**规则与限制**：第一次打开学根时接最近的会话；同一次打开期间后台自己断了或点「重新启动」回到刚才那个会话，没说过话、文件还没落盘也按原路径接着开（`main/agent-process.ts`、`agent/start-session.ts`）。记着的今天总控文件打不开时（例如开了总控还没说话就重启，文件还没落盘），新开的会话就当今天的总控记下，不会落到「自由提问」、计划本 / 书房也不会一直「正在读…」（`use-control-session.ts:153,182` `rememberOpenedControl`；#500）。学习日从凌晨 4 点算，熬夜的会话仍算前一天（`apps/desktop/src/renderer/core/board/control-day.ts:9,16-19`）；交接稿只在超过 600 字时截断（`control-day.ts:50-63`）。

**背后是谁**：[core/board/use-control-session.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/board/use-control-session.ts)、[core/board/control-day.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/board/control-day.ts)、[core/board/use-handoff.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/board/use-handoff.ts)；分组见 [core/nav/folders.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/nav/folders.ts:193-196)。
**相关**：[侧栏找会话](#侧栏找会话) · [功能清单的「会话与标签页」一组](/FEATURES#会话与标签页) · [架构图](https://gongjiyang.github.io/xuegen/graph/)

## 书的会话

**在哪、怎么用**：在书房打开一本书，或点今日卡上的「陪读 →」「写今天的要点」。一本书一个会话，一直复用；标题是书的短名（`apps/desktop/src/renderer/App.tsx:287-296`）。书的短名以书页当前的 `short` 为准，书页改名后列表跟着变；书页没了才用上次记下的名字（`apps/desktop/src/renderer/core/board/session-list.ts`、`use-session-list.ts`），输入框占位「问《书》…」（`bookStrings.placeholder`）。
**会发生什么**：右栏换成书面板，两个页签「分段」（有章节时显示「目录」）和「要点 n」（`apps/desktop/src/renderer/skins/bear/book-panel.tsx:1-8`、`apps/desktop/src/renderer/core/shelf-book/panel-strings.ts`）；点一段把「讲讲第 n 段…」填进输入框。回答只按这本书，每个要点后标书内页码，书里没有的明说是推断（`apps/desktop/src/renderer/core/shelf-book/strings.ts:4-5`）。
**规则与限制**：「陪读 →」「写今天的要点」都进这本书自己的会话，不另开一个（`apps/desktop/src/renderer/core/board/accompany.ts:1-28`、`apps/desktop/src/renderer/core/shelf-book/use-book-session.ts`）；写权限和自由会话一样，见下方表。

**背后是谁**：[core/shelf-book/use-book-session.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/shelf-book/use-book-session.ts)、[core/shelf-book/strings.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/shelf-book/strings.ts)；界面 [bear/book-panel.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/book-panel.tsx)。
**相关**：[侧栏找会话](#侧栏找会话) · [自由会话](#自由会话) · [功能清单的「会话与标签页」一组](/FEATURES#会话与标签页) · [架构图](https://gongjiyang.github.io/xuegen/graph/)

## 问这门课

**在哪、怎么用**：科目页「问这门课」页签，点「问这门课 →」（`apps/desktop/src/renderer/core/subject/strings.ts:3,34`）。
**会发生什么**：开一个这个科目的问答会话，标题「问 · 科目名」（`strings.domain.tabTitle`，`apps/desktop/src/renderer/core/strings.ts:533`）。顶上一行「只答这一科」+「按库里 N 个知识点回答；库外的会在开头说明。」（`apps/desktop/src/renderer/core/domain/ask-strings.ts`）。还没问过时列出本科目最近的三个问法（`apps/desktop/src/renderer/skins/bear/ask-intro.tsx`）。它只读，不改计划、不写库。

**背后是谁**：[core/domain/ask-strings.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/domain/ask-strings.ts)、[bear/ask-intro.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/ask-intro.tsx)；会话接线 [core/board/use-domain-session.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/board/use-domain-session.ts)；只读规则 [agent/guard/roles.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/agent/guard/roles.ts:304-305)。
**相关**：[自由会话](#自由会话) · [侧栏找会话](#侧栏找会话) · [功能清单的「会话与标签页」一组](/FEATURES#会话与标签页) · [架构图](https://gongjiyang.github.io/xuegen/graph/)

## 课程会话：开场卡与题目

**开场卡**：开一门课时，对话第一条位置出现一张卡：课程名、「上次学到这里：…」「这次从这里开始：…」「本周 n/m」，主按钮「开始上课」或「接着上次」（`apps/desktop/src/renderer/core/board/intro-strings.ts`、`apps/desktop/src/renderer/core/board/course-intro.ts`）。打开课程会话不再自动发消息：开场提示词先暂存，点按钮才发；直接打字也会把它带在第一句前面（`apps/desktop/src/renderer/core/board/use-course-sessions.ts:167-176,392-408`）。
**题目**：回答里的「检查理解」题，点「去回答」打开右侧学习栏的「检查理解 n/m」页签，一次答一题；作答在栏里完成，不进输入框（`apps/desktop/src/renderer/skins/bear/study-panel.tsx:82-98`、`apps/desktop/src/renderer/skins/bear/answer-panel.tsx:1-8`、`apps/desktop/src/renderer/core/exercise/strings.ts:3,22-23`）。

**相关**：[侧栏找会话](#侧栏找会话) · [功能清单的「检查理解题」](/FEATURES#对话区-所有会话共用) · [架构图](https://gongjiyang.github.io/xuegen/graph/)

## 其他位置的会话

**在哪、怎么用**：会话弹层底部的折叠条「其他位置的会话 · N 个」（`otherSessionsStrings.toggle`），点开按天分组列出。
**会发生什么**：这些是 `<数据根>/sessions/` 下、当前会话所在文件夹**以外**的其他会话文件夹里的 `.jsonl`（`apps/desktop/src/main/data/sessions.ts:149-201`）。每行末尾写「n 条 · {位置}」（`otherSessionsStrings.place`），位置是「主目录」（会话 cwd 是用户主目录时）或那个 cwd 的最后一段目录名（`:133-135`）。点一行和普通行一样打开，继续在那条记录里对话。
**规则与限制**：只在弹层打开时才去取这一块（`apps/desktop/src/renderer/core/board/use-session-list.ts:92-101`）；排除当前会话所在的文件夹，不是自己 `sessions/` 内的目录、空文件夹都跳过（`apps/desktop/src/main/data/sessions.ts:158,178,180`）；已经出现在主列表里的会话不重复列；每个文件夹同样最多 80 条（`:22,93`）；打开时的角色按行推断，认不出就按自由会话（`apps/desktop/src/renderer/core/board/session-list.ts:161-171`）。

**背后是谁**：界面 [bear/sessions-popover.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/sessions-popover.tsx)（`OtherSessions`）；视图 [core/other-sessions/view.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/other-sessions/view.ts)、[core/other-sessions/strings.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/other-sessions/strings.ts)；取数 [main/data/sessions.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/main/data/sessions.ts)（`listOtherSessions`）；数据种类 `sessions.others`。
**相关**：[标题栏的会话列表](#标题栏的会话列表) · [功能清单的「会话与标签页」一组](/FEATURES#会话与标签页) · [架构图](https://gongjiyang.github.io/xuegen/graph/)

## 回收站

**在哪、怎么用**：侧栏最下面「其他」下一行「回收站 · n」（`trashStrings.nav`，`apps/desktop/src/renderer/skins/bear/sidebar.tsx`），没有会话时只写「回收站」；点了打开回收站页（`apps/desktop/src/renderer/skins/bear/trash-page.tsx`）。每行是会话标题、「还剩 n 天」和「恢复」。
**会发生什么**：页面列出当前会话所在文件夹的回收站（`<数据根>/sessions/<目录>/.trash/`），按移入时间倒序；点「恢复」把会话文件搬回原位置（原文件还在就加 `-restored` 后缀），这一行消失，侧栏会话列表重新拉一次（`apps/desktop/src/renderer/core/nav/use-trash.ts`、`apps/desktop/src/main/data/session-trash.ts`）。一条都没有显示「回收站是空的」。
**规则与限制**：移到回收站只改文件名和位置，30 天后才真删（`session-trash.ts` 的 `TRASH_DAYS`）；恢复不了显示原因；课程会话移走不影响课程页和学习记录；「文章写好了」卡上的「移到回收站」就是这条路径（`apps/desktop/src/renderer/skins/bear/article-card.tsx`）。

**背后是谁**：界面 [bear/trash-page.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/trash-page.tsx)、侧栏行 [bear/sidebar.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/sidebar.tsx)；取数 [core/nav/use-trash.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/nav/use-trash.ts)；文案 [core/nav/trash-strings.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/nav/trash-strings.ts)；数据种类 `sessions.trashList` / `sessions.restore`；脚本 [main/data/session-trash.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/main/data/session-trash.ts)。
**相关**：[侧栏找会话](#侧栏找会话) · [标题栏的会话列表](#标题栏的会话列表) · [自由会话](#自由会话) · [功能清单的「会话与标签页」一组](/FEATURES#会话与标签页) · [架构图](https://gongjiyang.github.io/xuegen/graph/)

## 自由会话

**在哪、怎么用**：「＋ 新会话」（`strings.sessions.newSession`，在会话弹层头行）、⋯ 菜单的「新会话」（`strings.topBar.newSession`）、或输入 `/新会话`。打开后就是普通的对话栏，没有课程、不属于总控。
**会发生什么**：清空当前对话、发一条 `new-session`，开一个不属于任何课程的会话（`apps/desktop/src/renderer/core/chat/useChat.ts:222-228`）。标题栏认不出课程时用「自由提问」兜底（`strings.chat.freeSession`）。它发的消息照常调模型。
**规则与限制**：不同会话角色能写的库内位置不同：

| 会话种类 | 能写的库内位置 | 出处 |
|---|---|---|
| 自由会话 | 所有会话都能写的：`wiki/shelf`、`wiki/knowledge` 的 `flashcards`/`sources`/`synthesis`/`entities`、`wiki/log.md`、`wiki/index.md`；**再加** `wiki/knowledge`（概念页等知识页可直接写）。不能写 `wiki/cycles`、`wiki/subjects*`、`wiki/profile.md`、`wiki/courses*` | `apps/desktop/src/agent/guard/roles.ts:280-310` |
| 书的会话 | 和自由会话一样（`writeAllowed` 的 `free` 与 `book` 同一个分支）；只按这本书回答，要点标书内页码。不能碰计划类 | `roles.ts:306-310` |
| 课程会话 | 共享位置；再加 `wiki/subjects`（本科目页）；知识页与课程页只能经 `course_close` 收课写（「讲解偏好」只改这一节，由收课暂存校验） | `roles.ts:280-303,179-191`；`skills/course/close/rules.mjs:203` |
| 总控会话 | 共享位置；再加 `wiki/cycles`、`wiki/subjects*`、`wiki/profile.md`；课程页只经 `course_plan`；不直接写知识页 | `roles.ts:290-299,145-177` |
| 问答会话 | 只读，写工具一律拒 | `roles.ts:273,304-305` |

- `course_close` 只有课程会话能用（`roles.ts:179-191`），`course_plan` / `cycle_open` 只有总控能用（`roles.ts:145-177`）；日历笔记任何角色都只经 `calendar.mjs` / `calendar_write` 写，不用文件工具（`roles.ts:133-138`）。
- `wiki/reading` 和 `wiki/knowledge` 下的 `extracts` 子目录已经不在任何规则路径里（`apps/desktop/src/agent/guard/vault-paths.ts:81-108` 的 `rulePaths` 里没有这两项），写权限清单里也不再有它们。

**背后是谁**：开新会话 [core/chat/useChat.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/chat/useChat.ts)、[core/board/use-course-sessions.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/board/use-course-sessions.ts:386-392)；命令 [core/commands/run-command.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/commands/run-command.ts:43)；角色与写权限 [agent/guard/roles.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/agent/guard/roles.ts)、[agent/guard/vault-paths.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/agent/guard/vault-paths.ts)（`rulePaths`）。
**相关**：[标题栏的会话列表](#标题栏的会话列表) · [书的会话](#书的会话) · [功能清单的「会话与标签页」一组](/FEATURES#会话与标签页) · [架构图](https://gongjiyang.github.io/xuegen/graph/)

## 旧会话提示（「这是 X 的对话，只留着看」）

**在哪、怎么用**：打开任何一次今天以前创建的课程会话，对话栏顶部出一条通知，右侧「关闭」（`strings.chat.dismiss`）。Bear 写「这是 MM-DD 的「科目名」对话，只留着看。」（这一节已学完或认不出是哪一节）或「这是 MM-DD 的「科目名」对话，这节还没上完，可以在这里上完。」（这节还没学完），右边都是「去画布 →」（`strings.notice.staleCourseAction`）；点了打开这科画布，不开始讲课。课名用科目名；这门课没有科目时整条照旧：「这是 MM-DD 的「课程名」会话。」+「开今天的课 →」（`strings.notice.staleSession` / `staleSessionAction`）。别的皮肤保持原样。
**会发生什么**：点「去画布 →」打开这科画布，不开始讲课；没有科目时点「开今天的课 →」就在今天的新会话里开这一节课。点「关闭」只隐藏当前这一条通知，不切会话。这条通知只读，不写库、不调模型。
**规则与限制**：
- 只对**课程会话**触发：会话文件名的日期早于今天，且当前是课程（`activeCourse` 或会话角色是课程；`apps/desktop/src/renderer/core/board/session-freshness.ts`、`use-session-freshness.ts`）。不再要求是这门课记住的那个会话。自由、问答、总控、书的会话不触发；没有课程不提示。
- 日期来自会话文件名里的时间戳（`session-freshness.ts`），文案里只显示到 MM-DD；学没学完由 `lessonDoneOf` 看，认不出课次也按「只留着看」。
- 核心层在 `NoticeItem` 的 `staleCourse` 字段带上 `{ slug, day, lessonDone, subject }`，Bear 在 `bear-notices.tsx` 换文字和动作；别的皮肤用原文字和动作。
- 它与 60% 存档点的提示由同一个 hook 决定，同一时刻只出一条通知。

**背后是谁**：纯函数判定 [core/board/session-freshness.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/board/session-freshness.ts)；接线 [core/board/use-session-freshness.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/board/use-session-freshness.ts)；通知条 [bear/slots.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/slots.tsx)（`Notice`）、[bear/shell.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/shell.tsx:254-275)；数据来自 `courses.list` 与会话文件。
**相关**：[对话区 · 通知条](/chat#通知条) · [课程会话的开场卡与题目](#课程会话开场卡与题目) · [功能清单的「会话与标签页」一组](/FEATURES#会话与标签页) · [架构图](https://gongjiyang.github.io/xuegen/graph/)
