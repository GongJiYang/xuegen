---
order: 50
---

# 书房

> 本页对应功能清单「书房」一组；核对于 2026-12-01，代码提交 be9417b。

这一组是「整本书读到哪」。自己读的书按目录切段、排到每天，面板上看今天读哪几页、这周每天多少页、整本讲到哪；文章和论文另有一个渐进阅读队列。大部分按钮只是把话交给总控，真正改库的是 reading 技能里的脚本。

## 书房

**在哪、怎么用**：非总控会话里是右侧抽屉的「阅读」工具（`strings.tools.reading`，⌘1–⌘5 切换）；总控会话里点书房块的「打开书房 →」开成弹框。自上而下：整本进度表 →「书房 · 计划内」→「导读」→「排队」→「书房 · 计划外」→「文章与摘录」。每本书一块：进度条、进度说明、下一段，再往下可折叠「接下来几天」「课后读已读」「摘录」，「把 n 句做成卡 →」（`strings.reading.shelfCards`）。
**会发生什么**：打开只读，不发消息、不调模型。计划外没有书时显示「还没有。跟总控说「我想读《…》」…」（`shelfFreeEmpty`）；每本书显示「已读 n / N 段 · 每天一段（≤ 10 页）· 预计 … 读完」或导读的「… 导读日读一节（≤ 45 分钟）…」（`shelfMeta`/`shelfGuidedMeta`）。摘录按句列原句和页码，待做卡的标「待做卡」。
**规则与限制**：
- 书分四种槽位：`slot: planned` 的在读一本进「计划内」，`slot: free` 的在读一本进「计划外」，`slot: guided` 的在读或暂停的按 slug 排序进「导读」，`status: queued` 的按 `order` 进「排队」（`apps/desktop/src/renderer/core/board/shelf-view.ts:99-128`）。
- 排队书的预计读完日期是从上一本（先计划内，再按 order）往后接，没人在读就从今天算（`apps/desktop/src/renderer/core/board/shelf-view.ts:108-124`）。
- 「接下来几天」只列 `upcoming` 里今天之后的行；「课后读已读」按日期倒序（`apps/desktop/src/renderer/core/board/shelf-view.ts:73-92`）。
- 整本进度表只在弹框里出，抽屉宽度下被 CSS 隐藏（`apps/desktop/src/renderer/skins/bear/shelf-overview.tsx:1-12`）。
- 这一块的数据只来自 `shelf.list`，界面不写库（`apps/desktop/src/main/data/handler.ts:178-186`）。

**背后是谁**：面板 [bear/reading-panel.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/reading-panel.tsx)；书行 [bear/reading-row.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/reading-row.tsx)；纯函数 [core/board/shelf-view.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/board/shelf-view.ts)、[core/board/use-shelf.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/board/use-shelf.ts)；数据种类 `shelf.list`；脚本 [skills/reading/bookshelf.mjs](https://github.com/GongJiYang/xuegen/blob/desktop/skills/reading/bookshelf.mjs)。
**相关**：[打开书房 →](#打开书房-→) · [整本进度表](#整本进度表) · [阅读队列](#阅读队列) · [功能清单的「书房」一组](/FEATURES#书房) · [架构图](https://gongjiyang.github.io/xuegen/graph/)

## 打开书房 →

**在哪、怎么用**：总控「书房」块块头右侧的「打开书房 →」（`strings.panel.shelfOpen`）；点了在总控会话里浮出一个弹框，标题「书房」（`strings.panel.blockShelf`）、副标题说明（`strings.panel.shelfDialogCaption`）、右上「关闭」（`strings.panel.dialogClose`）。非总控会话里同样的工具是抽屉页签，不是弹框。
**会发生什么**：弹框里嵌的就是「阅读」工具：整本进度表、计划内 / 导读 / 排队 / 计划外各书、文章队列都在。弹框不新开会话、不改库。
**规则与限制**：
- 按钮只调 `openTool("reading")`，没有别的逻辑（`apps/desktop/src/renderer/core/board/use-control-planbook.ts:274`）。
- 弹框标题和说明只在 `dialogTool === "reading"` 时显示（`apps/desktop/src/renderer/skins/bear/shell.tsx:298-305`）。
- 说明文案写「自读每天一段（≤ 10 页）」，但现行规矩是自读一段 **≤ 20 页**、书房每天合计 ≤ 30 页（`skills/reading/SKILL.md:47`、`skills/reading/bookshelf.mjs:388-389`）——这条界面文案未更新，以规矩为准（`apps/desktop/src/renderer/core/strings.ts:1035`）。
- 抽屉宽度下不显示整本进度表，见上节。

**背后是谁**：书房块外壳 [bear/control-shelf.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/control-shelf.tsx)；弹框与抽屉 [bear/shell.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/shell.tsx)；装配 [core/board/use-control-planbook.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/board/use-control-planbook.ts)；数据种类 `shelf.list`。
**相关**：[书房](#书房-1) · [整本进度表](#整本进度表) · [功能清单的「书房」一组](/FEATURES#书房) · [架构图](https://gongjiyang.github.io/xuegen/graph/)

## 加一本书

**在哪、怎么用**：总控书房块块头的「加一本书」（`strings.panel.shelfAdd`）就地开一个小框，只填三样：书（书名或 PDF 路径，`form.book`）、读法（自读 / 导读，`form.modes`）、目标日期（可不填，`form.target`）；「让学根排一下」（`form.send`）发出，「取消」（`form.cancel`）关掉。
**会发生什么**：点发送只把提示词交给总控（`addBookPrompt`），界面没写库。学根按 reading 技能读目录、写草稿 `wiki/shelf/.drafts/<slug>.md`、跑 `draft check`，然后在右栏动态里出一张草稿卡（`control-feed.tsx` 末尾挂 `<DraftCard>` 组件）。放得下时卡标题「《X》这样读」（`headingFits`）：一句话总结 + 前 3 段的分段表 +「为什么」+「加上以后每天合计最多 n 页（上限 30 页）」；放不下时标题「《X》放不下，选一种」（`headingChoose`）并给几种排法单选。按钮「照这样排」或「照选的排」（`accept`/`acceptChosen`）、「改一改…」（`edit`）、「不加了」（`drop`）。
**规则与限制**：
- 表单只三样；目标日期要么空，要么必须是 `YYYY-MM-DD`（`apps/desktop/src/renderer/skins/bear/control-shelf.tsx:155-172`）。slug 由书名或 PDF 文件名推，学根可改（同段）。
- 自读一段 ≤ 20 页（`SEGMENT_CAP`），书房每天合计 ≤ 30 页（`DAILY_CAP`）（`apps/desktop/src/renderer/core/shelf-draft/view.ts:15-17`、`skills/reading/bookshelf.mjs:388-389`）；草稿有超段问题时接受钮禁用（`apps/desktop/src/renderer/skins/bear/draft-card.tsx:97`）。
- 四种排法：照这样排 / 只排在读得少的日子 / 排队等前一本 / 照每天读先不管上限（`as-is`/`light-days`/`queue`/`ignore-cap`，`apps/desktop/src/renderer/core/shelf-draft/strings.ts:20-25`）。
- 接受走 `shelf.draftAccept` → `bookshelf.mjs draft accept --option`，把草稿搬进书房并删草稿（`apps/desktop/src/renderer/core/board/use-shelf.ts:38-52`、`skills/reading/bookshelf.mjs:1867-1928`）；同时把科目页那行从「◌ 未制定计划」改成「○ 已排期」并补书房链接（`skills/reading/bookshelf.mjs:1912`、`skills/reading/shelf-subject.mjs:9-10,22-47`）。
- 「改一改…」不写字、不发消息，只把光标放到对话输入框（`apps/desktop/src/renderer/skins/bear/draft-card.tsx:18-23`）；「不加了」→ `draft drop` 只删草稿（`skills/reading/bookshelf.mjs:1930-1942`）。
- `bookshelf.mjs` 没有顶层 `add` 命令，`add` 只是 `after` 的子命令（`skills/reading/bookshelf.mjs:15,21`）。

**背后是谁**：表单与书房块 [bear/control-shelf.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/control-shelf.tsx)；草稿卡 [bear/draft-card.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/draft-card.tsx)；卡片视图 [core/shelf-draft/view.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/shelf-draft/view.ts)、[core/shelf-draft/use-drafts-panel.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/shelf-draft/use-drafts-panel.ts)；提示词 [core/board/control-prompts.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/board/control-prompts.ts)；数据种类 `shelf.drafts`、`shelf.draftAccept`、`shelf.draftDrop`；脚本 [skills/reading/bookshelf.mjs](https://github.com/GongJiYang/xuegen/blob/desktop/skills/reading/bookshelf.mjs)、[skills/reading/shelf-subject.mjs](https://github.com/GongJiYang/xuegen/blob/desktop/skills/reading/shelf-subject.mjs)。
**相关**：[打开书房 →](#打开书房-→) · [整本进度表](#整本进度表) · [功能清单的「书房」一组](/FEATURES#书房) · [架构图](https://gongjiyang.github.io/xuegen/graph/)

## 整本进度表

**在哪、怎么用**：书房**弹框**最上面（抽屉宽度下被 CSS 隐藏，`shelf-overview.tsx` 文件头）。先是一条按书切换的按钮条「选一本书」（`shelfOverviewStrings.pick`），选中的书显示书名 + 目标行（`target`，没设就写「没设目标日期」）→ 三行对照（`lanes`：主课讲 / 课后读 / 自读；导读书只有一行导读）→ 逐节表（`columns`：章节 / 页 / 各读法）→ 底部「这本不读 · 留到 …」（`skip`）。
**会发生什么**：默认选中书房列表第一本；切换书就重新读那一本。表格默认只开今天那一节和后面 6 节，其余折成「另外 n 节」（`fold`），点「展开 / 收起」（`expand`/`collapse`）看全表。都只读，不改任何文件。
**规则与限制**：
- 书单来自 `shelf.list`，与书房各块同一份；用户没选就显示第一个页签（`apps/desktop/src/renderer/core/shelf-overview/use-shelf-overview.ts:20-40`）。
- 折叠窗口是今天 + 后面 6 节（`FOLD_WINDOW = 6`，`apps/desktop/src/renderer/core/shelf-overview/view.ts:55,137`）。
- 课次来自 `wiki/courses/*.md` 里链着 `[[shelf/<slug>]]` 的课程页排期表，今天开课就整体投影（`skills/reading/shelf-overview.mjs:1-10`）。
- 只读，不写文件（`skills/reading/shelf-overview.mjs:3`）；数据种类 `shelf.overview`（`apps/desktop/src/main/data/handler.ts:189-190`）。

**背后是谁**：界面 [bear/shelf-overview.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/shelf-overview.tsx)；纯函数 [core/shelf-overview/view.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/shelf-overview/view.ts)、[core/shelf-overview/summary.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/shelf-overview/summary.ts)；数据种类 `shelf.overview`；脚本 [skills/reading/shelf-overview.mjs](https://github.com/GongJiYang/xuegen/blob/desktop/skills/reading/shelf-overview.mjs)。
**相关**：[书房](#书房-1) · [打开书房 →](#打开书房-→) · [功能清单的「书房」一组](/FEATURES#书房) · [架构图](https://gongjiyang.github.io/xuegen/graph/)

## 这周每天读多少页

**在哪、怎么用**：**总控书房块顶部**，`control-panel.tsx` 里挂 `<ShelfWeekStrip>`（书房弹框里没有这张图）。七根叠起来的小柱，一天一根；柱顶是当天页数，虚线是每天上限（`shelfWeekStrings.cap`「每天 n 页」），底下是星期。点某根柱子，图下方显示那天读了哪几本、各多少页（`detail`）；图例每行「{书} {读法}」（`legend`），第 5 本起合成「其他」（`other`）。
**会发生什么**：柱高按这一周最大的一天和上限里取大的那个做比例（`scaleOf`）。读的日子总结成「这周每天读 a–b 页，都不超过 30 页」或「… n 天超过 30 页」（`summary`）；这周没排书时显示「这周没有排书」（`empty`）。
**规则与限制**：
- 颜色按书走、不按柱高走：这周的书按书房里开读早的（`started` 升序，再按 slug）排，前 4 本依次 1–4，其余合成颜色 0「其他」；不在书房列表里的排后面（`apps/desktop/src/renderer/core/shelf-week/view.ts:54-70,124-143,147-153`）。
- 上限 `cap` 来自 `shelf.week`；脚本只报告、不拦（`skills/reading/bookshelf.mjs:41`、`skills/reading/bookshelf.mjs:19`）。
- 书房每天合计 ≤ 30 页（自读 + 导读，课后读不算），超过的柱子标 `over`（`skills/reading/bookshelf.mjs:389`、`apps/desktop/src/renderer/core/shelf-week/view.ts:99-106`）。
- 只在总控面板顶部，书房页/弹框没有（`apps/desktop/src/renderer/skins/bear/control-panel.tsx:248`、`skills/reading/bookshelf.mjs:19`）。

**背后是谁**：界面 [bear/shelf-week.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/shelf-week.tsx)；纯函数 [core/shelf-week/view.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/shelf-week/view.ts)；装配 [core/board/use-control-panel.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/board/use-control-panel.ts)；数据种类 `shelf.week`；脚本 [skills/reading/bookshelf.mjs](https://github.com/GongJiYang/xuegen/blob/desktop/skills/reading/bookshelf.mjs)（`week`）。
**相关**：[书房](#书房-1) · [暂停 / 恢复 / 设目标日期 / 改读法](#暂停-恢复-设目标日期-改读法) · [功能清单的「书房」一组](/FEATURES#书房) · [架构图](https://gongjiyang.github.io/xuegen/graph/)

## 暂停 / 恢复 / 设目标日期 / 改读法

**在哪、怎么用**：总控书房块每本书行下面是三个**文字链**，不是 ⋯ 菜单：「暂停 / 恢复」（`strings.panel.bookPause`/`bookResume`）、「改读法」（`panel.bookMode`）、「设目标日期 / 改目标」（`panel.bookTarget`/`bookTargetChange`）。「改读法」就地展开三选一（自读 / 导读 / 换个节奏，`shelfDraftStrings.mode.options`），点「好」（`mode.ok`）才发话；「设目标日期」就地展开日期框 +「确定」（`targetSave`），已设目标的还多一个「清除目标」（`targetClear`）。
**会发生什么**：四个动作都只把提示词交给总控（`control-prompts.ts` 的 `pausePrompt`/`resumePrompt`/`changeModePrompt`/`setTargetPrompt`），学根按技能跑脚本改书页。暂停 = 停在当前进度、不再往后排；恢复 = 明天接着读同一段、不跳段；改读法 = 改 `slot`/`pace`/`days` 等并重画排期；设目标只写 `target`，看进度时多出「目标 …」和晚几天。
**规则与限制**：
- 三个链接只对 `kind === "book"` 的行显示（`apps/desktop/src/renderer/skins/bear/control-shelf.tsx:36-85`）。
- 改读法的“换个节奏”会先问一周读几天、一段多大，再改 `days` 与 `## 分段`，一段仍 ≤ 20 页、已读过的段不动（`apps/desktop/src/renderer/core/board/control-prompts.ts:61-84`）。
- 目标日期只用来对比，不为赶目标加页数、不改每天一段的规矩（`skills/reading/SKILL.md:49`，`apps/desktop/src/renderer/core/board/control-prompts.ts:86-99`）。
- 日期框只接受 `YYYY-MM-DD` 且能解析的日期，否则显示 `targetInvalid`（`apps/desktop/src/renderer/skins/bear/control-shelf.tsx:258-262`）。
- 暂停 / 恢复脚本是 `bookshelf.mjs pause|resume`（`skills/reading/SKILL.md:47`、`skills/reading/bookshelf.mjs:11-12`）。

**背后是谁**：界面 [bear/control-shelf.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/control-shelf.tsx)（`ShelfList`/`ModeMenu`/`TargetEditor`）；提示词 [core/board/control-prompts.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/board/control-prompts.ts)；数据种类 提示词（没有直接写库）；脚本 [skills/reading/bookshelf.mjs](https://github.com/GongJiYang/xuegen/blob/desktop/skills/reading/bookshelf.mjs)（`pause`/`resume`/`target`）。
**相关**：[书房](#书房-1) · [这周每天读多少页](#这周每天读多少页) · [功能清单的「书房」一组](/FEATURES#书房) · [架构图](https://gongjiyang.github.io/xuegen/graph/)

## 导读

**在哪、怎么用**：**没有专门的导读会话**。今天的导读段出现在今日卡「阅读」组，前缀「导读 · 」（`strings.control.card.guidedPrefix`），副行「第 n / N 节」，设了限时再加「≤ 45 分钟」（`guidedSub`）。右边「陪读 →」（`accompany`）开一个陪读会话，或点「读完这段」（`shelfDone`）勾掉。排期看计划本本周格「导读」道（`planbook.lanes.guide`）和书房「导读」区（`reading.shelfGuided`）。
**会发生什么**：勾「读完这段」走和自读同一条 `shelfDone` → `bookshelf.mjs done`，导读书一天可读两段、读完不开下一本。陪读会话只是陪读懂这几页：先给这段的地图，再逐块读，不考、不记、不收课。
**规则与限制**：
- 导读书书页 `slot: guided`，另有 `days`（哪几个星期读）、`limit`（每次 ≤ 45 分钟，只作提示）；一段 = `## 分段` 里的一行，不按 20 页切、不受 20 页限（`skills/reading/SKILL.md:48`、`skills/reading/bookshelf.mjs:36-38`）。
- 导读书「做完」只记在书房：读完用户自己勾，陪读不记完成、不收课（`skills/reading/SKILL.md:48,72-78`）。
- 同一天自读只能记一段，导读书不受此限、一日可读两段（`skills/reading/bookshelf.mjs:10`）。
- 今日卡的导读行和自读行同一套行结构，只是前缀与副行不同（`apps/desktop/src/renderer/core/board/control-card-rows.ts:82-84,160-178`）。
- 排期算法在 `shelf-guided.mjs`，由 `bookshelf.mjs` 命令层调用（`skills/reading/SKILL.md:48`、`apps/desktop/src/main/data/handler.ts:177`）。

**背后是谁**：今日卡 [bear/control-card.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/control-card.tsx)；行 [core/board/control-card-rows.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/board/control-card-rows.ts)；计划本 [bear/planbook.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/planbook.tsx)；数据种类 `shelf.today`；脚本 [skills/reading/shelf-guided.mjs](https://github.com/GongJiYang/xuegen/blob/desktop/skills/reading/shelf-guided.mjs)、[skills/reading/bookshelf.mjs](https://github.com/GongJiYang/xuegen/blob/desktop/skills/reading/bookshelf.mjs)。
**相关**：[书房](#书房-1) · [课后读](#课后读) · [功能清单的「书房」一组](/FEATURES#书房) · [架构图](https://gongjiyang.github.io/xuegen/graph/)

## 课后读

**在哪、怎么用**：今日卡「阅读」组的「课后读 · …」行（`strings.control.card.afterReadPrefix`），点「读完了」（`afterRead`）勾掉，10 秒内还能「撤销」（`undo`）；右侧「陪读 →」也可以开陪读。列表同时出现在书房书块和计划本「课后读」道（`planbook.lanes.after`）。
**会发生什么**：勾「读完了」先等 10 秒撤销窗，再调 `shelf.afterDone` → `bookshelf.mjs after done`，只改书页 `## 课后读` 那一行（末尾加「读于 YYYY-MM-DD」）并在 `## 读书记录` 加一行，不算读完一段、不调模型。课讲完后由收课把条目写进书页；读过的核心页照读不跳，今日卡读到那几页会提一句。
**规则与限制**：
- 撤销窗 10 秒（`UNDO_WINDOW_MS = 10_000`，`apps/desktop/src/renderer/core/board/use-control-card.ts:36`）。
- 行来自计划本某天的到期阅读 + 书页 `## 课后读` 里更早的未勾行，按课程 slug 合并（`apps/desktop/src/renderer/core/board/control-card.ts:230-300`）；写入只走 `shelf.afterDone`（`apps/desktop/src/main/data/shelf-after-done.ts:1-20`）。
- 书页每行 `- [ ] <标签> · pp.<页码列表> · <课程slug> · <排在哪天>`，勾掉后多 ` · 读于 <日期>`（`skills/reading/bookshelf.mjs:33`）。
- 收课时用 `after add` 写入，`## 课后读` 在 `## 排期` 之后；课后读不再写进课程页（`skills/reading/SKILL.md:60-61`）。
- 核心页照读不跳，今日卡读到这几页时提一句（`skills/reading/SKILL.md:60`）。

**背后是谁**：今日卡 [bear/control-card.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/control-card.tsx)；行数据 [core/board/control-card.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/board/control-card.ts)；写入 [main/data/shelf-after-done.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/main/data/shelf-after-done.ts)；数据种类 `shelf.afterDone`；脚本 [skills/reading/bookshelf.mjs](https://github.com/GongJiYang/xuegen/blob/desktop/skills/reading/bookshelf.mjs)（`after`）、[skills/reading/shelf-after.mjs](https://github.com/GongJiYang/xuegen/blob/desktop/skills/reading/shelf-after.mjs)。
**相关**：[导读](#导读) · [摘几句 → 做成卡](#摘几句-→-做成卡) · [功能清单的「书房」一组](/FEATURES#书房) · [架构图](https://gongjiyang.github.io/xuegen/graph/)

## 摘几句 → 做成卡

**在哪、怎么用**：今日卡上一行已经记下读完的阅读，点「摘几句」（`strings.control.card.extract`）就地开小表单：页码（`extractPage`）+ 原句（`extractText`），「存进书页」（`extractSave`）/「取消」。攒了几句后，书房书块底部「把 n 句做成卡 →」（`strings.reading.shelfCards`）把话交给总控起草卡片。
**会发生什么**：存一句 → `shelf.extract` → `bookshelf.mjs extract`，在书页 `## 摘录` 追加 `- p.<页>: <原句> #待做卡`，只存原句和页码、不调模型。点「把 n 句做成卡 →」发出 `shelfCardsPrompt`，学根按做卡规则起草、在回复里列草稿；用户确认后写进 Anki 牌组「`书房::<短名>`」，再跑 `bookshelf.mjs card` 把这几句标成 `#卡/<日期>`。
**规则与限制**：
- 摘录只存原句和页码，不调模型（`apps/desktop/src/renderer/core/strings.ts:380`、`skills/reading/SKILL.md:62`）。
- 书页 `## 摘录` 每行 `- p.<页>: <原句> <标记>`，标记是 `#待做卡` 或 `#卡/<日期>`（`skills/reading/bookshelf.mjs:34`）。
- 做卡：一句原文出 0–2 张，只在回复里列草稿、用户说可以前不写库；写完先同步 Anki 再 `bookshelf.mjs card`（`skills/reading/SKILL.md:63-66`）。
- 数据种类 `shelf.extract` 有界面调用；`shelf.card` 这个种类存在，但渲染层从不发它——标已做卡是学根自己跑脚本（`apps/desktop/src/main/data/handler.ts:195-214`）。

**背后是谁**：今日卡表单 [bear/control-card.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/control-card.tsx)；书房书块 [bear/reading-panel.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/reading-panel.tsx)；写入 hook [core/board/use-shelf.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/board/use-shelf.ts)；数据种类 `shelf.extract`；脚本 [skills/reading/bookshelf.mjs](https://github.com/GongJiYang/xuegen/blob/desktop/skills/reading/bookshelf.mjs)（`extract`/`card`）、[skills/wiki-save](https://github.com/GongJiYang/xuegen/blob/desktop/skills/wiki-save)。
**相关**：[书房](#书房-1) · [课后读](#课后读) · [阅读队列](#阅读队列) · [功能清单的「书房」一组](/FEATURES#书房) · [架构图](https://gongjiyang.github.io/xuegen/graph/)

## 阅读队列

**在哪、怎么用**：阅读工具下半「文章与摘录」（`strings.reading.shelfArticles`）一栏。输入框贴库内路径或网址（`reading.addPlaceholder`），选优先级 高 / 中 / 低（`priorityHigh`/`Medium`/`Low`），勾「今天就读」（`readToday`），按钮「加入」（`reading.add`）；贴的是网址时按钮变「剪藏」（`clip`）。队列分「今天该读」（`todayCaption`）和「之后」（`later`）。`/加入阅读` 命令直接开阅读工具并把光标放进输入框（`commands.addReading`）。
**会发生什么**：贴路径点「加入」→ `reading.add` → `reading-queue.mjs add`，写阅读页 `wiki/reading/<slug>.md` 并排到期日；贴网址点「剪藏」不发数据写，只发提示词让学根剪藏到 `clippings/` 再入队。「今天该读」每行有「推迟」（`postpone`）/「接着读」（`readOn`）/「读完」（`done`）；「接着读」就地填位置再点「记录」（`positionSave`）。「之后」只读。
**规则与限制**：
- 原文必须在 `raw/`、`clippings/` 或 `wiki/knowledge/sources/` 下（`skills/reading/reading-queue.mjs:269-275`）；同 slug 已存在会拒（`skills/reading/reading-queue.mjs:298-300`）。
- 优先级默认 `medium`；「今天就读」到期日就是今天，否则高优先级今天、中/低明天（`skills/reading/reading-queue.mjs:297-303`）。默认间隔 `interval_days: 1`（`skills/reading/reading-queue.mjs:318`）。
- 到期标签：今天 / 逾期 N 天 / `MM-DD 周X` / 未排期（`apps/desktop/src/renderer/core/board/reading-due.ts:37-49`）。
- 同日到期视为该读；`reading.today` 默认取 10 条（`apps/desktop/src/renderer/core/board/use-reading.ts:26`）。
- 加 / 复习都带进行中锁，连点只发一次（`apps/desktop/src/renderer/core/board/use-reading.ts:88-135`）。
- 界面阅读页只存摘录与位置；排期只经 `reading-queue.mjs`（`skills/reading/SKILL.md:18`）。

**背后是谁**：面板 [bear/reading-panel.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/reading-panel.tsx)、[bear/reading-row.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/reading-row.tsx)；hook [core/board/use-reading.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/board/use-reading.ts)、[core/board/reading-due.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/board/reading-due.ts)；数据种类 `reading.add`、`reading.queue`、`reading.today`、`reading.stats`、`reading.sources`；脚本 [skills/reading/reading-queue.mjs](https://github.com/GongJiYang/xuegen/blob/desktop/skills/reading/reading-queue.mjs)。
**相关**：[书房](#书房-1) · [摘几句 → 做成卡](#摘几句-→-做成卡) · [功能清单的「书房」一组](/FEATURES#书房) · [架构图](https://gongjiyang.github.io/xuegen/graph/)
