---
order: 21
---

# 总控（动态与各块）

> 本页对应功能清单「总控（面板各块）」一组的后 11 个功能；前 12 个见 [总控（面板与今日卡）](/control)。核对于 2026-12-04，代码提交 639f607。

这一组是总控面板下半截和右栏：右边一条条对话动态、排期改动标记、领域与书房、卡片和总进度，还有周期末的开下一周期向导。大多数按钮只是把话交给总控，真正写库的是技能脚本；面板本身只读，只有点「撤销这次改动」或勾阅读时会写。

## 更早的对话

**在哪、怎么用**：总控对话顶部一行「▸ 更早的对话 · {月-日} 起 · n 条」（`strings.control.card.older`，`apps/desktop/src/renderer/core/strings.ts:385`），点一下展开、再点收起（箭头变「▾」）。
**会发生什么**：默认只显示今天和正在进行的消息，更早的历史折进这一行；行里写藏了多少条、最早从哪天起。展开只是把藏起来的消息放回来，不读库、不调模型、不改文件。总控以外的会话不折。
**规则与限制**：
- 分界是「今天」：消息带日期且早于今天才算旧，没有日期的现场消息算今天（`apps/desktop/src/renderer/core/board/control-fold.ts:21-51`）。
- 折叠时把 `beforeIndex` 不小于分界的系统提示一起留下，其余丢掉（`apps/desktop/src/renderer/core/board/control-fold.ts:53-61`）。
- 只有总控会话折，其他会话 `older` 为 null；默认收起，点一次才开（`apps/desktop/src/renderer/core/board/use-control-fold.ts:10-37`）。
- 这一行由 `strings.control.card.older` 按「条数 / 起始日 / 是否展开」拼出（`apps/desktop/src/renderer/core/board/use-control-plan.ts:70-75`）。

**背后是谁**：折叠纯函数 [core/board/control-fold.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/board/control-fold.ts)；状态 [core/board/use-control-fold.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/board/use-control-fold.ts)；渲染 [bear/control-feed.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/control-feed.tsx)、[bear/control-card.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/control-card.tsx)；数据种类 无（只用会话消息）。
**相关**：[动态与「看回答」](#动态与「看回答」) · [总控（面板与今日卡）](/control) · [架构图](https://gongjiyang.github.io/xuegen/graph/)

## 动态与「看回答」

**在哪、怎么用**：总控右栏「动态」（`strings.feed.title`），一问一卡；卡上「看回答」（`strings.feed.showAnswer`）打开右侧整页阅读层，改了排期的卡还有「在周表格里看」（`strings.feed.showInWeek`）和「撤销这次改动」（`strings.planChanges.undo`）。
**会发生什么**：每轮对话一张卡：「你：…」（`feed.askPrefix`）写用户那句，下面写回答首句；改过排期的轮次改写「改了 n 处排期」（`feed.changed` + `changedSuffix`）并列出改动。点「看回答」把这一轮学根说过的话放进阅读层，顶部「关闭 · Esc」；概念页可「← 上一个 / 下一个 →」（也支持方向键）和「在 Obsidian 打开」（`feed.readerPrev`/`readerNext`/`openInObsidian`）。阅读层看概念页时才调 `wiki.read`，看回答不读库。
**规则与限制**：
- 卡片最多列 4 条改动，多出的收成「还有 n 处」（`CARD_CHANGES = 4`，`apps/desktop/src/renderer/core/board/activity-feed.ts:16`、`apps/desktop/src/renderer/skins/bear/control-feed.tsx:39-44`）。
- 「你：」截到 60 字，回答首句截到 80 字（`apps/desktop/src/renderer/core/board/activity-feed.ts:45-46,63,86`）。
- 只有一轮的消息多于一条才给「看回答」（`apps/desktop/src/renderer/skins/bear/control-feed.tsx:67-73`）。
- 阅读层只显示助手消息、去掉工具行；概念页加载失败显示错误（`apps/desktop/src/renderer/core/board/use-reader.ts:44-78`）。

**背后是谁**：卡片 [bear/control-feed.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/control-feed.tsx)；阅读层 [bear/reader.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/reader.tsx)；纯函数 [core/board/activity-feed.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/board/activity-feed.ts)；状态 [core/board/use-reader.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/board/use-reader.ts)；数据种类 `wiki.read`、`cycle.month`。
**相关**：[排期改动标记与「撤销这次改动」](#排期改动标记与「撤销这次改动」) · [更早的对话](#更早的对话) · [架构图](https://gongjiyang.github.io/xuegen/graph/)

## 排期改动标记与「撤销这次改动」

**在哪、怎么用**：总控答完一轮，本周 / 本月格子上被改的事项下多一行小字：「→ {日期}」（`planChanges.markTo`）、「从 {日期} 挪来」（`markFrom`）、「新」（`markAdded`）或「删掉」（`markRemoved`），被删的留灰影；块顶一条「学根刚改了 n 处」（`planChanges.banner`），带「撤销这次改动」/「看回答」/「知道了」（`undo`/`showAnswer`/`dismiss`）。
**会发生什么**：改动不是模型自己报的，而是比较这轮回答前后同一份 `cycle.month`：新加、挪日、删除都算（`apps/desktop/src/renderer/core/board/use-plan-changes.ts:78-118`、`apps/desktop/src/renderer/core/board/plan-diff.ts:22-55`）。回答开始那一刻记下时间和排期，回答结束再读一次比较。这一轮若还有「计划 / 顺延 / 开周期 / 自报」提交，就查 `plan.undoable` 给出「撤销这次改动」；点了跑 `plan.undo`，按钮显示「正在撤销…」，成功后回「已撤销」。标记和横幅留到点「知道了」，应用重开后恢复的历史不再比较。
**规则与限制**：
- 撤销只认 `--since` 之后的「计划 / 顺延 / 开周期 / 自报」提交；手改文件、收课等别的提交不在其中（`skills/course/plan-undo.mjs:17,32-68`）。
- 撤销把其余文件恢复到最早那次提交之前，这一轮新建的页保留（脚本会列出来），并记一条「撤销计划 …」提交（`skills/course/plan-undo.mjs:70-91,154-190`）。
- 这一轮之后又被别的提交改过同一批文件，就拒绝撤销、什么都不动（`skills/course/plan-undo.mjs:98-126`）；库不在 jj 下也不能撤（`skills/course/plan-undo.mjs:153`）。
- 动手时按钮禁用；出错在横幅或卡片上写「没撤销成功：…」（`apps/desktop/src/renderer/skins/bear/changes-banner.tsx:14-37`、`apps/desktop/src/renderer/core/board/use-plan-changes.ts:125-141`）。
- 标记只画最新一轮，点「知道了」连格子标记一起清（`apps/desktop/src/renderer/core/board/use-control-planbook.ts:232-243`）。

**背后是谁**：横幅 [bear/changes-banner.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/changes-banner.tsx)；格子标记 [bear/planbook.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/planbook.tsx)；比较 [core/board/plan-diff.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/board/plan-diff.ts)、[core/board/use-plan-changes.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/board/use-plan-changes.ts)；数据种类 `plan.undoable`、`plan.undo`；脚本 [skills/course/plan-undo.mjs](https://github.com/GongJiYang/xuegen/blob/desktop/skills/course/plan-undo.mjs)（`list`/`undo`）。
**相关**：[动态与「看回答」](#动态与「看回答」) · [本周 / 本月块](#本周-本月块) · [架构图](https://gongjiyang.github.io/xuegen/graph/)

## 「领域」一行

**在哪、怎么用**：面板「今天」「本周 / 本月」下面一行「领域」（`strings.domain.stripTitle`），说明写「每节课存的词都在这里；只读，不改计划」（`domainMergeStrings.stripNote`）。每科目一颗 chip：科目名 +「{n 页 · m 个词}」（`domain.chip`），近 7 天存过概念页的加「新 n」（`domainMergeStrings.fresh`）；超过 4 颗收进「另外 n 个 ▾」（`domain.moreSubjects`）。
**会发生什么**：点 chip 打开这个科目的领域会话：今天已有就接着开，没有就新开一个空的领域会话，第一条提问才带上领域前缀（`apps/desktop/src/renderer/core/board/use-domain-session.ts:80-111`）。这一行只读，点开不改排期。
**规则与限制**：
- 按页数从多到少排，页数相同的按标题；没有页的科目排最后（`apps/desktop/src/renderer/skins/bear/domain-strip.tsx:28-43`）。
- 最多先显示 4 颗，其余折叠（`SHOWN = 4`，`apps/desktop/src/renderer/skins/bear/domain-strip.tsx:22,45-47`）。
- 「新 n」只算最近 7 天内那节课存的页数，7 天以外或没有概念页就不标（`FRESH_DAYS = 7`，`apps/desktop/src/renderer/core/board/domain.ts:146-153`）。
- 数据来自 `domain.subjects`（`apps/desktop/src/main/data/handler.ts:138`），界面不写库。

**背后是谁**：一行 [bear/domain-strip.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/domain-strip.tsx)；会话 [core/board/use-domain-session.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/board/use-domain-session.ts)；徽标 [core/board/domain.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/board/domain.ts)；文案 [core/domain/strings.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/domain/strings.ts)；数据种类 `domain.subjects`。
**相关**：[科目页](/domain#科目页) · [新词徽标与开课前回想](/domain#新词徽标与开课前回想) · [架构图](https://gongjiyang.github.io/xuegen/graph/)

## 「开下一周期」五步向导

**在哪、怎么用**：周期最后一周，本周块上出现横幅「{C1} 最后一周 · 整合日做完周期验收后，就可以排 {C2}」（`strings.nextCycle.banner`，拖了的用 `bannerLate`）+「开下一周期 →」（`nextCycle.open`）。点开五步：验收 / 选主项 / 选主资料 / 书房 / 看一周（`nextCycle.steps`），底栏「上一步 / 下一步 / 交给总控写入 / 取消」（`back`/`next`/`submit`/`cancel`）。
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

**在哪、怎么用**：面板下排「书房」块（`strings.panel.blockShelf`，说明「书房排期 · 不设完结」`blockShelfCaption`）。块头右边一行「n 本在读 · m 篇待读」（`shelfReadingStrings.caption`，没有待读论文时只写「n 本在读」），旁边「打开书房 →」（`panel.shelfOpen`）。块里先是一排页签「书」/「论文 n」（`shelfReadingStrings.tabBooks` / `tabPapers`，n 是待读篇数，没有待读就只写「论文」；左右方向键切换）。「书」页签自上而下：「这周每天读多少页」七小柱 + 一行「柱子只算自己读的页；代读不占你的时间，不算。」（`weekNote`）→ 每本书一行 →「主课教材（跟课读）」小节（`courseHeading`）→「已登记、没排」的资料列表 → 底部「加一本书」（`panel.shelfAdd`）。书行：书短名 + 读法标签（`shelfReadingStrings.modes`：自己读 / 代读；辅助课那一行固定标「自己读」）+ 进度（代读书写「要点 n / N 段」`digestProgress`，其余写「n / N 段（节）」）+ 一行说明（读的日子 · 预计读完 / 排队 / 暂停 ·「做卡 开 / 关」`cardsState`）；行下一排文字链：代读书已写过要点的先出「看要点」（`digestView`）、「暂停 / 恢复」（`panel.bookPause`/`bookResume`）、「改读法」（`panel.bookMode`）、「做卡：开 / 关」（`cardsToggle`，按钮文字是**点了以后**的状态）、「设目标日期 / 改目标」（`panel.bookTarget`/`bookTargetChange`，只对**自己读**的书出）。「论文」页签见 [书房 · 论文](/shelf#论文)。
**会发生什么**：这一块只显示排期与读法，不负责完结。书行按「在读 → 辅助课（导读）→ 暂停 → 排队」排：先 `status: reading` 的书，再周期里 `role === "aux"` 的课程各一行（`guideMeta`：「周一、周三 · 预计 … 读完」），再 `status: paused`（`bookPaused`「已暂停 · 读到第 n 段」），最后 `status: queued`（`bookQueued`「排在 X 后面 · 预计 … 读完」）；在读的书写 `bookMeta`「预计 … 读完 · 目标 …」（`apps/desktop/src/renderer/core/board/panel.ts:199-301`）。`mode: course` 的书不进普通书行，单列「主课教材（跟课读）」小节，每行 meta 是「课后读 n 条没读」或「课后读都读完了」（`courseUnread`；`apps/desktop/src/renderer/core/board/panel.ts:303-318`、`apps/desktop/src/renderer/skins/bear/control-shelf.tsx:80-92`）。没有在读的书显示「还没有在读的书。」（`strings.panel.shelfEmpty`）；没有未排资料显示「没有登记过、还没排的资料」（`unplannedNone`）。
**规则与限制**：
- 已读完（`done`）的书不出行；辅助课那一行来自 `cycle.overview` 里 `role === "aux"` 的课程，不是书（`apps/desktop/src/renderer/core/board/panel.ts:288-290`）。
- 读法标签只有自己读 / 代读两种（`shelfReadingStrings.modes`）；跟课读的书不在普通书行里，所以行上不会出现「跟课读」这个标签。原来那三档读法标签（「自读」「导读」「课后读 + 自读」）已删。
- 「看要点」只在代读书已经写过要点时出（`apps/desktop/src/renderer/skins/bear/control-shelf.tsx:49-57`）；「设目标日期」只对自己读的书出（同文件 `:74`）。
- 这一块的数据来自 `shelf.list`（书行、论文页签另读 `papers.list`）和 `cycle.overview`（辅助课行），界面只读；加书、打开书房见下面两节（`apps/desktop/src/main/data/handler.ts:146,187`）。
- 打开书房只是 `openTool("reading")`，不改库（`apps/desktop/src/renderer/core/board/use-control-planbook.ts:283`）。

**背后是谁**：书房块 [bear/control-shelf-tabs.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/control-shelf-tabs.tsx)、[bear/control-shelf.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/control-shelf.tsx)；行模型 [core/board/panel.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/board/panel.ts)；文案 [core/shelf-reading/strings.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/shelf-reading/strings.ts)；装配 [core/board/use-control-planbook.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/board/use-control-planbook.ts)；数据种类 `shelf.list`、`papers.list`、`cycle.overview`。
**相关**：[打开书房 →](/shelf#打开书房-→) · [加一本书](#加一本书) · [三种读法与改读法](/shelf#三种读法与改读法) · [做卡开关](/shelf#做卡开关) · [书房](/shelf) · [架构图](https://gongjiyang.github.io/xuegen/graph/)

## 加一本书

**在哪、怎么用**：书房块「书」页签底部的「加一本书」（`strings.panel.shelfAdd`）就地开一个小框，四样：书（书名或 PDF 路径）、读法（自己读 / 代读）、做卡（关 / 开）、目标日期（可不填）；「排一下」（`shelfReadingStrings.formSendBook`）发出，「取消」（`shelfDraftStrings.form.cancel`）关掉。
**会发生什么**：点发送只把提示词交给总控，右栏动态出草稿卡；详见 [书房 · 加一本书](/shelf#加一本书)。
**规则与限制**：表单里读法只有自己读 / 代读两档，没有跟课读；目标日期空着或必须是 `YYYY-MM-DD`（`apps/desktop/src/renderer/skins/bear/control-shelf.tsx:113-223`）；界面不写库，写库在接受草稿时。

**背后是谁**：[bear/control-shelf.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/control-shelf.tsx)、[bear/draft-card.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/draft-card.tsx)。
**相关**：[加一本书](/shelf#加一本书) · [书房块](#书房块) · [书房](/shelf) · [架构图](https://gongjiyang.github.io/xuegen/graph/)

## 「这周每天读多少页」

**在哪、怎么用**：总控书房块顶部，七根叠起来的小柱，一天一根。
**会发生什么**：柱顶是当天页数、虚线是每天上限，点柱子看那天读了哪几本；详见 [书房 · 这周每天读多少页](/shelf#这周每天读多少页)。
**规则与限制**：只在总控书房块里画，书房弹框没有这张图（`apps/desktop/src/renderer/skins/bear/control-panel.tsx:240`）。

**背后是谁**：图 [bear/shelf-week.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/shelf-week.tsx)；纯函数 [core/shelf-week/view.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/shelf-week/view.ts)；文案 [core/shelf-week/strings.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/shelf-week/strings.ts)；数据种类 `shelf.week`；脚本 [skills/reading/bookshelf.mjs](https://github.com/GongJiYang/xuegen/blob/desktop/skills/reading/bookshelf.mjs)（`week`）。
**相关**：[这周每天读多少页](/shelf#这周每天读多少页) · [书房块](#书房块) · [书房](/shelf) · [架构图](https://gongjiyang.github.io/xuegen/graph/)

## 卡片块

**在哪、怎么用**：面板下排「卡片」块（`strings.panel.blockCards`）：表头「牌组 / 张数 / 待同步」（`panel.cardsDeckHead`/`cardsCount`/`cardsSync`），每个牌组一行；块头「新卡片」（`panel.cardsNew`）打开「卡片」工具。
**会发生什么**：每行写牌组名、总张数、待同步张数（0 显示「—」）；有格式不全的卡时多一行警示「n 张格式不全（缺 END），不会同步」（`panel.cardsBroken`）。点「新卡片」只是打开卡片工具，不在面板里制卡。
**规则与限制**：
- 数据来自 `cards.stats`，分派到 `flashcards.mjs stats`；界面只读（`apps/desktop/src/main/data/handler.ts:191`、`skills/wiki-save/flashcards.mjs:277`）。
- 牌组为空时只有表头；没读完显示「正在读…」（`apps/desktop/src/renderer/skins/bear/control-panel-blocks.tsx:10-32`）。
- 待同步为 0 时格子里写「—」而不是 0（`apps/desktop/src/renderer/skins/bear/control-panel-blocks.tsx:23`）。
- 「新卡片」调 `openTool("cards")`，不改库（`apps/desktop/src/renderer/core/board/use-control-planbook.ts:273`）。

**背后是谁**：卡片块 [bear/control-panel-blocks.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/control-panel-blocks.tsx)；外壳 [bear/control-panel.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/control-panel.tsx)；数据种类 `cards.stats`；脚本 [skills/wiki-save/flashcards.mjs](https://github.com/GongJiYang/xuegen/blob/desktop/skills/wiki-save/flashcards.mjs)（`stats`）。
**相关**：[卡片面板](/anki#「卡片」面板) · [总进度块](#总进度块) · [架构图](https://gongjiyang.github.io/xuegen/graph/)

## 本周 / 本月块

**在哪、怎么用**：面板第二块，标题「本周」或「本月」（`strings.panel.blockWeek`/`blockMonth`），上面「周 / 月」切换（`strings.planbook.views`）、范围名和翻页「‹ 上一周 · 本周 · 下一周 ›」（`planbook.paging`）。周视图五行道：主课 / 课后读 / 按星期读 / 自己读 / Anki（`planbook.lanes`）；月视图每天写主课和按星期读的短名，没有课就写类型（「整合」「低强度」）。
**会发生什么**：点任意格子跳到那天的日视图（面板「今天」块），不新开会话；翻页换周或换月。格子里的事项带标记（✓ 做完 / ● 今天 / ○ 之后 / ☐ 读完勾选 / ↷ 挪到了后面），底部有图例；被总控改过的事项还会带改动小字或灰影。
**规则与限制**：
- 只提供周、月两个视图，默认周；翻页用 `planbook.paging` 的上一 / 现在 / 下一（`apps/desktop/src/renderer/skins/bear/control-panel-blocks.tsx:113-141`、`apps/desktop/src/renderer/core/board/use-control-plan.ts:60-66`）。
- 周格子固定四行道（`main/after/guide/self`），下面再单独一行 Anki：今天那格写到期张数和「打开 →」，其他天只写灰字，休息日空着（`apps/desktop/src/renderer/skins/bear/planbook.tsx:23-24,89-181`）。行道名照抄源码：主课 / 课后读 / 按星期读 / 自己读 / Anki（`strings.planbook.lanes`）。
- **代读书不排进格子**：`mode: "proxy"` 的书在「自己读」行和「按星期读」行里都被跳过，不占周 / 月格子（`apps/desktop/src/renderer/core/board/planbook-items.ts:138,167`）。
- 月视图只写每天的主课和按星期读各一行，自己读的书和课后读不逐格列（`apps/desktop/src/renderer/core/board/planbook.ts:105`、`apps/desktop/src/renderer/skins/bear/planbook.tsx:228-282`、`strings.planbook.monthFoot`）。
- 数据来自 `cycle.month`、`calendar.month`、`shelf.list`、`anki.status`，周视图另读 `cycle.overview` 和 `courses.list`（`apps/desktop/src/renderer/core/board/use-planbook.ts:53-66`）；界面不写库。

**背后是谁**：周 / 月视图 [bear/planbook.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/planbook.tsx)；切换与翻页 [bear/control-panel-blocks.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/control-panel-blocks.tsx)；外壳 [bear/control-panel.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/control-panel.tsx)；视图模型 [core/board/planbook.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/board/planbook.ts)；数据种类 `cycle.month`、`calendar.month`、`shelf.list`、`cycle.overview`、`courses.list`。
**相关**：[排期改动标记与「撤销这次改动」](#排期改动标记与「撤销这次改动」) · [总控（面板与今日卡）](/control) · [架构图](https://gongjiyang.github.io/xuegen/graph/)

## 总进度块

**在哪、怎么用**：面板底部「总进度」块（`strings.panel.blockProgress`，说明「只算主课」`blockProgressCaption`）。每门主课一行：课名 + 「done / total」+ 进度条 + 下一节行（`panel.progressNext`/`progressLate`/`progressEnd`/`progressFinished`）+「⋯」菜单；下面是「已停用 n 门」折叠；块底写周期收尾、下个周期和整条路线。
**会发生什么**：点「⋯」里的「停用这门课…」先弹确认框；停用后这门课不再出现在今天、周表格和总进度里，记录、概念页、卡片都保留，随时可在「已停用」里「恢复」（`core/course-stop/strings.ts`）。块底先写「{C1} 按现在的进度 … 收尾（原计划 …）」，再写「下个周期 … 预计 … 开始 · 整条路线预计 … 结束」。
**规则与限制**：
- 只列 `role === "main"` 的课程；停用 / 恢复的细节见课程页（`/course#停用-恢复课程`）。
- 下一节一行：没下一节写「这个周期的课都上完了」；过期的写「下一节 X · 原排 …」；有收尾日再补「最后一节预计 …」（`apps/desktop/src/renderer/skins/bear/control-panel-blocks.tsx:34-47`）。
- 「已停用」为空时不显示；有多个时摘要「已停用 n 门 · 名字…」，每门一个「恢复」（`apps/desktop/src/renderer/skins/bear/course-stop.tsx:85-120`）。
- 数据来自 `cycle.overview`；停用 / 恢复走 `course.stop`/`course.resume`（`apps/desktop/src/main/data/handler.ts:229,267-268`）；面板只读。

**背后是谁**：总进度与菜单 [bear/control-panel-blocks.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/control-panel-blocks.tsx)、[bear/course-stop.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/course-stop.tsx)；文案 [core/course-stop/strings.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/course-stop/strings.ts)；数据种类 `cycle.overview`、`course.stop`、`course.resume`；脚本 [skills/cycle-plan/cycle.mjs](https://github.com/GongJiYang/xuegen/blob/desktop/skills/cycle-plan/cycle.mjs)（`overview`）。
**相关**：[停用 / 恢复课程](/course#停用-恢复课程) · [本周 / 本月块](#本周-本月块) · [架构图](https://gongjiyang.github.io/xuegen/graph/)
