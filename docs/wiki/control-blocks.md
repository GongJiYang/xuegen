---
order: 21
---

# 总控（今日卡与各块）

> 本页对应功能清单「总控（面板各块）」一组：今日卡上的今日条、每日必做、多学、周期收尾向导，以及侧栏「计划本」「书房」页里的各块。前 12 个见 [总控（面板与今日卡）](/control)。核对于 2026-12-08，代码提交 0c80c59。

这些块现在各是一个侧栏页；总控页只留对话 + 今日卡（左侧计划本栏在「今天」页被隐藏，`apps/desktop/src/renderer/skins/bear/skin.css:5777`）。侧栏页由 `apps/desktop/src/renderer/skins/bear/nav-section.ts:10-26` 和 `apps/desktop/src/renderer/skins/bear/control-panel.tsx:165-295` 决定画哪几块。大多数按钮只是把话交给总控，真正写库的是技能脚本；界面本身只读，只有点「撤销这次改动」或勾每日必做时会写。

## 更早的对话

**在哪、怎么用**：总控对话顶部一行「▸ 更早的对话 · {月-日} 起 · n 条」（`strings.control.card.older`，`apps/desktop/src/renderer/core/strings.ts:369`），点一下展开、再点收起（箭头变「▾」）。
**会发生什么**：现在一天一个总控会话，昨天的对话在另一个会话里，进侧栏「往日总控」看；所以这一行只在一个会话跨天时出现，平时几乎用不到。展开只是把藏起来的消息放回来，不读库、不调模型、不改文件。新会话开头是「昨天的交接」。总控以外的会话不折。
**规则与限制**：
- 分界是「今天」：消息带日期且早于今天才算旧，没有日期的现场消息算今天（`apps/desktop/src/renderer/core/board/control-fold.ts:21-51`）。
- 折叠时把 `beforeIndex` 不小于分界的系统提示一起留下，其余丢掉（`apps/desktop/src/renderer/core/board/control-fold.ts:53-61`）。
- 只有总控会话折，其他会话 `older` 为 null；默认收起，点一次才开（`apps/desktop/src/renderer/core/board/use-control-fold.ts:10-37`）。
- 这一行由 `strings.control.card.older` 按「条数 / 起始日 / 是否展开」拼出（`apps/desktop/src/renderer/core/board/use-control-plan.ts:70-75`）。

**背后是谁**：折叠纯函数 [core/board/control-fold.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/board/control-fold.ts)；状态 [core/board/use-control-fold.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/board/use-control-fold.ts)；渲染 [bear/control-feed.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/control-feed.tsx)、[bear/control-card.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/control-card.tsx)；数据种类 无（只用会话消息）。
**相关**：[今日条](#今日条) · [总控（面板与今日卡）](/control) · [架构图](https://gongjiyang.github.io/xuegen/graph/)

## 今日条

**在哪、怎么用**：今日卡随对话滚出视野后，顶部固定一条「今天 · 上课 X · 阅读 a / b · 每日必做 c / d · 展开 ▾」（`todayStripStrings`，`apps/desktop/src/renderer/core/board/today-strip.ts:4-12`）。点「展开 ▾」把整张今日卡浮在下面，勾选和按钮照常能用；再点「收起 ▴」、按 Esc 或点空白处收起（`apps/desktop/src/renderer/skins/bear/today-float.tsx:7-14,52-104`）。
**会发生什么**：条上只写第一条没上的课、阅读 done / total、每日必做 done / total；当天没有某一项就不显示（`apps/desktop/src/renderer/core/board/today-strip.ts:22-35`）。卡重新滚回视野时自动收起。
**规则与限制**：
- 今日条、今日卡和哨兵是 `.bear-pane` 下的兄弟，宽度跟卡一致（`apps/desktop/src/renderer/skins/bear/today-float.tsx:1-14`）。
- 「上课」取第一条没完成、也不是「原排 …」补课行的课（`apps/desktop/src/renderer/core/board/today-strip.ts:22-30`）；那一条的课次只由排期表 + 完成记录算（`course.today` 的 `todayLesson`，与侧栏、总进度、科目页、开课提示词同一份，见 `core/board/course-today.ts`），今天排的那节已学完就只出 done 行、「原排 …」补课行照旧取周期日的欠账。
- 条上只读今日卡的视图，不另外读库。

**背后是谁**：今日条与浮层 [bear/today-float.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/today-float.tsx)、[bear/today-strip-store.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/today-strip-store.ts)；纯函数 [core/board/today-strip.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/board/today-strip.ts)；数据种类 无。
**相关**：[总控（面板与今日卡）](/control) · [每日必做](#每日必做) · [架构图](https://gongjiyang.github.io/xuegen/graph/)

## 每日必做

**在哪、怎么用**：侧栏「每日必做」页。标题和说明是「每日必做」「每天要做的事 · 拖动排序；点星期切换哪天做」（`routineStrings.pageTitle`/`pageSub`，`apps/desktop/src/renderer/core/board/routine-strings.ts:7-18`），页面在 `apps/desktop/src/renderer/skins/bear/routine-page.tsx`。输入框「加一条，例如「读英文 10 分钟」」+「添加」；每条可改名、删除（先确认）、点星期一~日切换哪天做、拖动排序；下面「最近 7 天」表，绿 = 做了、灰 = 没做、虚线 = 那天不用做。
**会发生什么**：增删改名、星期开关、拖动排序都直接改这一份清单。今日卡第三组「每日必做」和今日条都读同一份；勾了就算今天做了，学根不管（`strings.control.card.groups.review`，`apps/desktop/src/renderer/core/strings.ts:295-299`；`apps/desktop/src/renderer/core/board/control-card.ts:329-340`）。今天没有要做的事就不出这一组。
**规则与限制**：
- 名字不能重，重了提示「已经有同名的一条了」（`apps/desktop/src/renderer/skins/bear/routine-page.tsx:38-42`）。
- 删除保留以前的打勾记录（`routineStrings.confirmRemove`）。
- 数据来自 `routine.list`，增删改走 `routine.edit`（`apps/desktop/src/main/data/handler.ts:190-191`）。

**背后是谁**：页面 [bear/routine-page.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/routine-page.tsx)；外壳 [bear/control-panel.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/control-panel.tsx:165-172)；文案 [core/board/routine-strings.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/board/routine-strings.ts)；今日卡行 [core/board/control-card.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/board/control-card.ts:327-340)；数据种类 `routine.list`、`routine.edit`。
**相关**：[今日条](#今日条) · [总控（面板与今日卡）](/control) · [架构图](https://gongjiyang.github.io/xuegen/graph/)

## 多学：接着学与往前排

**在哪、怎么用**：一门课收课后，会话按钮里先出「接着学 Dn →」（`compactStrings.ahead`，`apps/desktop/src/renderer/core/chat/lesson-actions.ts:60-77`）；在这个会话里直接讲下一节，讲完照常收课。同一个会话收过两次课后，最前面多出「今天到这里」（`compactStrings.wrapUp`，`apps/desktop/src/renderer/core/chat/use-lesson-actions.ts:25-27`）。科目页「章节」页签里，没学的每一节都带「学这节 →」（在学「接着学 →」，没排期写「打开画布 →」，今天在旧对话里上到一半的写「接着上完 →」，走旧路仍写「上这节 →」，`apps/desktop/src/renderer/skins/bear/subject-chapters.tsx`），学完的只写文字不出按钮。
**会发生什么**：「接着学 Dn →」里的 `Dn` 取 `course.today` 的下一节（与侧栏同一份；排紧预览只做预览，不再提供课次）。点它只是在这个会话里继续，不另开课。点「今天到这里」会读一次预览，算出后面的课要往前挪多少；弹框标题「多学了：后面的课往前排？」，可选「往前排（默认）」或「日期不动，空出那天」，底栏「取消 / 确认」。确认后才改课程页，结课时写明「结课 … → …；周期不动。」（`apps/desktop/src/renderer/core/course-compact/strings.ts`）。
**规则与限制**：
- 「今天到这里」只在同一会话收过两次课之后出现（`closeCount(...) >= 2`，`apps/desktop/src/renderer/core/chat/use-lesson-actions.ts:25`）。
- 预览读 `course.compactPreview`，确认后走 `course.compactApply`（`apps/desktop/src/renderer/core/course-compact/use-compact-preview.ts:39,95`；`apps/desktop/src/main/data/handler.ts:268`）。
- 「日期不动」只记完成，后面的课日期不变，空出来的日子在预览里列出来（`compactStrings.keep`/`keepFreed`）。

**背后是谁**：会话按钮 [core/chat/lesson-actions.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/chat/lesson-actions.ts)、[core/chat/use-lesson-actions.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/chat/use-lesson-actions.ts)；预览 [core/course-compact/use-compact-preview.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/course-compact/use-compact-preview.ts)、[core/course-compact/view.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/course-compact/view.ts)；文案 [core/course-compact/strings.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/course-compact/strings.ts)；数据种类 `course.compactPreview`、`course.compactApply`。
**相关**：[课程](/course) · [本周 / 本月块](#本周-本月块) · [架构图](https://gongjiyang.github.io/xuegen/graph/)

## 排期改动标记与「撤销这次改动」

**在哪、怎么用**：总控答完一轮，侧栏「计划本」页的本周 / 本月格子上，被改的事项下多一行小字：「→ {日期}」（`planChanges.markTo`）、「从 {日期} 挪来」（`markFrom`）、「新」（`markAdded`）或「删掉」（`markRemoved`），被删的留灰影；块顶一条「学根刚改了 n 处」（`planChanges.banner`），带「撤销这次改动」/「知道了」（`undo`/`dismiss`）。总控对话里，改了计划的那一轮也折成一行「改了计划：n 处」（`navStrings.changesFold`），在同一行撤销（`apps/desktop/src/renderer/skins/bear/change-row.tsx:10-14`）。
**会发生什么**：改动不是模型自己报的，而是比较这轮回答前后同一份 `cycle.month`：新加、挪日、删除都算（`apps/desktop/src/renderer/core/board/use-plan-changes.ts:78-118`、`apps/desktop/src/renderer/core/board/plan-diff.ts:22-55`）。回答开始那一刻记下时间和排期，回答结束再读一次比较。这一轮若还有「计划 / 顺延 / 排紧 / 开周期 / 自报」提交，就查 `plan.undoable` 给出「撤销这次改动」；点了跑 `plan.undo`，按钮显示「正在撤销…」，成功后回「已撤销」。标记和横幅留到点「知道了」，应用重开后恢复的历史不再比较。
**规则与限制**：
- 撤销只认 `--since` 之后的「计划 / 顺延 / 排紧 / 开周期 / 自报」提交；手改文件、收课等别的提交不在其中（`skills/course/plan-undo.mjs:17,31-40,221`）。多学 / 补课写的是「排紧」提交，也认得（v0.23.0）。
- 撤销把其余文件恢复到最早那次提交之前，这一轮新建的页保留（脚本会列出来），并记一条「撤销计划 …」提交（`skills/course/plan-undo.mjs:70-91,154-190`）。
- 这一轮之后又被别的提交改过同一批文件，就拒绝撤销、什么都不动（`skills/course/plan-undo.mjs:98-126`）；库不在 jj 下也不能撤（`skills/course/plan-undo.mjs:153`）。
- 动手时按钮禁用；出错在横幅或卡片上写「没撤销成功：…」（`apps/desktop/src/renderer/skins/bear/changes-banner.tsx:14-37`、`apps/desktop/src/renderer/core/board/use-plan-changes.ts:125-141`）。
- 标记只画最新一轮，点「知道了」连格子标记一起清（`apps/desktop/src/renderer/core/board/use-control-planbook.ts:232-243`）。

**背后是谁**：横幅 [bear/changes-banner.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/changes-banner.tsx)、对话里的折叠行 [bear/change-row.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/change-row.tsx)；格子标记 [bear/planbook.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/planbook.tsx)；比较 [core/board/plan-diff.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/board/plan-diff.ts)、[core/board/use-plan-changes.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/board/use-plan-changes.ts)；数据种类 `plan.undoable`、`plan.undo`；脚本 [skills/course/plan-undo.mjs](https://github.com/GongJiYang/xuegen/blob/desktop/skills/course/plan-undo.mjs)（`list`/`undo`）。
**相关**：[本周 / 本月块](#本周-本月块) · [多学：接着学与往前排](#多学-接着学与往前排) · [架构图](https://gongjiyang.github.io/xuegen/graph/)

## 「开下一周期」五步向导

**在哪、怎么用**：周期最后一周，侧栏「计划本」页的本周块上出现横幅「{C1} 最后一周 · 整合日做完周期验收后，就可以排 {C2}」（`strings.nextCycle.banner`，拖了的用 `bannerLate`）+「开下一周期 →」（`nextCycle.open`）。点开五步：验收 / 选主项 / 选主资料 / 书房 / 看一周（`nextCycle.steps`），底栏「上一步 / 下一步 / 交给总控写入 / 取消」（`back`/`next`/`submit`/`cancel`）。
**会发生什么**：第 1 步列本周期主课的「课次 done / total · 目标 x / y 核实」和目标清单；没达标时单选「用恢复周补齐」或「先开下一周期，剩下的转进书房自读」。第 2 步勾下个周期的主项，最多两个，路线建议的已勾上。第 3 步每个主项选一份主资料，导读转主课的再选「接着导读的进度往下讲」或「从头精讲」。第 4 步勾要不要加书房资料，默认不加。第 5 步看新周期第一周预览。点「交给总控写入」发一条带 `next-cycle` 标记的提示词，里面写好五步的答案和事务要求；向导本身不写库。
**规则与限制**：
- 横幅只在「有下一周期」且离计划收尾不超过 6 天时出现（`apps/desktop/src/renderer/core/board/next-cycle.ts:33-46`）。
- 主项最多两个，第三个勾不上（`apps/desktop/src/renderer/core/board/next-cycle.ts:108-111`）；没有主项不能进下一步（`apps/desktop/src/renderer/core/board/use-next-cycle.ts:123-129`）。
- 打开向导读 `cycle.accept`，走到最后一步才读 `cycle.preview`（`apps/desktop/src/renderer/core/board/use-next-cycle.ts:64-82,222-223`）；`cycle.accept`/`cycle.preview` 分派到 `cycle.mjs` 的 `accept`/`preview`（`apps/desktop/src/main/data/handler.ts:231-254`）。
- 提示词要求总控用 `cycle_open` 先 stage、改暂存副本、跑 check、把预览和要改的文件给用户看，用户说可以再 commit；脚本一次提交「开周期 …」，可撤销（`apps/desktop/src/renderer/core/board/next-cycle.ts:188-225`、`skills/cycle-plan/cycle-open.mjs:1-12`）。
- 路线里没有下一周期时向导提示先在聊天里排路线，`canNext` 为假（`apps/desktop/src/renderer/core/board/use-next-cycle.ts:151-155,215`）。

**背后是谁**：向导与横幅 [bear/next-cycle.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/next-cycle.tsx)；纯函数 [core/board/next-cycle.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/board/next-cycle.ts)；状态 [core/board/use-next-cycle.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/board/use-next-cycle.ts)；数据种类 `cycle.accept`、`cycle.preview`；脚本 [skills/cycle-plan/cycle.mjs](https://github.com/GongJiYang/xuegen/blob/desktop/skills/cycle-plan/cycle.mjs)、[skills/cycle-plan/cycle-open.mjs](https://github.com/GongJiYang/xuegen/blob/desktop/skills/cycle-plan/cycle-open.mjs)；工具 `cycle_open`。
**相关**：[本周 / 本月块](#本周-本月块) · [总进度块](#总进度块) · [架构图](https://gongjiyang.github.io/xuegen/graph/)

## 书房块

**在哪、怎么用**：侧栏「书房」页，按科目分组的书单，一本书一行（`apps/desktop/src/renderer/skins/bear/control-shelf.tsx:19-49`，分组 `apps/desktop/src/renderer/core/board/shelf-groups.ts`）。每组标题右边「科目页 →」；一行里是书名 + 一行状态，右边按种类放读法下拉、做卡开关、「打开 →」进这本书的会话。页顶还有「书 / 论文 n」两个页签和一排「这周每天读多少页」的小柱（`apps/desktop/src/renderer/skins/bear/control-shelf-tabs.tsx:28-78`）。「论文」页签见 [书房 · 论文](/shelf#论文)。
**会发生什么**：书单只显示排期与读法，不负责完结。读法下拉点的是当前读法标签（自己读 / 代读），换读法交给总控确认；做卡开关直接改这一本的做卡；「打开 →」进书的会话。跟课读的书作为一行和别的书一起挂在科目下，不再单列小节（`apps/desktop/src/renderer/skins/bear/control-shelf.tsx:95-111`）。暂停 / 恢复、设目标日期这些排期动作已经不在书房块里，改成「改排期（暂停、换节奏、目标日期）跟总控说 · 和总控说 →」（`apps/desktop/src/renderer/core/shelf-reading/strings.ts:99-104`）。
**规则与限制**：
- 组内顺序固定：跟课读（主课教材）→ 书 / 导读行（原顺序）→ 没排的资料；组按面板的科目顺序排，不属于任何科目的归最后一组（`apps/desktop/src/renderer/core/board/shelf-groups.ts:1-10,53-69`）。
- 读法只有自己读 / 代读两种（`shelfReadingStrings.modes`）；跟课读的书不在普通书行里，行上不会出现「跟课读」标签。
- 「看要点」只在代读书已经写过要点时出（`apps/desktop/src/renderer/skins/bear/control-shelf.tsx:144-147`）。
- 数据来自 `shelf.list`（书名、状态、读法、做卡）和 `cycle.overview`（跟课读行），界面只读；加书见下一节（`apps/desktop/src/main/data/handler.ts:146,187`）。

**背后是谁**：书单 [bear/control-shelf.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/control-shelf.tsx)、[bear/control-shelf-tabs.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/control-shelf-tabs.tsx)；分组 [core/board/shelf-groups.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/board/shelf-groups.ts)；行模型 [core/board/panel.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/board/panel.ts)；文案 [core/shelf-reading/strings.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/shelf-reading/strings.ts)；数据种类 `shelf.list`、`papers.list`、`cycle.overview`。
**相关**：[加一本书](#加一本书) · [这周每天读多少页](#这周每天读多少页) · [书房](/shelf) · [架构图](https://gongjiyang.github.io/xuegen/graph/)

## 加一本书

**在哪、怎么用**：书房页书单底部的「加一本书」（`strings.panel.shelfAdd`）就地开一个小框，四样：书（书名或 PDF 路径）、读法（自己读 / 代读）、做卡（关 / 开）、目标日期（可不填）；「排一下」（`shelfReadingStrings.formSendBook`）发出，「取消」（`shelfDraftStrings.form.cancel`）关掉（`apps/desktop/src/renderer/skins/bear/control-shelf.tsx:194-262`）。
**会发生什么**：点发送只把提示词交给总控，草稿卡出现在总控**对话里**，不在右栏动态（`apps/desktop/src/renderer/skins/bear/slots.tsx:203`）；详见 [书房 · 加一本书](/shelf#加一本书)。
**规则与限制**：表单里读法只有自己读 / 代读两档，没有跟课读；目标日期空着或必须是 `YYYY-MM-DD`（`apps/desktop/src/renderer/skins/bear/control-shelf.tsx:194-262`）；界面不写库，写库在接受草稿时。

**背后是谁**：[bear/control-shelf.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/control-shelf.tsx)、[bear/draft-card.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/draft-card.tsx)。
**相关**：[加一本书](/shelf#加一本书) · [书房块](#书房块) · [书房](/shelf) · [架构图](https://gongjiyang.github.io/xuegen/graph/)

## 这周每天读多少页

**在哪、怎么用**：侧栏「书房」页顶部，七根叠起来的小柱，一天一根（`apps/desktop/src/renderer/skins/bear/control-shelf-tabs.tsx:54-55`）。
**会发生什么**：顶上是这周共读多少页、每本书各多少页；图下常驻逐日汇总（哪天读了哪几本、各多少页）；虚线是每天上限，超过每天上限的那截柱子带斜纹；点柱子高亮对应那天的行。详见 [书房 · 这周每天读多少页](/shelf#这周每天读多少页)。
**规则与限制**：只在「书房」页顶部画；没有书房弹框了。

**背后是谁**：图 [bear/shelf-week.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/shelf-week.tsx)；纯函数 [core/shelf-week/view.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/shelf-week/view.ts)；文案 [core/shelf-week/strings.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/shelf-week/strings.ts)；数据种类 `shelf.week`；脚本 [skills/reading/bookshelf.mjs](https://github.com/GongJiYang/xuegen/blob/desktop/skills/reading/bookshelf.mjs)（`week`）。
**相关**：[这周每天读多少页](/shelf#这周每天读多少页) · [书房块](#书房块) · [书房](/shelf) · [架构图](https://gongjiyang.github.io/xuegen/graph/)

## Anki 卡片

**在哪、怎么用**：侧栏里没有「卡片」页（换成了「每日必做」，`apps/desktop/src/renderer/core/nav/strings.ts:11`）。Anki 卡片入口在「技能与设置」最上面一条：「Anki 卡片」「同步、看到期数、新卡片」+「打开 →」（`routineStrings.ankiTitle`/`ankiHint`/`ankiOpen`，`apps/desktop/src/renderer/core/board/routine-strings.ts:19-24`；`apps/desktop/src/renderer/skins/bear/skills-panel.tsx:48-56`）。
**会发生什么**：点「打开 →」进卡片面板，牌组、张数、待同步和制卡表单都在那里，见 [卡片面板](/anki#「卡片」面板)。总控侧栏不再有卡片块。

**背后是谁**：入口 [bear/skills-panel.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/skills-panel.tsx)；文案 [core/board/routine-strings.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/board/routine-strings.ts)；面板 [bear/cards-panel.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/cards-panel.tsx)；数据种类 `cards.stats`、`cards.add`；脚本 [skills/wiki-save/flashcards.mjs](https://github.com/GongJiYang/xuegen/blob/desktop/skills/wiki-save/flashcards.mjs)。
**相关**：[卡片面板](/anki#「卡片」面板) · [每日必做](#每日必做) · [架构图](https://gongjiyang.github.io/xuegen/graph/)

## 本周 / 本月块

**在哪、怎么用**：侧栏「计划本」页，标题「本周」或「本月」（`strings.panel.blockWeek`/`blockMonth`），上面「周 / 月」切换（`strings.planbook.views`）、范围名和翻页「‹ 上一周 · 本周 · 下一周 ›」（`planbook.paging`）。周视图五行道：主课 / 课后读 / 按星期读 / 自己读 / Anki（`planbook.lanes`）；月视图每天写主课和按星期读的短名，没有课就写类型（「整合」「低强度」）。
**会发生什么**：点任意格子跳到那天的日视图，不开新会话；翻页换周或换月。格子里的事项带标记（✓ 做完 / ● 今天 / ○ 之后 / ☐ 读完勾选 / ↷ 挪到了后面），底部有图例；被总控改过的事项还会带改动小字或灰影。
**规则与限制**：
- 只提供周、月两个视图，默认周；翻页用 `planbook.paging` 的上一 / 现在 / 下一（`apps/desktop/src/renderer/skins/bear/control-panel-blocks.tsx:113-141`、`apps/desktop/src/renderer/core/board/use-control-plan.ts:60-66`）。
- 周格子固定四行道（`main/after/guide/self`），下面再单独一行 Anki：今天那格写到期张数和「打开 →」，其他天只写灰字，休息日空着（`apps/desktop/src/renderer/skins/bear/planbook.tsx:23-24,89-181`）。行道名照抄源码：主课 / 课后读 / 按星期读 / 自己读 / Anki（`strings.planbook.lanes`）。
- **代读书不排进格子**：`mode: "proxy"` 的书在「自己读」行和「按星期读」行里都被跳过，不占周 / 月格子（`apps/desktop/src/renderer/core/board/planbook-items.ts:138,167`）。
- 月视图只写每天的主课和按星期读各一行，自己读的书和课后读不逐格列（`apps/desktop/src/renderer/core/board/planbook.ts:105`、`apps/desktop/src/renderer/skins/bear/planbook.tsx:228-282`、`strings.planbook.monthFoot`）。
- 顶部状态行的磁贴是「周期 / 今天 / 本周 / 书房 / 每日必做 / 卡片」，原来的 Anki 磁贴已换成每日必做（`apps/desktop/src/renderer/core/board/panel.ts:21`、`apps/desktop/src/renderer/core/strings.ts:952-959`）。
- 数据来自 `cycle.month`、`calendar.month`、`shelf.list`、`anki.status`，周视图另读 `cycle.overview` 和 `courses.list`（`apps/desktop/src/renderer/core/board/use-planbook.ts:53-66`）；界面不写库。

**背后是谁**：周 / 月视图 [bear/planbook.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/planbook.tsx)；切换与翻页 [bear/control-panel-blocks.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/control-panel-blocks.tsx)；外壳 [bear/control-panel.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/control-panel.tsx:236-261)；视图模型 [core/board/planbook.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/board/planbook.ts)；数据种类 `cycle.month`、`calendar.month`、`shelf.list`、`cycle.overview`、`courses.list`。
**相关**：[排期改动标记与「撤销这次改动」](#排期改动标记与「撤销这次改动」) · [总控（面板与今日卡）](/control) · [架构图](https://gongjiyang.github.io/xuegen/graph/)

## 总进度块

**在哪、怎么用**：侧栏「计划本」页底部「总进度」块（`strings.panel.blockProgress`，说明「只算主课」`blockProgressCaption`；`apps/desktop/src/renderer/skins/bear/nav-section.ts:17`、`apps/desktop/src/renderer/skins/bear/control-panel.tsx:263-272`）。每门主课一行：课名 + 「done / total」+ 进度条 + 下一节行（`panel.progressNext`/`progressLate`/`progressEnd`/`progressFinished`）+「⋯」菜单；下面是「已停用 n 门」折叠；块底写周期收尾、下个周期和整条路线。
**会发生什么**：点「⋯」里的「停用这门课…」先弹确认框；停用后这门课不再出现在今天、周表格和总进度里，记录、概念页、卡片都保留，随时可在「已停用」里「恢复」（`core/course-stop/strings.ts`）。块底先写「{C1} 按现在的进度 … 收尾（原计划 …）」，再写「下个周期 … 预计 … 开始 · 整条路线预计 … 结束」。
**规则与限制**：
- 只列 `role === "main"` 的课程；停用 / 恢复的细节见课程页（`/course#停用-恢复课程`）。
- 下一节一行：没下一节写「这个周期的课都上完了」；过期的写「下一节 X · 原排 …」；有收尾日再补「最后一节预计 …」（`apps/desktop/src/renderer/skins/bear/control-panel-blocks.tsx:34-47`）。
- 「已停用」为空时不显示；有多个时摘要「已停用 n 门 · 名字…」，每门一个「恢复」（`apps/desktop/src/renderer/skins/bear/course-stop.tsx:85-120`）。
- 数据来自 `cycle.overview`；停用 / 恢复走 `course.stop`/`course.resume`（`apps/desktop/src/main/data/handler.ts:229,267-268`）；界面只读。

**背后是谁**：总进度与菜单 [bear/control-panel-blocks.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/control-panel-blocks.tsx)、[bear/course-stop.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/course-stop.tsx)；文案 [core/course-stop/strings.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/course-stop/strings.ts)；数据种类 `cycle.overview`、`course.stop`、`course.resume`；脚本 [skills/cycle-plan/cycle.mjs](https://github.com/GongJiYang/xuegen/blob/desktop/skills/cycle-plan/cycle.mjs)（`overview`）。
**相关**：[停用 / 恢复课程](/course#停用-恢复课程) · [本周 / 本月块](#本周-本月块) · [架构图](https://gongjiyang.github.io/xuegen/graph/)
