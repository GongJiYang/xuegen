---
order: 50
---

# 书房

> 本页对应功能清单「书房」一组；核对于 2026-12-04，代码提交 6d17db4。

这一组是「整本书读到哪」，加上论文。每本书一种读法（自己读 / 代读 / 跟课读）、一个做卡开关；论文收进书房待读，点了才读，不排日子。阅读面板只管书；论文只在总控书房块的「论文」页签里。大部分按钮只是把话交给总控，真正改库的是 reading 技能里的脚本。

## 书房

**在哪、怎么用**：非总控会话里是右侧抽屉的「阅读」工具（`strings.tools.reading`，⌘1–⌘5 切换，`apps/desktop/src/renderer/skins/bear/shell.tsx:166-186`）；总控会话里点书房块的「打开书房 →」开成弹框。自上而下：整本进度表 →「书房 · 在读」→「按星期读」→「排队」→「代读」→「书房 · 也在读」。每本书一块：进度条、进度说明、下一段，再往下可折叠「接下来几天」「课后读已读」「摘录」，「把 n 句做成卡 →」；「代读」节每行是书名 + 代读标签 + 要点进度，写过要点的行尾有「看要点 →」（`shelfReadingStrings.dialogProxy`/`viewDigestArrow`；`apps/desktop/src/renderer/core/strings.ts:207-214`、`apps/desktop/src/renderer/core/strings.ts:740-767`、`apps/desktop/src/renderer/core/shelf-reading/strings.ts:33-35`、`apps/desktop/src/renderer/skins/bear/reading-panel.tsx:80-170`）。
**会发生什么**：打开只读，不发消息、不调模型。计划外没有书时显示「还没有。跟总控说「我想读《…》」…」（`shelfFreeEmpty`）；每本书显示「已读 n / N 段 · 每天一段（≤ 20 页）· 预计 … 读完」或按星期读的「… 按星期读，一次一节 · 预计 … 读完」（`shelfMeta`/`shelfGuidedMeta`）。摘录按句列原句和页码，待做卡的标「待做卡」。
**规则与限制**：
- 书分四种槽位：`slot: planned` 的在读一本进「书房 · 在读」，`slot: free` 的在读一本进「书房 · 也在读」，`slot: guided` 的在读或暂停的按 slug 排序进「按星期读」，`status: queued` 的按 `order` 进「排队」；跟课读、代读的书不进这四节（`apps/desktop/src/renderer/core/board/shelf-view.ts:112-133`）。
- 代读的书（`mode: proxy`、在读或暂停）单列一节「代读」，排在「排队」后，按 slug 排序；meta 是「要点 n / N 段 · 下一段 …」，写完就只有前半句（`apps/desktop/src/renderer/core/board/shelf-view.ts:135-148`、`apps/desktop/src/renderer/skins/bear/reading-panel.tsx:129-154`）。
- 「看要点 →」（`viewDigestArrow`）只在写过要点的代读书行尾出；点它先关弹框，再在右栏阅读框打开最近那段要点（`apps/desktop/src/renderer/skins/bear/reading-panel.tsx:142-149`、`apps/desktop/src/renderer/core/board/use-digest-reader.ts:27-37`）。
- 排队书的预计读完日期是从上一本（先计划内，再按 order）往后接，没人在读就从今天算（`apps/desktop/src/renderer/core/board/shelf-view.ts:108-124`）。
- 「接下来几天」只列 `upcoming` 里今天之后的行；「课后读已读」按日期倒序（`apps/desktop/src/renderer/core/board/shelf-view.ts:84-93`）。
- 自读的书块不画读法标签；代读节每行带「代读」小标签（`bear-cp-tag is-proxy`）；跟课读教材不进这个面板的书单（`apps/desktop/src/renderer/skins/bear/reading-panel.tsx:15-77`、`apps/desktop/src/renderer/skins/bear/reading-panel.tsx:137-139`、`apps/desktop/src/renderer/core/board/shelf-view.ts:114`）。
- 整本进度表只在弹框里出，抽屉宽度下被 CSS 隐藏（`apps/desktop/src/renderer/skins/bear/shelf-overview.tsx:1-12`）。
- 这一块的数据只来自 `shelf.list`，界面不写库（`apps/desktop/src/main/data/handler.ts:146`）。

**背后是谁**：面板 [bear/reading-panel.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/reading-panel.tsx)；纯函数 [core/board/shelf-view.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/board/shelf-view.ts)、[core/board/use-shelf.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/board/use-shelf.ts)；数据种类 `shelf.list`；脚本 [skills/reading/bookshelf.mjs](https://github.com/GongJiYang/xuegen/blob/desktop/skills/reading/bookshelf.mjs)。
**相关**：[打开书房 →](#打开书房-→) · [三种读法与改读法](#三种读法与改读法) · [论文](#论文) · [功能清单的「书房」一组](/FEATURES#书房) · [架构图](https://gongjiyang.github.io/xuegen/graph/)

## 打开书房 →

**在哪、怎么用**：总控「书房」块块头右侧的「打开书房 →」（`strings.panel.shelfOpen`）；块头旁边还有一行说明「n 本在读 · m 篇待读」（`shelfReadingStrings.caption`，没有待读论文时只写「n 本在读」）。点了在总控会话里浮出一个弹框，标题「书房」（`strings.panel.blockShelf`）、副标题说明（`strings.panel.shelfDialogCaption`）、右上「关闭」（`strings.panel.dialogClose`）。非总控会话里同样的工具是抽屉页签，不是弹框（`apps/desktop/src/renderer/core/shelf-reading/strings.ts:33-37`、`apps/desktop/src/renderer/core/strings.ts:1015-1018`、`apps/desktop/src/renderer/skins/bear/control-panel.tsx:240-251`、`apps/desktop/src/renderer/skins/bear/shell.tsx:290-310`）。
**会发生什么**：弹框里嵌的就是「阅读」工具：整本进度表、书房 · 在读 / 按星期读 / 排队 / 代读 / 书房 · 也在读各书。弹框不新开会话、不改库。论文不在弹框里——论文只在总控书房块的「论文」页签（`apps/desktop/src/renderer/skins/bear/control-shelf-tabs.tsx:67-75`、`apps/desktop/src/renderer/skins/bear/reading-panel.tsx:80-170`）。
**规则与限制**：
- 按钮只调 `openTool("reading")`；「主课教材（跟课读）」行的书名也是入口：点它先在弹框切书按钮条上 `select(slug)` 选中这本，再 `openTool("reading")` 开弹框（`apps/desktop/src/renderer/skins/bear/control-panel.tsx:240-251`、`apps/desktop/src/renderer/skins/bear/control-shelf.tsx:86-96`、`apps/desktop/src/renderer/core/board/use-control-planbook.ts:285-289`）。
- 弹框标题和说明只在 `dialogTool === "reading"` 时显示（`apps/desktop/src/renderer/skins/bear/shell.tsx:298-305`）。
- 说明文案现在是「自己读每天一段（≤ 20 页）；按星期读的书一次一节；代读只写要点、不算页数」（`apps/desktop/src/renderer/core/strings.ts:1018`）。
- 抽屉宽度下不显示整本进度表，见上节。

**背后是谁**：书房块外壳 [bear/control-panel.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/control-panel.tsx)；弹框与抽屉 [bear/shell.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/shell.tsx)；数据种类 `shelf.list`。
**相关**：[书房](#书房-1) · [整本进度表](#整本进度表) · [功能清单的「书房」一组](/FEATURES#书房) · [架构图](https://gongjiyang.github.io/xuegen/graph/)

## 加一本书

**在哪、怎么用**：总控书房块「书」页签底部的「加一本书」（`strings.panel.shelfAdd`）就地开一个小框，四样：书（书名或 PDF 路径，`shelfDraftStrings.form.book`）、读法（`form.mode`：自己读 / 代读，`shelfReadingStrings.modes`，下面一行说明「自己读：每天一段读原文，卡住点陪读。」或「代读：学根每天读一段，写进书页「要点」。」`formHintSelf`/`formHintProxy`）、做卡（`shelfReadingStrings.formCards`：关 / 开）、目标日期（可不填，`form.target`）；「排一下」（`shelfReadingStrings.formSendBook`）发出，「取消」（`form.cancel`）关掉（`apps/desktop/src/renderer/skins/bear/control-shelf-tabs.tsx:50-65`、`apps/desktop/src/renderer/skins/bear/control-shelf.tsx:113-221`、`apps/desktop/src/renderer/core/shelf-draft/strings.ts:37-45`、`apps/desktop/src/renderer/core/shelf-reading/strings.ts:14-21`、`apps/desktop/src/renderer/core/shelf-reading/strings.ts:73-84`）。
**会发生什么**：点发送只把提示词交给总控（`addBookPrompt`），界面没写库；提示词里带上读法与做卡，学根写进草稿 frontmatter 的 `mode`、`cards`（`apps/desktop/src/renderer/core/board/control-prompts.ts:62-85`、`skills/reading/SKILL.md:29-34`）。学根按 reading 技能读目录、写草稿 `wiki/shelf/.drafts/<slug>.md`、跑 `draft check`，然后在右栏动态里出一张草稿卡（`apps/desktop/src/renderer/skins/bear/control-feed.tsx:131-132`）。放得下时卡标题「《X》这样读」（`headingFits`）：一句话总结 + 前 3 段的分段表 +「为什么」+「加上以后每天合计最多 n 页（上限 30 页）」；放不下时标题「《X》放不下，选一种」（`headingChoose`）并给几种排法单选。按钮「照这样排」或「照选的排」（`accept`/`acceptChosen`）、「改一改…」（`edit`）、「不加了」（`drop`；`apps/desktop/src/renderer/core/shelf-draft/view.ts:102-150`、`apps/desktop/src/renderer/core/shelf-draft/strings.ts:2-34`、`apps/desktop/src/renderer/skins/bear/draft-card.tsx:16-110`）。
**规则与限制**：
- 表单里读法只有自己读 / 代读两档，没有跟课读（`apps/desktop/src/renderer/skins/bear/control-shelf.tsx:116-117`、`apps/desktop/src/renderer/skins/bear/control-shelf.tsx:167-182`）；目标日期要么空，要么必须是 `YYYY-MM-DD`（`apps/desktop/src/renderer/skins/bear/control-shelf.tsx:137-143`）。slug 由书名推，只是提示词里的建议文件名（`apps/desktop/src/renderer/skins/bear/control-shelf.tsx:141-143`、`apps/desktop/src/renderer/core/board/control-prompts.ts:69-71`）。
- 自读一段 ≤ 20 页（`SEGMENT_CAP`），书房每天合计 ≤ 30 页（`DAILY_CAP`）（`apps/desktop/src/renderer/core/shelf-draft/view.ts:15-17`、`skills/reading/bookshelf.mjs:412-413`）；草稿有超段问题时接受钮禁用（`apps/desktop/src/renderer/skins/bear/draft-card.tsx:97`）。
- 四种排法：照这样排 / 只排在读得少的日子 / 排队等前一本 / 照每天读先不管上限（`as-is`/`light-days`/`queue`/`ignore-cap`，`apps/desktop/src/renderer/core/shelf-draft/strings.ts:20-25`）。
- 接受走 `shelf.draftAccept` → `bookshelf.mjs draft accept --option`，把草稿搬进书房并删草稿（`apps/desktop/src/renderer/core/board/use-shelf.ts:94-109`、`skills/reading/bookshelf.mjs:2202-2263`）；同时把科目页那行从「◌ 未制定计划」改成「○ 已排期」并补书房链接（`skills/reading/bookshelf.mjs:2245-2249`、`skills/reading/shelf-subject.mjs:9-10`、`skills/reading/shelf-subject.mjs:21-47`）。
- 「改一改…」不写字、不发消息，只把光标放到对话输入框（`apps/desktop/src/renderer/skins/bear/draft-card.tsx:20-23`）；「不加了」→ `draft drop` 只删草稿（`apps/desktop/src/renderer/core/board/use-shelf.ts:110-124`、`skills/reading/bookshelf.mjs:2265-2278`）。
- `bookshelf.mjs` 没有顶层 `add` 命令，`add` 只是 `after` 的子命令（`skills/reading/bookshelf.mjs:13`）。

**背后是谁**：表单与书房块 [bear/control-shelf.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/control-shelf.tsx)；草稿卡 [bear/draft-card.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/draft-card.tsx)；卡片视图 [core/shelf-draft/view.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/shelf-draft/view.ts)、[core/shelf-draft/use-drafts-panel.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/shelf-draft/use-drafts-panel.ts)；提示词 [core/board/control-prompts.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/board/control-prompts.ts)；数据种类 `shelf.drafts`、`shelf.draftAccept`、`shelf.draftDrop`；脚本 [skills/reading/bookshelf.mjs](https://github.com/GongJiYang/xuegen/blob/desktop/skills/reading/bookshelf.mjs)、[skills/reading/shelf-subject.mjs](https://github.com/GongJiYang/xuegen/blob/desktop/skills/reading/shelf-subject.mjs)。
**相关**：[打开书房 →](#打开书房-→) · [三种读法与改读法](#三种读法与改读法) · [做卡开关](#做卡开关) · [功能清单的「书房」一组](/FEATURES#书房) · [架构图](https://gongjiyang.github.io/xuegen/graph/)

## 三种读法与改读法

**在哪、怎么用**：每本书一种读法：自己读 / 代读 / 跟课读（`shelfReadingStrings.modes`）。总控书房块每本书行点「改读法」（`strings.panel.bookMode`）就地展开三选一（选单的无障碍名「改读法」`shelfReadingStrings.modeTitle`）：自己读「每天一段读原文，卡住点陪读」/ 代读「学根每天读一段、写要点，你看要点」/ 跟课读「主课教材：只留课后读，不排期」（`modeHints`），点「好」（`ok`）才动，「取消」（`cancel`）收起，另有「换个节奏」（`repace`；`apps/desktop/src/renderer/core/shelf-reading/strings.ts:14-47`、`apps/desktop/src/renderer/core/strings.ts:1059-1066`、`apps/desktop/src/renderer/skins/bear/control-shelf-acts.tsx:12-83`）。
**会发生什么**：选好点「好」直接写书页——界面发 `shelf.mode` → `bookshelf.mjs mode --set self|proxy|course`，不经总控、不调模型（`apps/desktop/src/renderer/core/board/use-control-planbook.ts:250`、`apps/desktop/src/main/data/shelf-reading.ts:15-19`）；书页 `mode:` 改掉、读书记录加一条「改读法：<名字>」、重画 `index.md`（`skills/reading/bookshelf.mjs:1494-1510`）。选「换个节奏」则发提示词给总控，学根先问一周读几天、一段多大，再改 `days` 与 `## 分段` 并重排（`apps/desktop/src/renderer/core/board/control-prompts.ts:89-111`）。书行上的读法标签和进度数字跟着变：代读书显示「要点 n / N 段」（`digestProgress`），其余显示「n / N 段（节）」（`apps/desktop/src/renderer/core/shelf-reading/strings.ts:14-17`、`apps/desktop/src/renderer/core/board/panel.ts:229-249`）。
**规则与限制**：
- 读法是书页 frontmatter 的 `mode: self|proxy|course`，没写就是 `self`；`cards: on|off`，没写就是 `off`（`skills/reading/bookshelf.mjs:33`）。
- 跟课读的书不排期、不进每天页数，只留课后读与摘录；代读的书照常排段，但不算进每天页数（`skills/reading/bookshelf.mjs:33`、`skills/reading/bookshelf.mjs:1800-1803`）。
- 跟课读的书点「读完这段」会被脚本拒：「是跟课读的教材，没有自己的分段；课后读用 after done」；代读的书也拒：「读完一段由 digest save 记」（`skills/reading/bookshelf.mjs:1214-1219`）。
- 跟课读的书不进总控书房块的普通书行，单列一节「主课教材（跟课读）」（`shelfReadingStrings.courseHeading`），每行 meta 是「课后读 n 条没读」或「课后读都读完了」（`courseUnread`）（`apps/desktop/src/renderer/core/board/panel.ts:302-317`、`apps/desktop/src/renderer/skins/bear/control-shelf.tsx:80-92`）。
- 代读书不排进计划本的周格 / 月格（`apps/desktop/src/renderer/core/board/planbook-items.ts:132-138,161-167`）。
- 「换个节奏」的提示词（`changePacePrompt`）只留这一支：先问一周读几天、一段多少页，再改 `days` 与 `## 分段`；原来「改成自读」「改成导读」两支已删——界面改读法直接写 `shelf.mode`，这两支没有入口（`apps/desktop/src/renderer/core/board/control-prompts.ts`、`apps/desktop/src/renderer/skins/bear/control-shelf-acts.tsx:71-80`）。

**背后是谁**：选单 [bear/control-shelf-acts.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/control-shelf-acts.tsx)（`ModeMenu`）；书行 [bear/control-shelf.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/control-shelf.tsx)；文案 [core/shelf-reading/strings.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/shelf-reading/strings.ts)；行数据 [core/board/panel.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/board/panel.ts)；提示词 [core/board/control-prompts.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/board/control-prompts.ts)；数据种类 `shelf.mode`；脚本 [skills/reading/bookshelf.mjs](https://github.com/GongJiYang/xuegen/blob/desktop/skills/reading/bookshelf.mjs)（`mode`）。
**相关**：[书房](#书房-1) · [代读与要点](#代读与要点) · [做卡开关](#做卡开关) · [课后读](#课后读) · [功能清单的「书房」一组](/FEATURES#书房) · [架构图](https://gongjiyang.github.io/xuegen/graph/)

## 代读与要点

**在哪、怎么用**：代读书由学根每天读一段、写要点，**点了才写**。今日卡「阅读」组里每本在读的代读书一行：标题「{短名} · 第 N 段要点」（`shelfReadingStrings.digestRow`），副行「代读 · pp.a–b」（`digestSubTodo`）或「代读 · 学根已读 pp.a–b」（`digestSubDone`），按钮「写今天的要点」（`digestWrite`）或「看要点」（`digestView`）。总控书房块的代读书行上也有「看要点」（只在这一本已经写过要点时出；`apps/desktop/src/renderer/core/shelf-reading/strings.ts:85-91`、`apps/desktop/src/renderer/core/board/control-card-rows.ts:169-196`、`apps/desktop/src/renderer/skins/bear/control-shelf.tsx:47-57`）。
**会发生什么**：点「写今天的要点」把话交给总控（`digestTodayPrompt`），学根跑 `digest next` 取第几段、页码、原文路径，读原文，写四栏要点（`### 一句话`、`### 要点`、`### 跟你在学的`、`### 没读懂 / 存疑`），再 `digest save` 存进书页「## 要点 · 第 N 段　<段名>（pp.a–b）」一节，并像 `done` 一样推进进度（`apps/desktop/src/renderer/core/board/use-control-card.ts:205-216`、`apps/desktop/src/renderer/core/board/control-prompts.ts:179-185`、`skills/reading/bookshelf.mjs:1579-1615`、`skills/reading/SKILL.md:38-43`）。点「看要点」在右栏阅读框里打开那一段的要点，标题「{短名} · 第 N 段要点」（`digestTitle`），并记一笔「已看」（`shelf.digestShow` + `shelf.digestSeen`；`apps/desktop/src/renderer/core/shelf-reading/strings.ts:89-91`、`apps/desktop/src/renderer/core/board/use-digest-reader.ts:27-37`）。
**规则与限制**：
- 要点按顺序写、一天只写一段：`digest save` 要求 `--index` 正好是 `position + 1`，今天这段写过就报「今天这段要点已写过，明天再写下一段」（`skills/reading/bookshelf.mjs:1588-1592`）。
- 计划内 / 计划外槽位的代读书不出「读完这段」按钮，也不进这两类自己读行；按星期读（`slot: guided`）那一支也跳过 `mode: proxy` 的书，代读书改由 `proxyRows` 统一出「写今天的要点」/「看要点」，所以按星期读的代读书不会再出现「读完这段」（`apps/desktop/src/renderer/core/board/control-card-rows.ts:149-160`、`apps/desktop/src/renderer/core/board/control-card-rows.ts:169-197`、`apps/desktop/src/renderer/core/board/control-card-rows.ts:206-219`）。
- 今日卡上已写完要点的那一行，看过之后打勾（`mark: book.digestSeenToday ? "done" : "plan"`，`apps/desktop/src/renderer/core/board/control-card-rows.ts:169-196`）；整本读完就不再出行（`apps/desktop/src/renderer/core/board/control-card-rows.ts:169-196`）。
- 要点写在书页里；`digest show` 回读，`digest seen` 记「要点已看」（`skills/reading/bookshelf.mjs:24-27`、`skills/reading/bookshelf.mjs:2343-2345`）。
- 写完要点后做卡开着就接着提卡片草稿（`skills/reading/SKILL.md:42`）。

**背后是谁**：今日卡行 [core/board/control-card-rows.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/board/control-card-rows.ts)（`proxyRows`）；动作 [core/board/use-control-card.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/board/use-control-card.ts)；要点阅读框 [core/board/use-digest-reader.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/board/use-digest-reader.ts)；提示词 [core/shelf-reading/prompts.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/shelf-reading/prompts.ts)；数据种类 `shelf.today`、`shelf.digestShow`、`shelf.digestSeen`；脚本 [skills/reading/bookshelf.mjs](https://github.com/GongJiYang/xuegen/blob/desktop/skills/reading/bookshelf.mjs)（`digest next / save / seen / show`）。
**相关**：[三种读法与改读法](#三种读法与改读法) · [做卡开关](#做卡开关) · [论文](#论文) · [功能清单的「书房」一组](/FEATURES#书房) · [架构图](https://gongjiyang.github.io/xuegen/graph/)

## 做卡开关

**在哪、怎么用**：每本书一个做卡开关，在总控书房块的书行上：「做卡：开」/「做卡：关」（`shelfReadingStrings.cardsToggle`，按钮文字是**点了以后**的状态：现在关着就写「做卡：开」）。书行 meta 末尾同步显示当前状态「做卡 开」/「做卡 关」（`cardsState`）。「加一本书」表单里也有这一项（关 / 开；`apps/desktop/src/renderer/core/shelf-reading/strings.ts:18-21`、`apps/desktop/src/renderer/core/shelf-reading/strings.ts:73-84`、`apps/desktop/src/renderer/core/board/panel.ts:226-243`、`apps/desktop/src/renderer/skins/bear/control-shelf.tsx:66-73`、`apps/desktop/src/renderer/skins/bear/control-shelf.tsx:184-197`）。
**会发生什么**：点一下直接写书页——界面发 `shelf.cards` → `bookshelf.mjs cards --set on|off`，不经总控、不调模型（`apps/desktop/src/renderer/skins/bear/control-shelf.tsx:66-73`、`apps/desktop/src/renderer/core/board/use-control-planbook.ts:249-253`、`apps/desktop/src/renderer/core/board/use-shelf.ts:155-168`、`apps/desktop/src/main/data/shelf-reading.ts:20-21`、`skills/reading/bookshelf.mjs:1514-1529`）。做卡开着时，学根写完要点 / 用户摘句后**提议** 0–5 张卡草稿，用户确认才写入；关着就不提（`skills/reading/SKILL.md:22`）。
**规则与限制**：
- 开关写的是书页 frontmatter 的 `cards: on|off`，没写就是 `off`（`skills/reading/bookshelf.mjs:33`）。
- 开关只影响「学根主动提卡片草稿」；书房面板里已有的「把 n 句做成卡 →」不受它管（`apps/desktop/src/renderer/skins/bear/reading-panel.tsx:59-72`）。
- 论文也有 `cards`，在「加论文」表单里选（关 / 开），之后可由 `papers.mjs cards` 改；论文行上没有做卡开关按钮（`apps/desktop/src/renderer/skins/bear/control-papers.tsx:84-108`、`apps/desktop/src/renderer/skins/bear/control-papers.tsx:172-185`、`apps/desktop/src/main/data/shelf-reading.ts:49-50`）。
- 开关是即时写库：没有撤销窗，也不发消息（`apps/desktop/src/renderer/core/board/use-shelf.ts:155-168`、`skills/reading/bookshelf.mjs:1514-1529`）。

**背后是谁**：书行 [bear/control-shelf.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/control-shelf.tsx)；文案 [core/shelf-reading/strings.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/shelf-reading/strings.ts)；行数据 [core/board/panel.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/board/panel.ts)；数据种类 `shelf.cards`；脚本 [skills/reading/bookshelf.mjs](https://github.com/GongJiYang/xuegen/blob/desktop/skills/reading/bookshelf.mjs)（`cards`）。
**相关**：[加一本书](#加一本书) · [三种读法与改读法](#三种读法与改读法) · [摘几句 → 做成卡](#摘几句-→-做成卡) · [论文](#论文) · [功能清单的「书房」一组](/FEATURES#书房) · [架构图](https://gongjiyang.github.io/xuegen/graph/)

## 论文

**在哪、怎么用**：总控书房块的「书」/「论文 n」两个页签（`shelfReadingStrings.tabBooks` / `tabPapers`，n 是待读篇数；没有待读就只写「论文」）。论文页签上半「待读」（`inbox`），下半「读完」（`done`）；空时显示「还没有待读的论文。」/「还没有读完的论文。」。待读每行：标题 + 优先级标签（高 / 中 / 低，`priority`）、meta「arXiv 1706.03762 · 15 页 · 12-03 收进来」（`paperMeta`；不是 arXiv 链接写「PDF」，没有页数就省掉那段），行上四个文字链「代读」（`actProxy`）/「自己读」（`actSelf`）/「改优先级」（`actPriority`，就地变三档按钮）/「不读了」（`actDrop`，再点一次变「确定不读了？」`actDropConfirm`）。读完每行：读法标签（代读 / 自己读）、meta「12-01 · 做卡 关」（`paperDoneMeta`）、「看要点」（`digestView`）。页签底部「加论文」（`addPaper`）与「找论文」（`findPaper`；`apps/desktop/src/renderer/skins/bear/control-shelf-tabs.tsx:13-75`、`apps/desktop/src/renderer/skins/bear/control-papers.tsx:47-108`、`apps/desktop/src/renderer/skins/bear/control-papers.tsx:205-277`、`apps/desktop/src/renderer/core/shelf-reading/strings.ts:33-84`）。
**会发生什么**：「加论文」就地开小框（`formPaperTitle`），三样：链接 / 路径（`formPaperLink`，占位「arXiv 链接，或 PDF 路径」）、优先级（`formPaperPriority`）、做卡（`formCards`），下面一行说明「只收进「待读」，不读、不花模型额度。读法到时候在待读里点。」（`formPaperNote`）；「收进来」（`formPaperSend`）把话交给总控，「取消」（`cancel`）关掉，链接空着提示「先填链接或 PDF 路径。」（`formPaperMissing`）。「找论文」发一句「我想找论文。先问我想找什么方向。」。行上「代读」「自己读」发提示词给总控；「改优先级」「不读了」直接写论文页（`papers.priority` / `papers.drop`）；读完那行点「看要点」在右栏阅读框里打开这篇的要点（`papers.show`，副标题「论文要点」`paperDigestSub`；`apps/desktop/src/renderer/skins/bear/control-papers.tsx:113-216`、`apps/desktop/src/renderer/core/shelf-reading/prompts.ts:21-67`、`apps/desktop/src/renderer/core/board/use-papers.ts:26-57`、`apps/desktop/src/renderer/core/board/use-digest-reader.ts:39-43`）。
**规则与限制**：
- 论文一篇一页，在 `wiki/knowledge/sources/<日期>-<slug>.md`，要点写在页里 `## 要点`；**不排日子、不上今日卡**，待读按优先级（高 → 中 → 低）（`skills/reading/SKILL.md:55-56`、`skills/reading/papers.mjs:3-4`）。
- 收进来只收不读：arXiv 链接下载到 `raw/papers/`，本地 PDF 复制进去，读首页取标题、作者、年份、页数，再 `papers.mjs add`；超过 60 页会提醒「这更像一本书，要不要用加一本书」（`skills/reading/SKILL.md:58`）。
- 代读：学根一次读完全文、写五栏要点（`### 要解决什么问题`、`### 怎么做的`、`### 结果`、`### 局限`、`### 跟你在学的`），`papers done --mode proxy`；自己读：先开陪读，用户说读完了再写同样五栏、`done --mode self` 并请用户核对（`skills/reading/SKILL.md:60-61`）。
- 「不读了」要点两次才生效，第二次的确认状态 3 秒后自动收回（`apps/desktop/src/renderer/skins/bear/control-papers.tsx:68-76`）；被丢掉的论文不再列出来（`apps/desktop/src/shared/shelf-reading.ts:48`）。
- 加载中或出错时论文栏只显示「加载中…」（`papersLoading`），底部两个按钮照常在（`apps/desktop/src/renderer/core/board/use-control-planbook.ts:244-249`、`apps/desktop/src/renderer/skins/bear/control-papers.tsx:205-238`）。
- 论文的做卡开关在界面上只出现在「加论文」表单里，行上没有改的按钮（`apps/desktop/src/renderer/skins/bear/control-papers.tsx:84-108`、`apps/desktop/src/renderer/skins/bear/control-papers.tsx:172-185`）；`onPaperCards` 这个回调已接线但没有按钮用它（`apps/desktop/src/renderer/core/shelf-reading/panel.ts:11-12`、`apps/desktop/src/renderer/core/board/use-control-planbook.ts:249-253`）。

**背后是谁**：论文栏 [bear/control-papers.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/control-papers.tsx)；页签 [bear/control-shelf-tabs.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/control-shelf-tabs.tsx)；文案与提示词 [core/shelf-reading/strings.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/shelf-reading/strings.ts)、[core/shelf-reading/prompts.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/shelf-reading/prompts.ts)；hook [core/board/use-papers.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/board/use-papers.ts)、[core/board/use-digest-reader.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/board/use-digest-reader.ts)；数据种类 `papers.list`、`papers.priority`、`papers.cards`、`papers.drop`、`papers.show`；脚本 [skills/reading/papers.mjs](https://github.com/GongJiYang/xuegen/blob/desktop/skills/reading/papers.mjs)。
**相关**：[书房](#书房-1) · [代读与要点](#代读与要点) · [做卡开关](#做卡开关) · [功能清单的「书房」一组](/FEATURES#书房) · [架构图](https://gongjiyang.github.io/xuegen/graph/)

## 整本进度表

**在哪、怎么用**：书房**弹框**最上面（抽屉宽度下被 CSS 隐藏）。先是一条按书切换的按钮条「选一本书」（`shelfOverviewStrings.pick`），按钮上标读法——「书名（跟课读）」「书名（代读 · 排队）」这样（`tab`/`tabTags`）。选中的书显示书名 + 目标行（`target`，跟课读的书写「跟课读」`courseMeta`，没设目标就写「没设目标日期」）→ 对照行（`lanes`：自读书主课讲 / 课后读 / 自己读，按星期读的只一行「按星期读」，跟课读的只有主课讲 + 课后读，代读的只一行「代读」`proxyRow`）→ 逐节表（`columns`：章节 / 页 / 各读法；代读书是章节 / 页 / 代读，每节一格写要点进度）→ 底部「这本不读 · 留到 …」（`skip`；`apps/desktop/src/renderer/skins/bear/shelf-overview.tsx:1-10`、`apps/desktop/src/renderer/skins/bear/shelf-overview.tsx:142-165`、`apps/desktop/src/renderer/core/shelf-overview/strings.ts:2-19`、`apps/desktop/src/renderer/core/shelf-overview/strings.ts:26-52`、`apps/desktop/src/renderer/core/shelf-overview/view.ts:198-238`、`apps/desktop/src/renderer/core/shelf-overview/summary.ts:185-214`）。
**会发生什么**：默认选中书房列表第一本；切换书就重新读那一本。表格默认只开今天那一节和后面 6 节，其余折成「另外 n 节」（`fold`），点「展开 / 收起」（`expand`/`collapse`）看全表。都只读，不改任何文件（`apps/desktop/src/renderer/core/shelf-overview/use-shelf-overview.ts:24-37`、`apps/desktop/src/renderer/core/shelf-overview/view.ts:54-55`、`apps/desktop/src/renderer/core/shelf-overview/view.ts:110-143`、`apps/desktop/src/renderer/skins/bear/shelf-overview.tsx:90-123`、`skills/reading/shelf-overview.mjs:3-7`）。
**规则与限制**：
- 书单来自 `shelf.list`，与书房各块同一份；用户没选就显示第一个页签（`apps/desktop/src/renderer/core/shelf-overview/use-shelf-overview.ts:24-37`、`apps/desktop/src/renderer/core/shelf-overview/view.ts:276-289`）。点总控书房块「主课教材（跟课读）」行的书名会先 `select(slug)` 再开弹框，页签就停在这本上（`apps/desktop/src/renderer/core/board/use-control-planbook.ts:285-289`）。
- 折叠窗口是今天 + 后面 6 节（`FOLD_WINDOW = 6`，`apps/desktop/src/renderer/core/shelf-overview/view.ts:65,185`）；跟课读的书开在第一节还没讲的（`courseIndex`，`apps/desktop/src/renderer/core/shelf-overview/view.ts:129-133`）。
- 「主课讲」「课后读」两列只在书里真有这样的条目时才出（`hasLecture` / `hasAfter`，`apps/desktop/src/renderer/core/shelf-overview/view.ts:214-215`）；按星期读的书只出「按星期读」一列，跟课读的书不出「自己读」列，代读书只出「代读」一列（`apps/desktop/src/renderer/core/shelf-overview/view.ts:198-206`）。
- 代读格一节一个：还没写的节灰「还没写」，读到一半的节「下一段 · 日期」+「要点 n / N 段」，读满没写要点的节「要点 n / N 段」，全读过没要点的节「自己读过 · 日期」，全写过要点的节「✓ 要点 · 日期」并出「看要点」（`digestView`），点它先关弹框、再在右栏阅读框打开这节最近写的那段要点（`proxyCell`，`apps/desktop/src/renderer/core/shelf-overview/view.ts:137-157`、`apps/desktop/src/renderer/skins/bear/shelf-overview.tsx:41-52`）。
- 课次来自 `wiki/courses/*.md` 里链着 `[[shelf/<slug>]]` 的课程页排期表，今天开课就整体投影（`skills/reading/shelf-overview.mjs:6-7`）。
- 只读，不写文件（`skills/reading/shelf-overview.mjs:3`）；数据种类 `shelf.overview`（`apps/desktop/src/main/data/handler.ts:157`）。

**背后是谁**：界面 [bear/shelf-overview.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/shelf-overview.tsx)；纯函数 [core/shelf-overview/view.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/shelf-overview/view.ts)、[core/shelf-overview/summary.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/shelf-overview/summary.ts)；数据种类 `shelf.overview`；脚本 [skills/reading/shelf-overview.mjs](https://github.com/GongJiYang/xuegen/blob/desktop/skills/reading/shelf-overview.mjs)。
**相关**：[书房](#书房-1) · [打开书房 →](#打开书房-→) · [功能清单的「书房」一组](/FEATURES#书房) · [架构图](https://gongjiyang.github.io/xuegen/graph/)

## 这周每天读多少页

**在哪、怎么用**：**总控书房块「书」页签顶部**挂 `<ShelfWeekStrip>`（书房弹框里没有这张图），下面一行「柱子只算自己读的页；代读不占你的时间，不算。」（`shelfReadingStrings.weekNote`）。七根叠起来的小柱，一天一根；柱顶是当天页数，虚线是每天上限（`shelfWeekStrings.cap`「每天 n 页」），底下是星期。点某根柱子，图下方显示那天读了哪几本、各多少页（`detail`）；图例每行是书名（`legend`），第 5 本起合成「其他」（`other`；`apps/desktop/src/renderer/skins/bear/control-shelf-tabs.tsx:50-53`、`apps/desktop/src/renderer/skins/bear/shelf-week.tsx:13-57`、`apps/desktop/src/renderer/core/shelf-reading/strings.ts:38`、`apps/desktop/src/renderer/core/shelf-week/strings.ts:2-12`、`apps/desktop/src/renderer/core/shelf-week/view.ts:83-143`）。
**会发生什么**：柱高按这一周最大的一天和上限里取大的那个做比例（`scaleOf`）。读的日子总结成「这周每天读 a–b 页，都不超过 30 页」或「… n 天超过 30 页」（`summary`）；这周没排书时显示「这周没有排书」（`empty`；`apps/desktop/src/renderer/core/shelf-week/view.ts:78-81`、`apps/desktop/src/renderer/core/shelf-week/view.ts:124-143`、`apps/desktop/src/renderer/core/shelf-week/strings.ts:10-12`）。
**规则与限制**：
- 颜色按书走、不按柱高走：这周的书按书房里开读早的（`started` 升序，再按 slug）排，前 4 本依次 1–4，其余合成颜色 0「其他」；不在书房列表里的排后面（`apps/desktop/src/renderer/core/shelf-week/view.ts:54-70`、`apps/desktop/src/renderer/core/shelf-week/view.ts:124-143`、`apps/desktop/src/renderer/core/shelf-week/view.ts:146-151`）。
- 上限 `cap` 来自 `shelf.week`；脚本只报告、不拦（`skills/reading/bookshelf.mjs:1825-1826`、`skills/reading/bookshelf.mjs:1848`）。
- 只算**自己读**的在读书（`mode` 不是 `self` 的书整本不进这张图），每天合计 ≤ 30 页，超过的柱子标 `over`（`skills/reading/bookshelf.mjs:1800-1803`、`skills/reading/bookshelf.mjs:1848`）。
- 只在总控书房块的「书」页签，书房页 / 弹框没有（`apps/desktop/src/renderer/skins/bear/control-shelf-tabs.tsx:52-53`）。

**背后是谁**：界面 [bear/shelf-week.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/shelf-week.tsx)；纯函数 [core/shelf-week/view.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/shelf-week/view.ts)；装配 [core/board/use-control-planbook.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/board/use-control-planbook.ts)；数据种类 `shelf.week`；脚本 [skills/reading/bookshelf.mjs](https://github.com/GongJiYang/xuegen/blob/desktop/skills/reading/bookshelf.mjs)（`week`）。
**相关**：[书房](#书房-1) · [暂停 · 恢复 · 设目标日期](#暂停-·-恢复-·-设目标日期) · [功能清单的「书房」一组](/FEATURES#书房) · [架构图](https://gongjiyang.github.io/xuegen/graph/)

## 暂停 · 恢复 · 设目标日期

**在哪、怎么用**：总控书房块每本书行下面是**文字链**，不是 ⋯ 菜单：「暂停 / 恢复」（`strings.panel.bookPause`/`bookResume`）、「改读法」（`panel.bookMode`，见[三种读法与改读法](#三种读法与改读法)）、「设目标日期 / 改目标」（`panel.bookTarget`/`bookTargetChange`）。「设目标日期」就地展开日期框 +「确定」（`targetSave`），已设目标的还多一个「清除目标」（`targetClear`；`apps/desktop/src/renderer/core/strings.ts:1059-1066`、`apps/desktop/src/renderer/skins/bear/control-shelf.tsx:47-76`、`apps/desktop/src/renderer/skins/bear/control-shelf-acts.tsx:86-150`）。
**会发生什么**：暂停 / 恢复 / 设目标都只把提示词交给总控（`pausePrompt`/`resumePrompt`/`setTargetPrompt`），学根按技能跑脚本改书页。暂停 = 停在当前进度、不再往后排；恢复 = 明天接着读同一段、不跳段；设目标只写 `target`，看进度时多出「目标 …」（`apps/desktop/src/renderer/core/board/control-prompts.ts:113-148`、`skills/reading/bookshelf.mjs:8-10`、`skills/reading/SKILL.md:28`）。
**规则与限制**：
- 文字链只对 `kind === "book"` 的行显示；「设目标日期」只对**自己读**的书出，代读书没有（`apps/desktop/src/renderer/skins/bear/control-shelf.tsx:47-76`）。
- 目标日期只用来对比，不为赶目标加页数、不改每天一段的规矩（`skills/reading/SKILL.md:28`，`apps/desktop/src/renderer/core/board/control-prompts.ts:113-126`）。
- 日期框只接受 `YYYY-MM-DD` 且能解析的日期，否则显示 `targetInvalid`（`apps/desktop/src/renderer/skins/bear/control-shelf-acts.tsx:106-110`）。
- 暂停 / 恢复脚本是 `bookshelf.mjs pause|resume`（`skills/reading/bookshelf.mjs:8-10`）。

**背后是谁**：界面 [bear/control-shelf.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/control-shelf.tsx)（`ShelfList`）、[bear/control-shelf-acts.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/control-shelf-acts.tsx)（`TargetEditor`）；提示词 [core/board/control-prompts.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/board/control-prompts.ts)；数据种类 提示词（没有直接写库）；脚本 [skills/reading/bookshelf.mjs](https://github.com/GongJiYang/xuegen/blob/desktop/skills/reading/bookshelf.mjs)（`pause`/`resume`/`target`）。
**相关**：[书房](#书房-1) · [这周每天读多少页](#这周每天读多少页) · [三种读法与改读法](#三种读法与改读法) · [功能清单的「书房」一组](/FEATURES#书房) · [架构图](https://gongjiyang.github.io/xuegen/graph/)

## 按星期读

**在哪、怎么用**：**没有专门的按星期读会话**。今天的按星期读段出现在今日卡「阅读」组，前缀「自己读 · 」（`strings.control.card.guidedPrefix`），副行「第 n / N 节」，设了限时再加「≤ 45 分钟」（`guidedSub`）。右边「陪读 →」（`accompany`）开一个陪读会话，或点「读完这段」（`shelfDone`）勾掉。排期看计划本本周格「按星期读」道（`planbook.lanes.guide`）和书房「按星期读」区（`reading.shelfGuided`；`apps/desktop/src/renderer/core/strings.ts:338-366`、`apps/desktop/src/renderer/core/strings.ts:574-583`、`apps/desktop/src/renderer/core/board/control-card-rows.ts:95-141`、`apps/desktop/src/renderer/core/board/control-card-rows.ts:199-211`、`apps/desktop/src/renderer/skins/bear/reading-panel.tsx:99-109`）。
**会发生什么**：勾「读完这段」走和自读同一条 `shelfDone` → `bookshelf.mjs done`，按星期读的书一天可读两段、读完不开下一本。陪读会话只是陪读懂这几页：先给这段的地图，再逐块读，不考、不记、不收课（`apps/desktop/src/renderer/core/board/control-card-rows.ts:95-141`、`skills/reading/bookshelf.mjs:44-50`、`skills/reading/bookshelf.mjs:1209-1254`、`skills/reading/SKILL.md:64-72`）。
**规则与限制**：
- 按星期读的书页 `slot: guided`，另有 `days`（哪几个星期读）、`limit`（每次 ≤ 45 分钟，只作提示）；一段 = `## 分段` 里的一行，不按 20 页切、不受 20 页限（`skills/reading/SKILL.md:27`、`skills/reading/bookshelf.mjs:35-36`）。
- 按星期读的书「做完」只记在书房：读完用户自己勾，陪读不记完成、不收课（`skills/reading/SKILL.md:64-72`）。
- 同一天自读只能记一段，按星期读的书不受此限、一日可读两段（`skills/reading/bookshelf.mjs:6-7`）。
- 今日卡的按星期读行和自读行同一套行结构，只是前缀与副行不同（`apps/desktop/src/renderer/core/board/control-card-rows.ts:95-141,203-211`）。
- 排期算法在 `shelf-guided.mjs`，由 `bookshelf.mjs` 命令层调用（`skills/reading/SKILL.md:27`、`skills/reading/bookshelf.mjs:47,66`）。

**背后是谁**：今日卡 [bear/control-card.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/control-card.tsx)；行 [core/board/control-card-rows.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/board/control-card-rows.ts)；计划本 [bear/planbook.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/planbook.tsx)；数据种类 `shelf.today`；脚本 [skills/reading/shelf-guided.mjs](https://github.com/GongJiYang/xuegen/blob/desktop/skills/reading/shelf-guided.mjs)、[skills/reading/bookshelf.mjs](https://github.com/GongJiYang/xuegen/blob/desktop/skills/reading/bookshelf.mjs)。
**相关**：[书房](#书房-1) · [课后读](#课后读) · [功能清单的「书房」一组](/FEATURES#书房) · [架构图](https://gongjiyang.github.io/xuegen/graph/)

## 课后读

**在哪、怎么用**：今日卡「阅读」组的「课后读 · …」行（`strings.control.card.afterReadPrefix`），点「读完了」（`afterRead`）勾掉，10 秒内还能「撤销」（`undo`）；右侧「陪读 →」也可以开陪读。未读项也出现在计划本「课后读」道（`planbook.lanes.after`）；书房书块只折叠显示已读过的「课后读已读」记录（`apps/desktop/src/renderer/core/strings.ts:305-307`、`apps/desktop/src/renderer/core/strings.ts:338-353`、`apps/desktop/src/renderer/core/strings.ts:752-756`、`apps/desktop/src/renderer/core/board/control-card.ts:231-303`、`apps/desktop/src/renderer/core/board/planbook-items.ts:108-128`、`apps/desktop/src/renderer/skins/bear/reading-panel.tsx:34-44`）。
**会发生什么**：勾「读完了」先等 10 秒撤销窗，再调 `shelf.afterDone` → `bookshelf.mjs after done`，只改书页 `## 课后读` 那一行（末尾加「读于 YYYY-MM-DD」）并在 `## 读书记录` 加一行，不算读完一段、不调模型。课讲完后由收课把条目写进书页；读过的核心页照读不跳，今日卡读到那几页会提一句（`apps/desktop/src/renderer/core/board/use-control-card.ts:121-176`、`apps/desktop/src/main/data/shelf-after-done.ts:10-39`、`skills/reading/SKILL.md:45-46`）。
**规则与限制**：
- 撤销窗 10 秒（`UNDO_WINDOW_MS = 10_000`，`apps/desktop/src/renderer/core/board/use-control-card.ts:36`）。
- 行来自计划本某天的到期阅读 + 书页 `## 课后读` 里更早的未勾行，按课程 slug 合并（`apps/desktop/src/renderer/core/board/control-card.ts:231-303`）；写入只走 `shelf.afterDone`（`apps/desktop/src/main/data/handler.ts:161`、`apps/desktop/src/main/data/shelf-after-done.ts:14-39`）。
- 书页每行 `- [ ] <标签> · pp.<页码列表> · <课程slug> · <排在哪天>`，勾掉后多 ` · 读于 <日期>`（`skills/reading/SKILL.md:46`）。
- 课后读只属跟课读的教材；收课时用 `after add` 写入，`## 课后读` 在 `## 排期` 之后；课后读不再写进课程页（`skills/reading/SKILL.md:45-46`）。
- 核心页照读不跳，今日卡读到这几页时提一句（`skills/reading/SKILL.md:45`）。

**背后是谁**：今日卡 [bear/control-card.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/control-card.tsx)；行数据 [core/board/control-card.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/board/control-card.ts)；写入 [main/data/shelf-after-done.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/main/data/shelf-after-done.ts)；数据种类 `shelf.afterDone`；脚本 [skills/reading/bookshelf.mjs](https://github.com/GongJiYang/xuegen/blob/desktop/skills/reading/bookshelf.mjs)（`after`）、[skills/reading/shelf-after.mjs](https://github.com/GongJiYang/xuegen/blob/desktop/skills/reading/shelf-after.mjs)。
**相关**：[按星期读](#按星期读) · [三种读法与改读法](#三种读法与改读法) · [摘几句 → 做成卡](#摘几句-→-做成卡) · [功能清单的「书房」一组](/FEATURES#书房) · [架构图](https://gongjiyang.github.io/xuegen/graph/)

## 摘几句 → 做成卡

**在哪、怎么用**：今日卡上一行已经记下读完的阅读，点「摘几句」（`strings.control.card.extract`）就地开小表单：页码（`extractPage`）+ 原句（`extractText`），「存进书页」（`extractSave`）/「取消」（`extractCancel`）。攒了几句后，书房书块底部「把 n 句做成卡 →」（`strings.reading.shelfCards`）把话交给总控起草卡片（`apps/desktop/src/renderer/core/strings.ts:372-379`、`apps/desktop/src/renderer/core/strings.ts:757-767`、`apps/desktop/src/renderer/core/board/control-card-rows.ts:101-115`、`apps/desktop/src/renderer/skins/bear/control-card.tsx:49-109`、`apps/desktop/src/renderer/skins/bear/reading-panel.tsx:45-72`）。
**会发生什么**：存一句 → `shelf.extract` → `bookshelf.mjs extract`，在书页 `## 摘录` 追加 `- p.<页>: <原句> #待做卡`，只存原句和页码、不调模型。点「把 n 句做成卡 →」发出 `shelfCardsPrompt`，学根按做卡规则起草、在回复里列草稿；用户确认后写进 Anki 牌组「`书房::<短名>`」，再跑 `bookshelf.mjs card` 把这几句标成 `#卡/<日期>`（`apps/desktop/src/renderer/core/board/use-control-card.ts:233-269`、`apps/desktop/src/renderer/core/board/use-shelf.ts:126-140`、`apps/desktop/src/main/data/handler.ts:163`、`apps/desktop/src/renderer/core/strings.ts:766`、`skills/reading/SKILL.md:47-51`）。
**规则与限制**：
- 摘录只存原句和页码，不调模型（`apps/desktop/src/renderer/core/strings.ts:379`、`skills/reading/SKILL.md:47`）。
- 书页 `## 摘录` 每行 `- p.<页>: <原句> <标记>`，标记是 `#待做卡` 或 `#卡/<日期>`（`skills/reading/bookshelf.mjs:41`）。
- 做卡：一句原文出 0–2 张，只在回复里列草稿、用户说可以前不写库；写完先同步 Anki 再 `bookshelf.mjs card`（`skills/reading/SKILL.md:48-53`）。
- 数据种类 `shelf.extract` 有界面调用；`shelf.card` 这个种类存在，但渲染层从不发它——标已做卡是学根自己跑脚本（`apps/desktop/src/main/data/handler.ts:176`）。

**背后是谁**：今日卡表单 [bear/control-card.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/control-card.tsx)；书房书块 [bear/reading-panel.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/reading-panel.tsx)；写入 hook [core/board/use-shelf.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/board/use-shelf.ts)；数据种类 `shelf.extract`；脚本 [skills/reading/bookshelf.mjs](https://github.com/GongJiYang/xuegen/blob/desktop/skills/reading/bookshelf.mjs)（`extract`/`card`）、[skills/wiki-save](https://github.com/GongJiYang/xuegen/blob/desktop/skills/wiki-save)。
**相关**：[书房](#书房-1) · [课后读](#课后读) · [做卡开关](#做卡开关) · [功能清单的「书房」一组](/FEATURES#书房) · [架构图](https://gongjiyang.github.io/xuegen/graph/)
