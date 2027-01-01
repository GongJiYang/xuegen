---
order: 20
---

# 总控（面板与今日卡）

> 本页对应功能清单「总控（面板各块）」一组的前 12 个功能；后 11 个见 [总控（动态与各块）](/control-blocks)。核对于 2026-12-04，代码提交 639f607。

这一组是总控会话里的那一整页面板和「今天」那张卡。左半是今天、本周 / 本月、知识点、总进度、书房、卡片，右半是动态和输入区；今日卡把今天要做的事按上课、阅读、每日必做列出来，每行右边是按钮或勾选框。

## 总控会话与一页面板

**在哪、怎么用**：侧栏「总控」、`/总控`（`strings.commands.control`）、会话列表里选「总控」，或今天页的「总控 →」（`strings.control.open`）。它不再按周期记，只认设置 `controlSessions` 里的 `control` 键；标题栏有周期时写「总控 · {周期} · 计划本」（`strings.control.title` + `strings.planbook.titleSuffix`），没有周期时写「总控」（`navStrings.today`）。
**会发生什么**：打开后左半是一整页面板：状态行，然后「今天」「本周 / 本月」「知识点」，下面「总进度 / 书房 / 卡片」三列（`apps/desktop/src/renderer/skins/bear/control-panel.tsx:146-262`）；右半是动态和输入区。面板数据都从本地数据通道读，打开页面不调模型；只有点按钮才发消息。标题栏「和总控聊 / 收起聊天」（`strings.planbook.chatShow`/`chatHide`）收起或展开右栏（`apps/desktop/src/renderer/skins/bear/shell.tsx:210-214`）。
**规则与限制**：
- 总控会话记在设置 `controlSessions` 的 `control` 键里，没有学习周期也能进；没开过就新建，已经就是这个会话时只把光标放回输入框。旧数据里别的键（`C1` 等）按文件名最新的一把认出当前总控，换新时连同换下的文件一起记进 `past-control:`，不丢会话（`apps/desktop/src/renderer/core/board/use-control-session.ts`）。
- 总控会话里没有「课程与计划」抽屉，⌘1–⌘5 不生效；面板上的「技能与设置 / 新卡片 / 打开书房 →」把对应工具开成弹框（`apps/desktop/src/renderer/skins/bear/shell.tsx:113-124`）。
- 面板数据来自 `cycle.overview`、`cycle.day`、`cycle.month`、`subjects.list`、`subject.create`、`shelf.list`、`cards.stats`、`anki.status` 等；每个 kind 在 `apps/desktop/src/main/data/handler.ts` 里分派到脚本，界面不直接写库（`apps/desktop/src/main/data/handler.ts:129-279`）。
- 总控里可以让学根查网页、搜论文：联网工具（`mcp__fetch__*`、`mcp__tavily__*`、`mcp__arxiv__*`）在总控、问答会话和自由会话里放行（`apps/desktop/src/agent/guard/web-tools.ts:3,13-15`）。要把论文收进书房，学根先问你一句再下载（`skills/reading/SKILL.md:59`）；课程会话和书的会话不联网。

**背后是谁**：界面 [bear/shell.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/shell.tsx)、[bear/control-panel.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/control-panel.tsx)；装配 [core/board/use-control-planbook.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/board/use-control-planbook.ts)、[core/board/use-control-session.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/board/use-control-session.ts)；数据种类 `cycle.overview`、`cycle.day`、`cycle.month`、`subjects.list`、`shelf.list`、`cards.stats`、`anki.status`。
**相关**：[状态行](#状态行六磁贴--两条链接) · [今日卡](#今日卡逐行事项--每行按钮--撤销) · [架构图](https://gongjiyang.github.io/xuegen/graph/)

## 从一个科目开始（还没有科目时）

**在哪、怎么用**：总控里，科目列表读完而且一门都没有时单独放这张卡，不套在「今天」里（`boardStrings.startSubject`）；这时今天没有卡就不画「今天」，有今日卡就放在它下面：标题「从一个科目开始」，下面「写上想学什么，建好就打开它的画布，把书放进去就能学。」，输入框提示「科目名，比如 操作系统」，按钮「新建科目」。侧栏「画布」右边的「＋」→「书籍学习」做同一件事，共用 `core/nav/use-create-subject.ts` 的 `useCreateSubject`。

**会发生什么**：回车或点「新建科目」发 `subject.create { title }`，主进程调 `skills/cycle-plan/subjects.mjs create`：名字去掉首尾空白、换行和连续空白收成一个空格，写 `wiki/subjects/<id>.md`（frontmatter 只有 `route: 路线外` 和 `related: []`，正文 `# <名字>`、`## Materials`、`## Courses`），登记 `wiki/index.md`（放在最后一条 `- [[subjects/` 后面，没有就放在 `## 科目` 标题下，两样都没有就不登记），库是 jj 仓库时提交「新建科目 <名字>」。建好（或已有同名科目）就打开这一科的画布，把书放进去就能学。科目列表重新读出来后卡自动消失。

**规则与限制**：
- 科目列表读取中不显示这张卡，有了科目就不出现；只在 Bear 做（`apps/desktop/src/renderer/skins/bear/control-panel.tsx`、`start-subject-card.tsx`）。
- 名字空着点「新建科目」写「先写一个科目名」，不发请求；回车和点按钮一样。名字超过 60 个字，或含 `[`、`]`、`|` 时脚本报错说清楚（`#` 和各种引号都可以）。
- 已有科目页标题相同（去空白、不分大小写）返回 `created: false`，不写任何文件，界面直接打开已有的那个。id 用英文名转小写加连字符，其余用 `subject-<YYYYMMDD>-<n>`，撞名往后加数字。
- 失败时名字留在框里，下面写「没建成：<原因>」，可以再试；进行中再点不重复发（`useCreateSubject` 的锁）。侧栏书籍学习输入框按 Esc 取消。
- 不写 `layer:`；目标或目录是符号链接、指向库外时拒绝写入（`skills/cycle-plan/subjects.mjs`）。
- 侧栏以前建的自定义文件夹照旧显示、改名、删除、拖会话进去；新建空文件夹还没做。

**背后是谁**：界面 [bear/start-subject-card.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/start-subject-card.tsx)、[bear/sidebar-subject-input.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/sidebar-subject-input.tsx)、[bear/control-panel.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/control-panel.tsx)、[bear/sidebar.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/sidebar.tsx)；状态 [core/nav/use-create-subject.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/nav/use-create-subject.ts)；数据种类 `subject.create`；脚本 [skills/cycle-plan/subjects.mjs](https://github.com/GongJiYang/xuegen/blob/desktop/skills/cycle-plan/subjects.mjs)（`create`）。
**相关**：[总控会话与一页面板](#总控会话与一页面板) · [会话与侧栏](/sessions) · [功能清单](/FEATURES) · [架构图](https://gongjiyang.github.io/xuegen/graph/)

## 状态行（六磁贴 + 两条链接）

**在哪、怎么用**：面板最上面一行，依次是「周期 / 今天 / 本周 / 书房 / Anki / 卡片」（`strings.panel.tileLabels`），用「·」隔开；右端两个文字链「技能与设置」（`strings.panel.todaySettings`）和「让总控说说今天」（`strings.panel.askToday`）。
**会发生什么**：点周期、今天、本周、书房、卡片，页面向对应块滚动；点 Anki 不打滚，直接开「卡片」工具（`apps/desktop/src/renderer/skins/bear/control-panel.tsx:131-144`）。点「技能与设置」开技能弹框；点「让总控说说今天」发今日简报（见下一节）。周期磁贴写值 + 副行（「{C} · 第 n 周」后面跟预计收尾日），其他磁贴写标签 + 值 + 后缀（如 Anki「到期」），副行放在悬停提示里。
**规则与限制**：
- 顺序固定为 `cycle, today, week, shelf, anki, cards`（`apps/desktop/src/renderer/core/board/panel.ts:128-140`）。
- 跳转目标：`cycle → 总进度`、`today / anki → 今天`、`week → 本周 / 本月`、`shelf → 书房`、`cards → 卡片`（`apps/desktop/src/renderer/skins/bear/control-panel.tsx:116-127`）。
- 值：今天「已做 / 共 n 项」、本周同样、书房「n 本在读」、Anki「n 张」或「没开」、卡片「n 张待同步」或「全部已同步」；卡片有格式不全时标警示（`apps/desktop/src/renderer/core/board/panel.ts:53-126`）。
- 模型正在回答时（`busy`）只禁用「让总控说说今天」，其他磁贴照常点（`apps/desktop/src/renderer/skins/bear/control-panel.tsx:74-79`）。

**背后是谁**：界面 [bear/control-panel.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/control-panel.tsx)（`StatusStrip`）；纯函数 [core/board/panel.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/board/panel.ts)；数据种类 同面板各数据。
**相关**：[总控会话与一页面板](#总控会话与一页面板) · [今日卡](#今日卡逐行事项--每行按钮--撤销) · [架构图](https://gongjiyang.github.io/xuegen/graph/)

## 今日卡（逐行事项 + 每行按钮 + 撤销）

**在哪、怎么用**：「今天」块里的白卡，标题是当日（如「C1 · 第 1 周 · 周二 · 主攻日」），右上「让总控说说」（`strings.control.card.askBrief`）。事项按「上课 / 阅读 / 每日必做」三组排（`strings.control.card.groups`），每行左边一个标记或勾选框、中间文字带灰副行、右边按钮；底行「想改计划，直接在右边跟总控说。」（`strings.control.card.foot`）。
**会发生什么**：卡由本地数据算出来，打开总控会话就有，不调模型（`apps/desktop/src/renderer/core/board/control-card.ts:1-13`）。点按钮分三类：上课行的「学这节 →」（在学的写「接着学 →」）打开这科画布开始讲，「上课」一栏的小字写「在画布上讲」；没有对应科目、停用的仍写原来的字并进会话；没排期写「打开画布 →」打开这科画布；今天已在旧的上课里开过、还没学完的写「接着上完 →」回旧对话；学完的写「看这节 →」（在画布上学的打开画布停在收起来的卡，在旧对话里上的打开那次对话，两处都没有就不显示按钮）；周核实的「开始 →」也进会话；阅读行的勾选框和「读完这段」记阅读，每日必做行勾一下就记下（勾了就算今天做了，学根不管）；各行的细节见后面各节。休息日没有课时，只出一条灰行（「明天：…」或「休息，不排任务」）再加阅读行和每日必做行（`apps/desktop/src/renderer/core/board/control-card.ts:364-373`）。
**规则与限制**：
- 只有周期内（`day.cycle !== null`）才出卡，否则不显示（`apps/desktop/src/renderer/core/board/control-card.ts:360-362`）。
- 组顺序固定 `lesson → read → review`（`apps/desktop/src/renderer/skins/bear/control-card.tsx:18`）；每日必做行休息日也出（`apps/desktop/src/renderer/core/board/control-card.ts:336-350,364-373`）。
- 写失败在卡底显示一行错误；有写入或模型在回答时所有行按钮禁用（`apps/desktop/src/renderer/core/board/use-control-card.ts:287`、`apps/desktop/src/renderer/skins/bear/control-card.tsx:155-176`）。
- 数据来自 `cycle.day`、`calendar.month`、`shelf.today`、`shelf.list`、`anki.status`、`courses.list`（`apps/desktop/src/renderer/core/board/control-card.ts:99-120`）。

**背后是谁**：界面 [bear/control-card.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/control-card.tsx)；纯函数 [core/board/control-card.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/board/control-card.ts)、[core/board/control-card-rows.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/board/control-card-rows.ts)；动作与撤销 [core/board/use-control-card.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/board/use-control-card.ts)。
**相关**：[读完这段与摘几句](#读完这段阅读行10-秒撤销摘几句表单) · [读完了课后读](#读完了课后读勾选10-秒撤销) · [功能清单的「总控（面板各块）」](/FEATURES#总控面板各块) · [架构图](https://gongjiyang.github.io/xuegen/graph/)

**今日条**：今日卡整张滚出视野后，对话区顶部固定一条今日条（今天 · 标题 · 上课 · 阅读 已做/总数 · 每日必做 已做/总数）。点它，今日卡贴在今日条下面浮起，勾选和按钮照常能用，对话变淡；再点今日条、按 Esc 或点今日条与今日卡以外的地方收起，展开收起都不改对话滚动位置。用户自己滚回顶部、今日卡重新可见时，今日条消失、浮起状态清掉。背后是谁：[bear/today-float.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/today-float.tsx)、[core/board/today-strip.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/board/today-strip.ts)、[core/chat/use-scrolled-past.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/chat/use-scrolled-past.ts)。

## 「让总控说说」今日简报

**在哪、怎么用**：两处入口，效果一样：今日卡右上「让总控说说」（`strings.control.card.askBrief`）和状态行右端「让总控说说今天」（`strings.panel.askToday`）。
**会发生什么**：发一条简报提示词 `/skill:cycle-plan 给出今天的简报（按每日简报格式），只安排、不讲课。`（`strings.control.briefPrompt`），带动作标记 `brief`，在对话里折成一行「今日简报」（`strings.actions.brief`）。如果当前不在总控会话，先切到总控再发；回答出现在右栏动态里（`apps/desktop/src/renderer/core/board/use-control-session.ts:82-105`）。按钮本身不写库。
**规则与限制**：
- 简报是让学根安排、不讲课，提示词里写死（`apps/desktop/src/renderer/core/strings.ts:285`）。
- 不在总控会话时先切到总控再发；切走不打断正在回答的会话（`apps/desktop/src/renderer/core/board/use-control-session.ts:129-161`）。
- 模型回答中按钮禁用（`apps/desktop/src/renderer/skins/bear/control-card.tsx:208-209`、`apps/desktop/src/renderer/skins/bear/control-panel.tsx:74-79`）。

**背后是谁**：界面 [bear/control-card.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/control-card.tsx)、[bear/control-panel.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/control-panel.tsx)；动作 [core/board/use-control-session.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/board/use-control-session.ts)；数据种类 提示词消息（不写库）。
**相关**：[状态行](#状态行六磁贴--两条链接) · [今日卡](#今日卡逐行事项--每行按钮--撤销) · [架构图](https://gongjiyang.github.io/xuegen/graph/)

## 「读完这段」阅读行（10 秒撤销 + 「摘几句」表单）

**在哪、怎么用**：今日卡「阅读」组里正在读的书的行，前缀一律是「自己读 · 」（`strings.control.card.shelfPlanned`/`shelfFree`/`guidedPrefix` 三个都是这个字，`apps/desktop/src/renderer/core/strings.ts:354-357`）；代读的书另有一种行，前缀是 `shelfReadingStrings.digestSubTodo` / `digestSubDone`（「代读 · pp.74–107」「代读 · 学根已读 pp.74–107」），链到 [代读与要点](/shelf#代读与要点)。未读的行右侧是「读完这段」（`strings.control.card.shelfDone`，悬停 `shelfDoneHint`）；已经记下这段的行，按钮变成「摘几句」（`strings.control.card.extract`）。
**会发生什么**：点「读完这段」，行立刻变成 ✓、副行「已记下」、按钮变成「撤销 · n」倒计时；10 秒内点「撤销」就取消，什么都不写；过了 10 秒才真正调 `shelf.done` → `bookshelf.mjs done`，改书页 `wiki/shelf/<书>.md` 的 `position` 和「## 读书记录」，明天换下一段。失败时卡底提示「没能记进书房，请再点一次「读完这段」。」（`shelfDoneFailed`）。已记下的行点「摘几句」就地开表单：页码（`extractPage`）+ 原句（`extractText`），「存进书页」（`extractSave`）→ `shelf.extract` → `bookshelf.mjs extract`，往书页「## 摘录」加一行 `- p.<页>: <原句> #待做卡`，成功后行副行多「· 摘了 n 句」。
**规则与限制**：
- 撤销窗 10 秒（`UNDO_WINDOW_MS = 10_000`，`apps/desktop/src/renderer/core/board/use-control-card.ts:36`），写库发生在窗口到期时（`apps/desktop/src/renderer/core/board/use-control-card.ts:165-175`）。
- 窗口里再点一次「读完」会把先前那条立刻写掉；点「撤销」只取消不写（`apps/desktop/src/renderer/core/board/use-control-card.ts:194-207`）。
- 摘几句在点「存进书页」时立刻写库；页码接受 `p.11` / `p 11` / `11`，1–99999，原句不能空（`apps/desktop/src/renderer/core/board/control-card-pending.ts:86-91`、`apps/desktop/src/renderer/core/board/use-control-card.ts:244-260`）。
- 摘录只存原句和页码，不调模型（`strings.control.card.extractNote`）；书页「## 摘录」每行末尾标 `#待做卡` 或 `#卡/<日期>`（`skills/reading/bookshelf.mjs:41`）。
- 写完的书页在 `wiki/shelf/<书>.md`（`skills/reading/SKILL.md:45`）。

**背后是谁**：今日卡 [bear/control-card.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/control-card.tsx)；行 [core/board/control-card-rows.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/board/control-card-rows.ts)；撤销与表单 [core/board/use-control-card.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/board/use-control-card.ts)、[core/board/control-card-pending.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/board/control-card-pending.ts)；数据种类 `shelf.done`、`shelf.extract`；脚本 [skills/reading/bookshelf.mjs](https://github.com/GongJiYang/xuegen/blob/desktop/skills/reading/bookshelf.mjs)（`done`/`extract`）。
**相关**：[摘几句 → 做成卡](/shelf#摘几句-做成卡) · [读完了（课后读）](#读完了课后读勾选10-秒撤销) · [书房](/shelf) · [架构图](https://gongjiyang.github.io/xuegen/graph/)

## 「读完了」课后读勾选（10 秒撤销）

**在哪、怎么用**：今日卡「阅读」组里「课后读 · …」的行（前缀 `strings.control.card.afterReadPrefix`）。勾行首勾选框，或点右侧「读完了」（`strings.control.card.afterRead`）。
**会发生什么**：点后进入 10 秒撤销窗，行变 ✓、副行「已记下」、按钮变「撤销 · n」；过了窗才调 `course.afterDone` → `course-after.mjs done`，把课程页 `## 课后读` 那一行打勾（末尾加「读于 YYYY-MM-DD」），jj 提交就是记录，然后重建两份派生看板。不算读完一段、不调模型。失败时卡底提示没能记进课程页，稍后再点一次，或在对话里说一声（`afterReadFailed`）。
**规则与限制**：
- 撤销窗同上 10 秒；窗口里的写法和「读完这段」共用一套（`apps/desktop/src/renderer/core/board/use-control-card.ts:36,128-159`）。
- 同一门课当天多条课后读合并成一行；写入按条目逐条进行，第一条失败就停（`apps/desktop/src/renderer/core/board/control-card.ts:259-303`、`apps/desktop/src/renderer/core/board/use-control-card.ts:137-158`）。
- 只列到期日不晚于今天的：本月从 `calendar.month` 取，更早的未勾行从 `shelf.list` 取（`apps/desktop/src/renderer/core/board/control-card.ts:231-257`）。
- 只改书页，不再写课程页（`skills/reading/SKILL.md:61`）。

**背后是谁**：今日卡 [bear/control-card.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/control-card.tsx)；行 [core/board/control-card.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/board/control-card.ts)、[core/board/control-card-rows.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/board/control-card-rows.ts)；写入 [main/data/course-after-done.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/main/data/course-after-done.ts)；数据种类 `course.afterDone`；脚本 [skills/course/course-after.mjs](https://github.com/GongJiYang/xuegen/blob/desktop/skills/course/course-after.mjs)（`done`）。
**相关**：[课后读](/shelf#课后读) · [读完这段与摘几句](#读完这段阅读行10-秒撤销摘几句表单) · [架构图](https://gongjiyang.github.io/xuegen/graph/)

## 阅读行「陪读 →」

**在哪、怎么用**：今日卡阅读组每行右侧的「陪读 →」（`strings.control.card.accompany`）——在读书行和「课后读 · …」行都有。已经记下这段的书房行和撤销窗里不显示这个按钮。
**会发生什么**：点后开一个**自由会话**（不是课程会话），发一条 `/skill:reading` 的陪读提示词（读这本书这一段，或陪读这一课时的课后读），消息在对话里折成「陪读」（`strings.actions.accompany`）。陪读会话先给这段的地图，再逐块陪着读。
**规则与限制**：
- 陪读只陪着读懂，不出检查题、不收课、不改书页和课程页；读完仍由用户在今日卡上自己勾（`skills/reading/SKILL.md:70-78`）。
- 模型正在回答时也能直接切走，原来的会话继续答（`apps/desktop/src/renderer/core/board/accompany.ts:20-25`；`core/chat/useChat.ts:122` 的 `guardSwitch` 现在直接执行）。
- 已记下这段的书房行不挂「陪读 →」（`apps/desktop/src/renderer/core/board/control-card-rows.ts:100-107`）；撤销窗里也把它收起（`apps/desktop/src/renderer/core/board/control-card-pending.ts:18-42`）。
- 提示词只有两种：书里的段用 `accompanyBookPrompt`（`/skill:reading 陪读《书名》（书房 slug）…`），课后读用 `accompanyAfterReadPrompt`（`/skill:reading 陪读「标题」（课程 X 的课后读）…`），两者都写「按 reading 技能「陪读」一节做」，原文里没有「自读 / 导读」字样（`apps/desktop/src/renderer/core/strings.ts:340-348`）。

**背后是谁**：今日卡 [bear/control-card.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/control-card.tsx)；行 [core/board/control-card-rows.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/board/control-card-rows.ts)；开自由会话 [core/board/use-control-planbook.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/board/use-control-planbook.ts)；数据种类 提示词消息；技能 [skills/reading](https://github.com/GongJiYang/xuegen/blob/desktop/skills/reading/SKILL.md)。
**相关**：[读完这段与摘几句](#读完这段阅读行10-秒撤销摘几句表单) · [读完了（课后读）](#读完了课后读勾选10-秒撤销) · [架构图](https://gongjiyang.github.io/xuegen/graph/)

## 上课行「⋯」菜单

**在哪、怎么用**：今日卡「上课」组里还没做完的上课行，右侧的「⋯」（`strings.control.card.menu.label`）。菜单三项：「学过了，直接勾掉」（`menu.done`）、「挪到别的日子…」（`menu.move`）、「这节讲什么」（`menu.ask`）；每项下面一行小字说明。
**会发生什么**：点「学过了」开「勾掉学过的课」对话框：列出这门课自己这行和其它行里同科目的课次（去重、按日期排），每节前面一个勾选框、下面写「排在 MM-DD」；底部说明「勾掉以后，总控会问后面的课要不要往前排。」（`selfReport.later`）。勾好点「交给总控 · 勾 n 节」（没勾时显示「先选要勾的课」并禁用）就关框，把这句话发给总控（`selfReportPrompt`）。「挪到别的日子…」「这节讲什么」也是把对应提示词发给总控，回答出现在右栏。
**规则与限制**：
- 只在有未完成课次的上课行出现；已收课的行、周核实行没有「⋯」（`apps/desktop/src/renderer/core/board/control-card.ts:151-158`、`apps/desktop/src/renderer/skins/bear/control-card.tsx:163-165`）。
- 对话框里的课次 = 本行的 `lessons`（现在每行一节），按 `id` 去重（`apps/desktop/src/renderer/skins/bear/lesson-menu.tsx`）。
- 三个动作都只是发消息，界面不写文件（`apps/desktop/src/renderer/skins/bear/lesson-menu.tsx:1-7`）。
- 「学过了」记成「你自报学过」，不出验收题（`strings.control.card.menu.doneSub`、`selfReport.note`）。

**背后是谁**：界面 [bear/lesson-menu.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/lesson-menu.tsx)；行数据 [core/board/control-card.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/board/control-card.ts)；提示词 [core/board/control-prompts.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/board/control-prompts.ts)；数据种类 提示词消息；技能 [skills/course](https://github.com/GongJiYang/xuegen/blob/desktop/skills/course/SKILL.md)。
**相关**：[改计划 / 顺延](/course#改计划-顺延) · [之前没上的 N 节](#之前没上的-n-节折叠) · [架构图](https://gongjiyang.github.io/xuegen/graph/)

## 「之前没上的 N 节」折叠

**在哪、怎么用**：「上课」组底部的一行「▸ 之前没上的 n 节」（`strings.control.card.missedFold`），后面跟最多 3 个课次名字，末尾是「展开 / 收起」（`missedOpen`/`missedClose`）。点这一行展开或收起那些没在当天上的课。
**会发生什么**：展开后每节一行，按原排日期排，文字是课次和内容（`missedRow`），副行「原排 MM-DD」（`missedSub`），右边「学这节 →」（没排期写「打开画布 →」，今天在旧对话里上到一半的写「接着上完 →」，学完的写「看这节 →」，走旧路的仍写「开课 →」）打开这一节、在画布上讲，「⋯」菜单也只管这一节。
**规则与限制**：
- 折叠计数 = 被折起来的课次数（每节一行）；名字只列前 3 个，多的用「…」（`apps/desktop/src/renderer/skins/bear/control-card.tsx:21-35,230-265`）。
- 默认只在今天没有其它上课组事项时自动展开，否则先折起来；之后的展开状态由这次点击决定（`apps/desktop/src/renderer/skins/bear/control-card.tsx:233`）。
- 数据来自 `cycle.day` 的 `overdue`，一节一行，按原排日期排（`apps/desktop/src/renderer/core/board/control-card.ts:191-220`）。
- 这里不是 `control-fold.ts` 那个「更早的对话」折叠；那个在下一页。

**背后是谁**：界面 [bear/control-card.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/control-card.tsx)；行 [core/board/control-card.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/board/control-card.ts)；数据种类 `cycle.day`。
**相关**：[上课行「⋯」菜单](#上课行-菜单) · [改计划 / 顺延](/course#改计划-顺延) · [架构图](https://gongjiyang.github.io/xuegen/graph/)

## 周核实行

**在哪、怎么用**：整合日的今日卡「上课」组，每门主课一行「{课} · 周核实」（`strings.control.card.verifyRow`）。还没开始时右边「开始 →」（`verify`，副行「逐项核对本周学的」`verifySub`）；今天已经开过核实会话但还没写完记录，右边「回到核实 →」（`verifyBack`，副行「进行中 · 在会话里收课才算做完」`verifyInProgress`）；课程页已经记下这一周的周核实做完，右边「已收课」（`verifyDone`）和「回到会话 →」（`verifyBackSession`）。
**会发生什么**：点「开始 →」切到这门课的会话，发一条周核实提示词（`strings.cycle.verifyPrompt`，带 `verify` 标记）；点「回到核实 →」也切回该课会话。收课时按周核实流程写一条记录（正文第一行 `完成：周核实W<n>`）、并给课程页的周核实任务打勾，这一行才变成「已收课」。
**规则与限制**：
- 只在整合日出现（`day.type !== "整合"` 直接返回空），每门 `role === "main"` 的课一行（`apps/desktop/src/renderer/core/board/control-card.ts:165-190`）。
- 「已收课」以记录为准：课程页 Learning Record 里有 `完成：周核实W<n>`（n 是这一天的周期周号，归档行里带的也算），或者老课程页的周核实任务还勾着（`verifyDone`，`apps/desktop/src/renderer/core/board/planbook-items.ts:195-200`）。
- 「进行中」看今天的会话：`sessions.studied` 里这门课今天的 `action` 是 `verify`（今天点过一次核实）就是进行中，不再读设置（`apps/desktop/src/renderer/core/board/control-card.ts:175-177`、`apps/desktop/src/renderer/core/board/use-studied.ts`）。
- 已发过的同一条核实提示词不重发，只切回会话（`apps/desktop/src/renderer/core/board/use-course-sessions.ts:43-56,190-192`）。

**背后是谁**：今日卡 [bear/control-card.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/control-card.tsx)；行 [core/board/control-card.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/board/control-card.ts)；核实提示词 [core/board/use-shell-panels.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/board/use-shell-panels.ts)；数据种类 `cycle.day`、`courses.list`；技能 [skills/course](https://github.com/GongJiYang/xuegen/blob/desktop/skills/course/SKILL.md)。
**相关**：[课程会话 / 周核实](/course#周核实) · [今日卡](#今日卡逐行事项--每行按钮--撤销) · [架构图](https://gongjiyang.github.io/xuegen/graph/)

## 「今天学过」一行

**在哪、怎么用**：今日卡底下的一行「今天学过」（`strings.control.card.studied`），后面按今天上过的主课列出「课名 时间」，比如「离散 09:10–10:05」。没有就不画这一行。
**会发生什么**：打开总控会话时读当天的学习时段（`sessions.studied`），只读呈现，点不了。列表按开始时间排（数据通道已排好序）。
**规则与限制**：
- 只列 `role === "main"` 的课；导读课等其它记录会在这里被丢掉（源码注释原话「a 导读课 or anything else」，`apps/desktop/src/renderer/core/board/studied.ts:29-44`）。
- 数据由主进程扫会话记录得到：一段要带 `⟦xuegen:open|resume|verify|<slug>|…⟧` 标记才算某门课的学习时间（`apps/desktop/src/main/data/studied.ts:1-30`）。
- 标签：上课有钉住的要点标题就用它；周核实用「{课} 周核实」；否则用课短名（`apps/desktop/src/renderer/core/board/studied.ts:35-39`）。
- 在「技能与设置」里可以关掉（`strings.control.card.studiedSetting`，设置项 `showStudied` 默认开）；关掉或读失败就不显示，不弹提示（`apps/desktop/src/renderer/core/board/use-studied.ts:18-26`）。

**背后是谁**：界面 [bear/studied-row.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/studied-row.tsx)；视图 [core/board/studied.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/board/studied.ts)、[core/board/use-studied.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/board/use-studied.ts)；读取 [main/data/studied.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/main/data/studied.ts)；数据种类 `sessions.studied`。
**相关**：[今日卡](#今日卡逐行事项--每行按钮--撤销) · [技能与设置](/FEATURES#技能与设置) · [架构图](https://gongjiyang.github.io/xuegen/graph/)

## 「开课前回想一下」

**在哪、怎么用**：面板够宽时，「今天」块右边一栏「开课前回想一下」（`strings.panel.recallTitle`），下面一行「先想，想不起来再点开」（`recallCaption`）。每一门今天还要上的主课一组，组名是上一节课（如「CTM D2 · 11-14」），下面列出那节课存过的概念页标题。点标题在阅读层打开那一页；页数多时出「还有 n 页」（`recallMore`），组底「{科} 全部概念页 → 知识点」（`recallDomain`）开该科目的问答会话。
**会发生什么**：只读，不写库、不调模型。它把「今天要上的课」倒推前一节（D4 → D3），从最近 120 天的术语数据里找那一节存的概念页，去掉课程名前缀后列出来（最多 8 页）。这节没存过页时写「这节没存概念页。」（`recallEmpty`）。点了页就在右侧阅读层看，点了组底链接就开该科目的问答会话。
**规则与限制**：
- 每门主课只取一节：今天第一节没上的，或最早一节没上的（`apps/desktop/src/renderer/core/board/recall.ts:48-77`）。
- 上一节由课次号减一得到；第一节（如 D1）没有上一节，不出现（`apps/desktop/src/renderer/core/board/recall.ts:31-35`）。
- 每组最多 8 页，多出来的只报数（`RECALL_MAX = 8`，`apps/desktop/src/renderer/core/board/recall.ts:13,110-115`）；回看窗口 120 天（`RECALL_DAYS = 120`，`apps/desktop/src/renderer/core/board/use-recall.ts:11`）。
- 页面文件不在的术语会被过滤掉（`apps/desktop/src/renderer/core/board/recall.ts:105`）。
- 窄面板按容器宽用 CSS 隐藏这一栏（`apps/desktop/src/renderer/skins/bear/recall-block.tsx:1-12`、`apps/desktop/src/renderer/skins/bear/skin.css:5413-5422`）。

**背后是谁**：界面 [bear/recall-block.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/recall-block.tsx)；视图 [core/board/recall.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/board/recall.ts)、[core/board/use-recall.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/board/use-recall.ts)；读取 [core/board/use-terms.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/board/use-terms.ts)；数据种类 `terms.list`；技能 [skills/domain](https://github.com/GongJiYang/xuegen/blob/desktop/skills/domain/SKILL.md)。
**相关**：[新词徽标与开课前回想](/domain#新词徽标与开课前回想) · [总控会话与一页面板](#总控会话与一页面板) · [架构图](https://gongjiyang.github.io/xuegen/graph/)

## 课程草稿卡

**在哪、怎么用**：总控给一本书 / 一门课后，对话末尾出现一张「课程草稿 · 书名」卡（`apps/desktop/src/renderer/skins/bear/plan-draft-card.tsx`）。上面四行：科目、放在哪、课次、排期；「放在哪」三选一（按路线 / 现在就学 / 只放进书房），主按钮跟着变「接受，记进路线」「接受，建课」「接受，放进书房」；还有「改一下再说」（只把光标放到对话框）和「不要了」。「看课次」就地展开每一节的页码。
**会发生什么**：选好去处点主按钮：选「按路线」时直接写库（不管草稿原来放在哪），卡消失、今日卡与路线跟着更新；选「现在就学」或「只放进书房」时把「接受课程草稿 …」发回总控，由学根照 `plan-intake` 接着做。「不要了」丢草稿。「改一下再说」不直接改，用户在对话框说要怎么改，学根改好草稿再给一张新卡。
**规则与限制**：
- 草稿只在总控会话里出现，且回答结束才重读（`apps/desktop/src/renderer/core/plan-draft/use-plan-drafts.ts`）。库里的文件变了（学根自己写、Obsidian、终端改）界面也会自动刷新，停在任何一页都不用手动切走再回来。
- 卡上的字全部来自 [core/plan-draft/strings.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/plan-draft/strings.ts)，皮肤只画（[core/plan-draft/view.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/plan-draft/view.ts)）。
- 草稿有问题（如课次缺页码）时主按钮禁用并列出问题；读坏的草稿只出标题、错误和「不要了」。
- 接受 / 丢掉进行中时按钮禁用，连点不重发（`use-plan-drafts.ts` 的 `inFlight` 锁）。

**背后是谁**：界面 [bear/plan-draft-card.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/plan-draft-card.tsx)；视图与状态 [core/plan-draft/](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/plan-draft/)；数据种类 `plan.drafts`、`plan.draftAccept`、`plan.draftDrop`；技能 [skills/plan-intake](https://github.com/GongJiYang/xuegen/blob/desktop/skills/plan-intake/SKILL.md)。
**相关**：[总控会话与一页面板](#总控会话与一页面板) · [今日卡](#今日卡逐行事项--每行按钮--撤销) · [架构图](https://gongjiyang.github.io/xuegen/graph/)

## 改动记录

**在哪、怎么用**：标题栏右上角「⋯」菜单里一项「改动记录…」（各会话都有）（`apps/desktop/src/renderer/skins/bear/menu.tsx`、`core/history/strings.ts` 的 `menuItem`）。点开是「改动记录」弹框（`apps/desktop/src/renderer/skins/bear/history-dialog.tsx`）：按天列出学根改过的事（收课、改计划、顺延、自报、卡片、偏好、停用……），副标题写「只列学根改的；最近 30 天」（要更早时点「▸ 更早」再看 90 天）。每行左边时刻，中间「动作 · 课程短名」加一句结果，右侧能撤的那条有「撤销」。

**会发生什么**：每门课只有**最新**那条能撤；同一门课更早的条目不出按钮，鼠标悬停那一行才小字说明「已被后面的改动盖过」。点「撤销」先弹确认，标题和正文由 `undoConfirm` 按动作生成（说清退回到哪一刻、这次新写的概念页和卡片保留），默认焦点在「取消」；确认后这一行写「正在撤销…」，成功后变灰字「已撤销」，本周表格、今天、总进度跟着刷新。撤不了时按钮仍在，点了在这一行红字说明原因。

**规则与限制**：
- 同一时刻的一串小改动（排课后读、恢复等）收进每组的可展开折叠（`day.minor`，`core/history/view.ts`）；不是学根写的提交归进「手工整理 n 次（只能看，不能在这里撤）」。
- 每日必做的勾选 / 改星期 / 删条不算改动，不进「手工整理」（`manualRows` 跳过以「每日必做：」开头的条目）。
- 改动从库根的 jj 历史读（数据种类 `history.list` / `history.undo`），界面只认这两个；入口在右上角「⋯」菜单，所有会话都能打开。

**背后是谁**：界面 [bear/history-dialog.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/history-dialog.tsx)、[bear/menu.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/menu.tsx)、[bear/shell.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/shell.tsx)；视图与状态 [core/history/view.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/history/view.ts)、[core/history/use-history.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/history/use-history.ts)、[core/history/strings.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/history/strings.ts)；数据种类 `history.list`、`history.undo`；脚本 [skills/course/history.mjs](https://github.com/GongJiYang/xuegen/blob/desktop/skills/course/history.mjs)。
**相关**：[今日卡](#今日卡逐行事项--每行按钮--撤销) · [总控会话与一页面板](#总控会话与一页面板) · [功能清单的「总控（面板各块）」](/FEATURES#总控面板各块) · [架构图](https://gongjiyang.github.io/xuegen/graph/)
