---
order: 70
---

# Anki 与卡片

> 本页对应功能清单「Anki 与卡片」一组；核对于 2026-12-04，代码提交 639f607。

这一组讲学根怎么跟本机的 Anki 配合。卡片本体只存在库的 Markdown 文件里（`wiki/knowledge/flashcards/` 下的 `START…END` 块）；界面看牌组和同步情况，可以自己存卡或让学根起草。同步经 AnkiConnect 写进 Anki，写进去的卡在块里回填一个 `<!--ID:-->`。

## 「卡片」面板

**在哪、怎么用**：点「技能与设置」最上面一行「Anki 卡片 → 打开」，卡片面板就在弹框里展开，点「← 返回」回到技能列表。非总控会话仍可点标题栏「课程与计划」打开右侧抽屉选「卡片」页签（`strings.tools.cards`，⌘3）；总控的「卡片」块头「新卡片」（`strings.panel.cardsNew`）也开同一面板。侧栏原「卡片」页已换成「每日必做」页。
**会发生什么**：打开面板本身不写库、不调模型，显示的都是只读数据。顶行是 Anki 状态：连着时显示「Anki 已连接」（`strings.cards.ankiRunning`）和「今日已复习 n」（`reviewedTodayCount`），没连上显示「Anki 未打开」（`ankiNotRunning`）加「重试」（`retry`）。下面是「卡片总数 / 待同步」（`total`/`unsynced`）两个数字和一行说明（`syncNote`）。再往下是牌组列表（`decksCaption` +「＋ 新卡片」`newCard`）：每组一行牌组名和张数，标「待同步 n / 已全部同步」（`unsyncedCount`/`allSynced`），Anki 连着且有到期卡时再标「今日到期 n」（`dueTodayCount`）。
**规则与限制**：
- 统计扫 `wiki/knowledge/flashcards/` 下全部 `.md`：一张卡 = 一个完整 `START…END` 块；「已同步」= 块内或块后有 `<!--ID: 数字-->`（`skills/wiki-save/flashcards.mjs:80-128`）。
- 缺 `END` 的块不算卡也不算待同步，单独记 `broken`（`skills/wiki-save/flashcards.mjs:84-118`）。
- 面板里**没有**「n 条摘录待制卡」那一行，也没有「让学根起草」按钮：待制卡摘录页已撤，`cards.stats` 的 `pendingExtracts` 恒为 0（`skills/wiki-save/flashcards.mjs:163-165`），Bear 面板不再渲染它（`apps/desktop/src/renderer/skins/bear/cards-panel.tsx:125-195`、`apps/desktop/src/renderer/skins/bear/cards-panel.test.tsx:52-63`）。
- 应用对 AnkiConnect 只读：白名单只有 `version` / `deckNames` / `getNumCardsReviewedToday` / `findCards`，写动作直接抛错（`apps/desktop/src/main/data/anki.ts:21-39`）。
- 探测默认 `http://127.0.0.1:8765`、超时 1.5 秒；`XUEGEN_ANKI_URL` 设了且合法（只许回环地址）就只走它，界面、`anki_push`、会话里的 bash 都照此（`apps/desktop/src/shared/anki-url.ts:1-17`）。
- 「今日到期」按牌组本层算、不含子牌组（`apps/desktop/src/main/data/anki.ts:48-51`），且只在 Anki 连着时查（`apps/desktop/src/renderer/skins/bear/cards-panel.tsx:183`）。
- 卡片统计在回答结束、窗口回焦、跨天时自动重读；库里的文件变了（学根自己写、Obsidian、终端改）界面也会自动刷新——主进程监听库目录，合并 500 毫秒内的多次变化后发一条 `vault-changed`，各页面 1 秒内最多重取一次（`apps/desktop/src/main/vault-watch.ts`、`apps/desktop/src/renderer/core/board/reload-registry.tsx`、`use-vault-reload.ts`）；监听不可用时退回上面三种时机。Anki 状态不走统一重载，只在挂载、点「重试」、存卡成功后查（`apps/desktop/src/renderer/core/board/use-cards.ts:34-40`、`apps/desktop/src/renderer/core/board/shell-panels.ts:128-134`）。

**背后是谁**：界面 [bear/cards-panel.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/cards-panel.tsx)；视图模型 [core/board/use-cards.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/board/use-cards.ts)；弹框装配 [bear/shell.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/shell.tsx)；数据种类 `cards.stats`、`anki.status`（[shared/data-protocol.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/shared/data-protocol.ts)）；kind 分派 [main/data/handler.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/main/data/handler.ts)；AnkiConnect 客户端 [main/data/anki.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/main/data/anki.ts)；脚本 [skills/wiki-save/flashcards.mjs](https://github.com/GongJiYang/xuegen/blob/desktop/skills/wiki-save/flashcards.mjs)。
**相关**：[同步到 Anki](#同步到-anki) · [制卡](#制卡) · [架构图](https://gongjiyang.github.io/xuegen/graph/)

## ＋ 新卡片

**在哪、怎么用**：卡片面板牌组标题旁点「＋ 新卡片」（`strings.cards.newCard`）展开表单：「牌组」（`deckLabel`，已有牌组时是下拉，没有时是输入框）、「正面」（`frontLabel`，占位 `frontPlaceholder`）、「背面」（`backLabel`）；「存为新卡」（`add`）或「取消」（`cancel`）。总控「卡片」块头的「新卡片」（`strings.panel.cardsNew`）只是把这个面板开成弹框。
**会发生什么**：点「存为新卡」把卡写进库：脚本在该牌组的收件箱页（一般是 `wiki/knowledge/flashcards/<牌组目录>/inbox.md`）末尾追加 `START` / `Basic` / `<正面>` / `Back: <背面>` / `END` 一块；牌组第一次用时先写页头 `# <牌组> 收件箱` 和 `TARGET DECK <牌组>`。写完面板显示「已存入 <牌组>」（`cards.saved`），「待同步」数字加一，并重查一次 Anki 状态。不碰 Anki、不调模型。
**规则与限制**：
- 三栏都非空「存为新卡」才可点（`apps/desktop/src/renderer/skins/bear/cards-panel.tsx:28,87`）。
- 正面、背面不能为空，也不能含独立成行的 `END`（`skills/wiki-save/flashcards.mjs:196-201`）。
- 写入位置只在 `wiki/knowledge/flashcards/` 内：牌组已有卡片时放同目录 `inbox.md`（该 `inbox.md` 已属于别的牌组时写 `inbox-<牌组安全名>.md`），新牌组建 `<牌组安全名>/inbox.md`；牌组名的 `::` 变 `-`，只留字母、数字、中文、连字符、下划线（`skills/wiki-save/flashcards.mjs:203-236`）。
- 存卡只写卡片页、不进 Anki：新卡算「待同步」，要等下一次 push（见「同步到 Anki」）；`cards.add` 只跑 `flashcards.mjs add`（`apps/desktop/src/main/data/script-args.ts:193`）。
- 存完自动重读统计并查一次 Anki 状态（`apps/desktop/src/renderer/core/board/shell-panels.ts:128-134`）。

**背后是谁**：表单 [bear/cards-panel.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/cards-panel.tsx)（`NewCardForm`）；总控入口 [bear/control-panel.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/control-panel.tsx) 与 [core/board/use-control-planbook.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/board/use-control-planbook.ts)（`onOpenCards`）；装配 [core/board/shell-panels.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/board/shell-panels.ts)；数据种类 `cards.add`（[shared/data-protocol.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/shared/data-protocol.ts)）→ [main/data/handler.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/main/data/handler.ts) → [skills/wiki-save/flashcards.mjs](https://github.com/GongJiYang/xuegen/blob/desktop/skills/wiki-save/flashcards.mjs) `add`。
**相关**：[「卡片」面板](#「卡片」面板) · [同步到 Anki](#同步到-anki) · [架构图](https://gongjiyang.github.io/xuegen/graph/)

## 同步到 Anki

**在哪、怎么用**：界面上没有「同步」按钮。卡写进卡片页后由学根用 `anki_push` 工具同步（内部跑 `anki-sync.mjs push`）：收课确认制卡后顺带同步（`skills/wiki-save/SKILL.md:57`）；书房做卡照 reading 技能用 bash 直接跑 `anki-sync.mjs push`（`skills/reading/SKILL.md:51`）；也可以直接对学根说把卡片同步进 Anki。统计用 `cards_info` 工具（内部跑 `flashcards.mjs stats`）。命令行可手跑 `node skills/wiki-save/anki-sync.mjs push <库根>`，仍然可用。
**会发生什么**：脚本扫 `wiki/knowledge/flashcards/` 全部卡片页，把没有 `<!--ID:-->` 的 `Basic` 块经 AnkiConnect 写进 Anki：先 `createDeck` 保证牌组存在，再 `addNote`（标签带 `xuegen` 和页里的 `FILE TAGS`），然后把 ID 回填到块内 `END` 前。写进 Anki 前会转义 `&`、`<`、`>`，显示和原文一样；卡片里写的 HTML 标签会原样显示成文字。输出一行「新增 n｜关联 n｜重复 n｜失败 n｜跳过 n」：「关联」是 Anki 里早有同正面的卡、唯一匹配上后只回填 ID；「重复」是对不上唯一一张的，列出来不手改。写回 ID 的页合并记成一笔 jj。Anki 没开时报「连不上 Anki：请打开 Anki 并确认装了 AnkiConnect」。
**规则与限制**：
- 只同步 `Basic`；其它笔记类型记「跳过」（`skills/wiki-save/anki-sync.mjs:364-389`）。
- 缺 `END` 的块记失败「缺少 END」；正面空、缺 `Back:` 行、背面空也记失败（`skills/wiki-save/anki-sync.mjs:364-402`）。
- `addNote` 带 `allowDuplicate: false`（`skills/wiki-save/anki-sync.mjs:599`）；正面含 `&`、`<`、`>` 的，先按旧写法在整个 Anki 里找一遍，找到就关联或记重复，不新加。报 duplicate 时按正面归一（去 HTML 标签、空白）找唯一候选回填 ID，找不到或不止一张就进「重复」（`skills/wiki-save/anki-sync.mjs:601-623,242-248`）。
- 牌组名以 `书房::` 开头时自动套「书房」牌组的预设；Anki 里没有「书房」牌组时报告 `presetMissing`（`skills/wiki-save/anki-sync.mjs:28-29,412-425`）。
- 默认地址 `http://127.0.0.1:8765`，设了 `XUEGEN_ANKI_URL`（只许本机回环地址）时只连它；`--url` 指向别的地址或环境变量不合法都直接报错、不连 Anki。单次调用超时 10 秒；`--dry-run` 只列要同步的卡，不连 Anki、不写文件（`skills/wiki-save/anki-sync.mjs:24-26,694`）。
- 写回 ID 的页合并记成一笔 jj「卡片 <日期>」（一次提交覆盖全部写回页）；库不是 jj 仓库或记账失败都不阻断，只在输出里补一句（`skills/wiki-save/anki-sync.mjs:631-633,659-665`）。
- 数据通道里有 `cards.sync`（支持 `dryRun`，main 端超时 120 秒），但渲染层没有一处调用——同步实际由收课 / 制卡提示词驱动学根调 `anki_push` 工具（`apps/desktop/src/main/data/handler.ts:43,145-149`、`apps/desktop/src/shared/data-protocol.ts:694`）。

**背后是谁**：工具 [agent/tools/anki-push-tool.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/agent/tools/anki-push-tool.ts)、[agent/tools/cards-info-tool.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/agent/tools/cards-info-tool.ts)；脚本 [skills/wiki-save/anki-sync.mjs](https://github.com/GongJiYang/xuegen/blob/desktop/skills/wiki-save/anki-sync.mjs)；技能规则 [skills/wiki-save/SKILL.md](https://github.com/GongJiYang/xuegen/blob/desktop/skills/wiki-save/SKILL.md)；数据种类 `cards.sync`（[shared/data-protocol.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/shared/data-protocol.ts)）与分派 [main/data/handler.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/main/data/handler.ts)；jj 记账 [skills/course/close/jj.mjs](https://github.com/GongJiYang/xuegen/blob/desktop/skills/course/close/jj.mjs)。
**相关**：[＋ 新卡片](#新卡片) · [制卡](#制卡) · [架构图](https://gongjiyang.github.io/xuegen/graph/)

## 制卡

**在哪、怎么用**：三处界面入口，都是给这门课的会话发一条提示词让学根起草：课程会话输入栏旁的「制卡」钮（`strings.lesson.cards`，悬停提示 `strings.lesson.cardsHint`）；学完收起来的那张卡底最右边的「制卡」钮（`canvasStrings.foldMakeCards`，悬停提示 `canvasStrings.foldMakeCardsHint`），按这节课画布上讲过的卡和没讲完的小节起草，切到会话页，只在回复里列出，确认后才写进卡片页和 Anki，这个会话在会话列表里叫「制卡」，不算今天开过这一节（见[画布](/canvas#学完的一节收成一张卡)）；书房书页摘录区的「把 n 句做成卡 →」（`strings.reading.shelfCards`，书页 `## 摘录` 里有 `#待做卡` 的句子时才出；`apps/desktop/src/renderer/skins/bear/reading-panel.tsx:45-72`）。卡片面板里已经没有「让学根起草」——待制卡摘录页撤了之后那一行不再出（`apps/desktop/src/renderer/skins/bear/cards-panel.test.tsx:52-63`）。另外还有一条不用点的路：书页的[做卡开关](/shelf#做卡开关)（`shelfReadingStrings.cardsToggle`）开着时，学根写完要点 / 用户摘句后会主动提卡片草稿，用户确认才写入（`skills/reading/SKILL.md:22`）。
**会发生什么**：「制卡」钮发 `strings.cards.draftPrompt`（`/skill:wiki-save` 开头，按技能「课程卡」起草：先列清单，再出定义、不变量、因果、易混点四类理论卡，不出做题卡，只列不写）。书房那句发 `strings.reading.shelfCardsPrompt`（`/skill:reading` 开头的书房做卡提示词）。学根按技能先把草稿（正面 / 背面 / 牌组）列在回复里，不写文件；用户确认后才逐张写进卡片页、再 push 进 Anki（见「同步到 Anki」）。书房做卡最后跑 `bookshelf.mjs card`，把用过的摘录从 `#待做卡` 标成 `#卡/<日期>`。起草会调模型，确认后改库。
**规则与限制**：
- 「制卡」钮只在课程会话、且学根已回答过之后出现；收课完成后按钮组换成「撤销这次收课 · 制卡」（`apps/desktop/src/renderer/core/chat/lesson-actions.ts:28-55`）。
- 草稿必须先列出来等确认：「制卡」只回复列表（`skills/wiki-save/SKILL.md` 制卡一节）。
- 收课只对排期标记 `reviews=anki` 的课程提议卡片，3–8 张，且只取用户已作答并核实的内容（`skills/course/SKILL.md` 收课第 10 步）。
- 书房做卡一句摘录出 0–2 张，背面写「<书短名> p.<页>」，牌组是「书房::<书短名>」；只在回复里列草稿，用户说可以之前不写入；全部写完先同步 Anki 再 `bookshelf.mjs card`（`skills/reading/SKILL.md:48-51`）。
- 卡片页和它考的概念页同名：`wiki/knowledge/flashcards/<科目>/<编号-名字>.md` 对应 `wiki/knowledge/concepts/<科目>/<编号-名字>.md`（`skills/wiki-save/SKILL.md` 制卡一节）。
- `bookshelf.mjs card` 只把指定序号的 `#待做卡` 改成 `#卡/<日期>`；已是 `#卡/…` 的序号进 skipped（`skills/reading/bookshelf.mjs:1276-1317`）。
- 卡片分两种：**课程卡**（上课、收课时制，用户 12-24 重定）只放理论，先从教材那几页列出清单，再出四类卡：定义（核心术语加一张反向，数学符号也各出一张）、不变量（不管怎么变都成立的性质、前提、规则；定理写全前提和结论）、因果、易混点；张数看内容、不设上限，定义宁多勿漏；节末附答案的自测题也拿来查漏，先和这一科已有的卡去重；不出做题卡、清单卡，一张卡只考一样。**文章卡**（读文章、书房做卡）照库里 `flashcard-rules.md` 的五类比例，另给新术语出背诵卡。

**背后是谁**：按钮逻辑 [core/chat/lesson-actions.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/chat/lesson-actions.ts)；提示词装配 [core/board/shell-panels.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/board/shell-panels.ts)、[core/board/use-shell-panels.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/board/use-shell-panels.ts)；书房入口 [bear/reading-panel.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/reading-panel.tsx)；技能 [skills/wiki-save/SKILL.md](https://github.com/GongJiYang/xuegen/blob/desktop/skills/wiki-save/SKILL.md)、[skills/reading/SKILL.md](https://github.com/GongJiYang/xuegen/blob/desktop/skills/reading/SKILL.md)、[skills/course/SKILL.md](https://github.com/GongJiYang/xuegen/blob/desktop/skills/course/SKILL.md)；脚本 [skills/wiki-save/flashcards.mjs](https://github.com/GongJiYang/xuegen/blob/desktop/skills/wiki-save/flashcards.mjs)、[skills/wiki-save/anki-sync.mjs](https://github.com/GongJiYang/xuegen/blob/desktop/skills/wiki-save/anki-sync.mjs)、[skills/reading/bookshelf.mjs](https://github.com/GongJiYang/xuegen/blob/desktop/skills/reading/bookshelf.mjs)。
**相关**：[「卡片」面板](#「卡片」面板) · [同步到 Anki](#同步到-anki) · [架构图](https://gongjiyang.github.io/xuegen/graph/)
