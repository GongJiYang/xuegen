---
order: 30
---

# 计划本（今天 / 本周 / 月）

> 本页对应功能清单「今天 / 本周 / 月（计划本）」一组；核对于 2026-12-04，代码提交 639f607。

这一组是「今天做什么、这周和这个月排在哪」。抽屉里的「今天」页签看当前该上哪节课、读哪一段；总控面板里的日 / 周 / 月视图把整周排期画成格子，点一格看那天；总进度页把课程按科目分组列出来，还能开「＋ 新课程」。这些页面只读本地数据，按钮大多只把话交给学根，真正写库的是学根跑的脚本。

## 今天面板

**在哪、怎么用**：非总控会话里点标题栏「课程与计划」（`strings.topBar.coursesAndPlans`）打开右侧抽屉，第一个页签「今天」（`strings.today.title`）。周期日显示周期视图：标题行（`strings.cycle.headline`，如「第 1 周 · 周五 · 整合日」）+ 右上「总控 →」（`strings.control.open`）；焦点块「今天主攻」（`cycle.minutes`）列当节课与「学这节 →」（在学的写「接着学 →」，走旧路仍写「开课 →」，没排期写「打开画布 →」，今天在旧对话里上到一半的写「接着上完 →」，学完的写「看这节 →」，两处都没有就不显示；没有科目的课学完仍写「回到这节课 →」）；整合日焦点块换成「周核实」各课「{课}：本周 n/m」+「核实 →」（`cycle.verify`，`cycle.verifyTitle`）；低强度日写「不上新课」（`cycle.light`），休息日写「休息」（`cycle.rest`）。再往下是导读行（`cycle.auxTag`）、没上的课（`cycle.missed`/`missedNote`「原排 MM-DD」，行首 ○、普通灰字）、Anki 行（`cycle.anki`/`ankiDue`/`ankiOff`）、明天一行（`cycle.tomorrow`）。
**会发生什么**：点「学这节 →」打开这科画布开始讲（走旧路的仍进对应课程会话发提示词），点「核实 →」进课程会话发提示词，点「总控 →」切到总控会话。非周期日显示「接着上次」（`today.resumeTitle`）块 + 开课钮、「今天计划 / 明天」（`today.todayPlan`/`tomorrowPlan`）两列，下面只有一个数字「待同步卡片」（`today.cardsPending`）。「到期阅读」（`today.readingDue`）那一格已经不再画：`reading.stats` 换成固定空的占位（`apps/desktop/src/renderer/core/board/shell-panels.ts:29-36,81`），Bear 今天面板只渲染 `cardsPending`（`apps/desktop/src/renderer/skins/bear/today-panel.tsx:118-122`）。面板本身不写库、不调模型。
**规则与限制**：
- 当天 `cycle.day` 就绪且落在周期内才走周期视图，否则走非周期视图（`apps/desktop/src/renderer/skins/bear/today-panel.tsx:76-95`、`apps/desktop/src/renderer/core/board/cycle-today.ts:127-129`）。
- 焦点课按和开课同一条默认规则取（`apps/desktop/src/renderer/core/board/cycle-today.ts`）：今天排的这门课全学完就留今天这节（✓ +「看这节 →」，两处都没有就不显示；没有科目的课仍写「回到这节课 →」）；否则取 `openLessonOf`（讲了一半的 → 今天排的 → 第一节没学的）；`courseToday` 没加载或没这门课时，取今天排的第一节没学的，没有就取这门课最早一节没学的。焦点那节的原排日期早于今天才写「原排 MM-DD」（`plannedOn`）。
- 缺课按课程合并，最早的排前；焦点那节不在列表里重复，同一门课别的没学旧课照样进列表（`apps/desktop/src/renderer/core/board/cycle-today.ts`）；周核实行只列非辅助课。
- 休息日不显示 Anki 行（`apps/desktop/src/renderer/core/board/cycle-today.ts:183`）；Anki 未开时写「未打开」（`apps/desktop/src/renderer/skins/bear/cycle-today.tsx:97-98`）。
- 学根没准备好时学这节 / 核实钮禁用，学这节钮写「准备中…」（`strings.today.preparing`，`apps/desktop/src/renderer/skins/bear/today-panel.tsx:98-102`）。
- 数据来自 `cycle.day`、`cards.stats`、`anki.status`；界面只读（`apps/desktop/src/renderer/core/board/shell-panels.ts:69-86`）。不再读 `reading.stats` / `reading.today`——那两个 kind 已删。

**背后是谁**：抽屉面板 [bear/today-panel.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/today-panel.tsx)、周期视图 [bear/cycle-today.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/cycle-today.tsx)；纯函数 [core/board/cycle-today.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/board/cycle-today.ts)；装配 [core/board/shell-panels.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/board/shell-panels.ts)；数据种类 `cycle.day`、`cards.stats`、`anki.status`；脚本 [skills/cycle-plan/cycle.mjs](https://github.com/GongJiYang/xuegen/blob/desktop/skills/cycle-plan/cycle.mjs)（`day`）、[skills/wiki-save/flashcards.mjs](https://github.com/GongJiYang/xuegen/blob/desktop/skills/wiki-save/flashcards.mjs)（`stats`）。
**相关**：[计划本（日 / 周 / 月三视图）](#计划本-日-周-月三视图) · [总进度](#总进度) · [功能清单的「今天 / 本周 / 月（计划本）」一组](/FEATURES#今天-本周-月-计划本) · [架构图](https://gongjiyang.github.io/xuegen/graph/)

## 计划本（日 / 周 / 月三视图）

**在哪、怎么用**：Bear 主界面没有独立的计划本页；日视图是总控面板里的「今天」块（`PlanbookBody` 的 day），周 / 月视图是同一面板的「本周 / 本月」块（`strings.panel.blockWeek`/`blockMonth`）。周 / 月的块头只有「周 / 月」两个切换（`strings.planbook.views`，`apps/desktop/src/renderer/skins/bear/control-panel-blocks.tsx:113-129`），配「{范围}」标题和「‹ 上一周 · 本周 · 下一周 ›」翻页（`planbook.paging`）。日视图块头有「回到今天」（`strings.panel.backToToday`）和「打印」（`strings.panel.todayPrint`）。见别的日子时点一格，或点块里的格子 / 事项看那天（`apps/desktop/src/renderer/skins/bear/control-panel.tsx:158-169`）。
**会发生什么**：周视图画成「主课 / 课后读 / 按星期读 / 自己读」四行道（`strings.planbook.lanes`），下面单列一行 Anki；月视图每天写主课、按星期读各一行短名，没课就写类型（整合 / 低强度）。周表 / 月表按课程页原排日期显示课次，不自动顺延；过去没学的主课留在原来那天，标「没学」。**代读的书不排进格子**：`mode: "proxy"` 的书在「自己读」行和「按星期读」行里都被跳过（`apps/desktop/src/renderer/core/board/planbook-items.ts:138,167`）。点某天格子把「今天」块切到那天：非当天清单只读，底下写「这天只能看；要开课或勾读完，点「回到今天」。」（`planbook.otherDayNote`）。「回到今天」切回今天；「打印」调浏览器打印（`window.print()`），打印样式只留下计划本，隐藏标题栏、右栏聊天和抽屉（`apps/desktop/src/renderer/core/board/planbook-props.ts:47`、`apps/desktop/src/renderer/skins/bear/skin.css:3975-4000`）。只切视图和读数据，不改库。
**规则与限制**：
- 翻页按视图走：日 ±1 天、周 ±7 天、月跳到上 / 下个月 1 号（`apps/desktop/src/renderer/core/board/planbook-nav.ts:21-26`）。
- 「今天 / 本周 / 本月」在当前范围里时按钮禁用（`apps/desktop/src/renderer/core/board/planbook-nav.ts:58-62`）。
- 周视图四行道 + 单独 Anki 行；今天那格 Anki 写「n 张 · 打开 →」（`planbook.ankiToday`/`ankiOpen`），别的天只写灰字、休息日空着（`apps/desktop/src/renderer/skins/bear/planbook.tsx:23-24,89-181`）。
- 月视图只写主课和按星期读的书，自己读的书和课后读不逐格列（`apps/desktop/src/renderer/core/board/planbook.ts:105`、`apps/desktop/src/renderer/skins/bear/planbook.tsx:228-282`、`strings.planbook.monthFoot`）。
- 点格子只在面板里换「今天」块，不新开会话（`apps/desktop/src/renderer/core/board/use-control-planbook.ts:265-267`）；数据来自 `cycle.day`、`cycle.month`、`cycle.overview`、`calendar.month`、`shelf.list`、`courses.list`。
- 和总控页重复：总控页也有同样的块。

**背后是谁**：视图 [bear/planbook.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/planbook.tsx)；面板与切换 [bear/control-panel.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/control-panel.tsx)、[bear/control-panel-blocks.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/control-panel-blocks.tsx)；纯函数 [core/board/planbook.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/board/planbook.ts)、[core/board/planbook-nav.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/board/planbook-nav.ts)；数据种类 `cycle.day`、`cycle.month`、`cycle.overview`、`calendar.month`、`shelf.list`、`courses.list`；脚本 [skills/cycle-plan/cycle.mjs](https://github.com/GongJiYang/xuegen/blob/desktop/skills/cycle-plan/cycle.mjs)。
**相关**：[今天面板](#今天面板) · [本周目标 / 本周复盘](#本周目标-本周复盘) · [排期改动标记](#排期改动标记) · [功能清单的「今天 / 本周 / 月（计划本）」一组](/FEATURES#今天-本周-月-计划本) · [架构图](https://gongjiyang.github.io/xuegen/graph/)

## 本周目标 / 本周复盘

**在哪、怎么用**：周视图最上面两个并排的槽：「本周目标 · 来自两门主课的周核实」（`strings.planbook.goalsCaption`）和「本周复盘 · 周五整合日填写」（`reviewCaption`）。目标槽每行写「{课短名} · {周任务}」（`goalRow`），没任务时写「本周没有周核实」（`goalsEmpty`）。
**会发生什么**：目标槽列出本周各主课课程页里那条周核实任务，做过的带完成样式；它只读课程数据，不写任何东西。复盘槽固定是提示语：有整合日时写「MM-DD 周五整合日时由总控和你一起写」（`reviewEmpty`），这一周后面没有整合日时写「整合日时由总控和你一起写」（`reviewEmptyNoDate`）。复盘目前是留位，不在这里填。
**规则与限制**：
- 目标只算主课（`mainCourseSlugs`）且只取周任务里的周核实任务（`apps/desktop/src/renderer/core/board/planbook-items.ts:231-249`）。
- 复盘日期取本周结束后 7 天内第一个整合日，没有就为 null（`apps/desktop/src/renderer/core/board/planbook.ts:139-145`）。
- 数据来自 `courses.list`、`cycle.month`；两槽都没有写库入口（`apps/desktop/src/renderer/skins/bear/planbook.tsx:48-69`）。
- 和总控页重复：总控页也有同样的块。

**背后是谁**：周视图 [bear/planbook.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/planbook.tsx)；目标与复盘模型 [core/board/planbook-items.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/board/planbook-items.ts)、[core/board/planbook.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/board/planbook.ts)；文案 [core/strings.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/strings.ts)；数据种类 `courses.list`、`cycle.month`。
**相关**：[计划本（日 / 周 / 月三视图）](#计划本-日-周-月三视图) · [排期改动标记](#排期改动标记) · [功能清单的「今天 / 本周 / 月（计划本）」一组](/FEATURES#今天-本周-月-计划本) · [架构图](https://gongjiyang.github.io/xuegen/graph/)

## 排期改动标记

**在哪、怎么用**：总控改过排期后，周 / 月格子里的那件事下面多一行小字：「→ {日期}」（`planChanges.markTo`）、「从 {日期} 挪来」（`markFrom`）、「新」（`markAdded`）或「删掉」（`markRemoved`）；被删的那条在格子里留一段灰影（`bear-pb-it is-ghost`）。这一页只讲格子上的标记，块顶「学根刚改了 n 处」横幅和「撤销这次改动」在总控的动态一侧。
**会发生什么**：标记按这一轮回答前后的排期差异算出来，只画最新一轮；点了横幅上的「知道了」就连格子标记一起清掉。标记只改显示，不写库。
**规则与限制**：
- 被改的事项加 `is-changed` 类并在下面显示变更小字（`apps/desktop/src/renderer/skins/bear/planbook.tsx:112-116,129`）。
- 被删的事项从 `marks.ghosts[date]` 按道次画成灰影（`apps/desktop/src/renderer/skins/bear/planbook.tsx:97-110`）。
- 月视图只在主课 / 按星期读短名上加 `is-changed`（`apps/desktop/src/renderer/skins/bear/planbook.tsx:260-274`）。
- 差异由 `planDiff` 比较这一轮前后的 `cycle.month` 算出（`apps/desktop/src/renderer/core/board/plan-diff.ts`）；这一轮能否撤销另查 `plan.undoable`（`apps/desktop/src/renderer/core/board/use-plan-changes.ts:101-116`）。
- 和总控页重复：总控页也有同样的块，横幅与撤销的细节看总控页。

**背后是谁**：格子 [bear/planbook.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/planbook.tsx)；差异 [core/board/plan-diff.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/board/plan-diff.ts)、[core/board/use-plan-changes.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/board/use-plan-changes.ts)；数据种类 `plan.undoable`、`plan.undo`；脚本 [skills/course/plan-undo.mjs](https://github.com/GongJiYang/xuegen/blob/desktop/skills/course/plan-undo.mjs)。
**相关**：[计划本（日 / 周 / 月三视图）](#计划本-日-周-月三视图) · [本周目标 / 本周复盘](#本周目标-本周复盘) · [功能清单的「今天 / 本周 / 月（计划本）」一组](/FEATURES#今天-本周-月-计划本) · [架构图](https://gongjiyang.github.io/xuegen/graph/)

## 总进度

**在哪、怎么用**：非总控会话里是右侧抽屉的「总进度」工具（`strings.tools.progress`）。自上而下：顶部路线卡「两年路线」（`strings.plan.routeLabel` + `routeSub`）和周期卡（`plan.cycleLabel` + `week` + `cycleSub`）；按科目分组列课程（图例 `progress.legend`），组底「资料 n · m 本未排课」折叠（`progress.materials`）里每份没排的资料带「排课」（`plan.planMaterial`）；每门课点开看「本周 n/m · 上次 …」（`progress.weekProgress`/`lastRecord`；有排期表的课，这个 n/m 由排期表 + `Learning Record` 的 `完成：` 行算，不数手写勾选，见 #492 3/3）、周任务列表（课次行的勾也按完成 id 画，只读）、下次起点，以及「改计划」（`progress.editPlan`，就地输入框 +「提交」`submit`）和「学这节 → / 接着学 → / 打开画布 → / 接着上完 → / 看这节 →」（走旧路的仍写「开课 →」`progress.study`/`backToCourse`，没有科目的课学完仍写「回到这节课 →」，学完两处都没有就不显示）。列表底部「＋ 新课程」（`progress.newCourse`）开建课表单。
**会发生什么**：打开只读，不调模型。课程按「主课 / 导读 / 路线外 / 已学专题」分组（`strings.progress.sectionMain`/`sectionAux`/`sectionOther`/`sectionLearned`，`apps/desktop/src/renderer/core/strings.ts:696-699`；「导读」这组名是源码原文，指 `role === "aux"` 的辅助课），超过 14 天没学的课标「!」（`STALE_DAYS`）；「改计划」把话交给总控，界面不改课程文件；「学这节 →」打开这科画布开始讲，走旧路的仍把话交给课程会话。数据都来自本地数据通道，打开页面不写库。
**规则与限制**：
- 课程标记：全学完 ✓、没记录 ○、超 14 天没学 !、其余 ●（`apps/desktop/src/renderer/core/board/progress-groups.ts:14,58-62`）；没归到科目的课收进「未归科目」（`progress-groups.ts:96-107`）。
- 只有主课科目进「主课」，其余有课的进「路线外」，没课但资料已摄取的进「已学专题」（`apps/desktop/src/renderer/core/board/progress-groups.ts:86-95`）。
- 分组取数条件是 `subjects.list` 和 `courses.list` 都就绪且科目非空（`apps/desktop/src/renderer/core/board/shell-panels.ts:95-102`）。
- 数据种类 `cycle.overview`、`subjects.list`、`courses.list`；界面只读（`apps/desktop/src/main/data/handler.ts:129,229,256`）。
- 「＋ 新课程」表单：课程名（必填）、资料（库内路径或网址，可空）、开始 / 截止日期（默认截止 = 开始后 4 周，`course-prompts.ts:63-69`）、休息日、原书（带读 / 先读后讲 / 边读边讲）；「建课」（`progress.create`）只在课程名非空时可点。
- 提交后经 `handleNewCourse` 切到总控会话并发 `newCoursePrompt`，由学根按 course 技能绑定资料、建 `wiki/courses/<slug>.md` 并跑 `course-schedule.mjs` 排期——界面不写库（`apps/desktop/src/renderer/core/board/course-prompts.ts:98-136`、`apps/desktop/src/renderer/core/board/use-course-sessions.ts:339-361`）。「＋ 新课程」与资料行「排课」是同一个表单的两个入口：课程会话页「排课」在周期里会预填周期位次（标题「排课 · {科目}」、`placementTag`/`placementLine`/`placementHint`，日期取周期，钮字「交给学根排课」`progress.placementSubmit`，`apps/desktop/src/renderer/skins/bear/progress-panel.tsx:153-175,225-227`）；「＋ 新课程」是空白表单、自己填日期、钮字「建课」。

**背后是谁**：面板 [bear/progress-panel.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/progress-panel.tsx)、[bear/progress-groups.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/progress-groups.tsx)、[bear/plan-progress.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/plan-progress.tsx)、[bear/plan-top.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/plan-top.tsx)；纯函数 [core/board/plan-view.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/board/plan-view.ts)、[core/board/progress-groups.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/board/progress-groups.ts)、[core/board/course-prompts.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/board/course-prompts.ts)；数据种类 `cycle.overview`、`subjects.list`、`courses.list`；脚本 [skills/cycle-plan/cycle.mjs](https://github.com/GongJiYang/xuegen/blob/desktop/skills/cycle-plan/cycle.mjs)（`overview`）、[skills/cycle-plan/subjects.mjs](https://github.com/GongJiYang/xuegen/blob/desktop/skills/cycle-plan/subjects.mjs)（`list`）、[skills/course](https://github.com/GongJiYang/xuegen/blob/desktop/skills/course)。
**相关**：[今天面板](#今天面板) · [计划本（日 / 周 / 月三视图）](#计划本-日-周-月三视图) · [功能清单的「今天 / 本周 / 月（计划本）」一组](/FEATURES#今天-本周-月-计划本) · [架构图](https://gongjiyang.github.io/xuegen/graph/)

## 做计划（课程草稿）

**在哪、怎么用**：在总控给一本书 / 一门课，学根先出一份课程草稿，列出估出的课次、归属科目、周数和体检问题；用户在三种去处里选一个——「按路线」（进 `wiki/cycles/route.md` 的 `## 资料`）、「现在就学」（走现有建课流程）、「只放进书房」（加进书架）。
**会发生什么**：打开 `plan.drafts` 列出 `<库根>/wiki/plans/.drafts/` 下的草稿；读坏的草稿只有 slug 和错误信息。选「按路线」点接受时 `plan.draftAccept` 写路线并落一条 jj 提交；丢弃草稿用 `plan.draftDrop`。「现在就学」「只放进书房」由技能接受后走现有的建课 / 加书流程。
**卡上的按钮**：草稿卡上的「放在哪」三选一——「按路线」（只在草稿有路线时出现）/「现在就学（不进路线）」/「只放进书房」，默认选草稿本来的去处。主按钮的文字跟着变：「接受，记进路线」/「接受，建课」/「接受，放进书房」。选「按路线」就直接写库（`plan.draftAccept`，不管草稿原来放在哪），成功后卡消失；「现在就学」「只放进书房」两种在总控对话里代发一句带 `⟦xuegen:plan-accept⟧` 标记的话，交给 `plan-intake` 技能第 4 步去建课 / 加书 / 改去处。草稿有体检问题时主按钮不可点，问题逐条列出；「周X是主攻日」只拦「现在就学」，换成另外两种就不显示、可以点。「改一下再说」不发任何东西，只把光标放回输入框并提示怎么说；「不要了」丢弃草稿。
**规则与限制**：
- 草稿文件在 `<库根>/wiki/plans/.drafts/<slug>.json`；脚本只写「按路线」这一种去处。
- 数据种类 `plan.drafts`（要 `today`）、`plan.draftAccept`（要 `slug` 与 `today`）、`plan.draftDrop`（要 `slug`）；`slug` 合 `/^[a-z0-9][a-z0-9-]*$/`。
- 类型在 `apps/desktop/src/shared/plan-draft.ts`；草稿的 `toc`、`chapters`、`lessons` 原字段不进桌面类型，界面只用 `report.lessons`。

**背后是谁**：数据参数 [main/data/plan-draft.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/main/data/plan-draft.ts)；数据种类 `plan.drafts`、`plan.draftAccept`、`plan.draftDrop`；脚本 [skills/plan-intake/plan-draft.mjs](https://github.com/GongJiYang/xuegen/blob/desktop/skills/plan-intake/plan-draft.mjs)。
**相关**：[总进度](#总进度) · [计划本（日 / 周 / 月三视图）](#计划本-日-周-月三视图) · [架构图](https://gongjiyang.github.io/xuegen/graph/)

## 换整条路线

把《计算机知识体系》这类多周期路线交给总控，学根会先读出它的周期、主项、辅助和恢复周，交给你核对结构。每段要学多久不写死，而是按你给每门科目填的资料估算：主线书切成几次课，再按每周的深度块折成大约几周。确认在「路线」页签里点：列表里「有一份没确认的路线草稿」那一条点「打开核对」，核对后点「接受，去填资料」；确认以后只改路线页——把还没开始的周期按估算排进周期表，并补上每门科目的资料；已经在学的周期原样保留，日期和主项都不动。下一周期的课程和排期，等那个周期开始时再由「开周期」建。
