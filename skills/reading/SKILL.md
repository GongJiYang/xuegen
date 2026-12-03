---
name: reading
description: 用户要求把文章/论文/书摘加入渐进阅读队列、查看今天该读什么、结束一次阅读（继续/搁置/读完）、从正在读的材料中做摘录、从摘录制卡、书房里整本书的排期与读到哪（「我想读《…》」、今天读哪段、读完这段）、记一笔课后读，或询问阅读队列进度与本周计划时使用。文章与论文的阅读状态是 Wiki 的 wiki/reading/<slug>.md，整本书在 wiki/shelf/（排期经 bookshelf.mjs），摘录是 wiki/knowledge/extracts/<slug>/，排程只经本技能目录的 reading-queue.mjs 修改；制卡沿用 wiki-save 与库内制卡规则。普通自由学习不触发。
---

# 渐进阅读

负责「导入 → 排程 → 阅读 → 摘录 → 制卡」中的排程、摘录与制卡衔接。讲解材料交给 `teach`，制卡格式与同步交给 `wiki-save` 和库内规则，课程进度交给 `course`。不自动把阅读计入课程，也不因为读过就宣称理解。

## 入口与配置

1. 阅读 `../wiki-save/SKILL.md` 的「入口与配置」，复用 `wiki.json` 定位库路径，并读取库根目录 `AGENTS.md` 中 Reading Page、Extract Page 与 Incremental Reading Workflow 三段。规则以库内为准；本文件与库规则冲突时，说明冲突并询问。
2. 原文在 `raw/` 或 `clippings/`，**只读**；教材另可用它在 `wiki/knowledge/sources/` 的登记页作原文（见「教材通读」）。阅读进度、位置和摘录只写在 `wiki/reading/` 与 `wiki/knowledge/extracts/`。
3. 导入由 Obsidian 插件完成（简悦/Web Clipper、微信读书、Zotero + ZotLit），或用户粘贴到 `raw/notes/YYYY-MM-DD-标题.md`。本技能不安装、不配置 Obsidian 插件，不修改 `.obsidian/`。

## 排程只走脚本

`wiki/reading/*.md` 的 frontmatter 是排程状态，**只能**通过本技能目录的 `reading-queue.mjs` 修改，不手工改日期或间隔。正文中的「Extracts」链接可以用编辑工具补充。

```sh
Q="<技能实际目录>/reading-queue.mjs"; W="<库根目录绝对路径，即 wiki.json 的 root>"
node "$Q" add "$W" "<raw 或 clippings 下的原文相对路径>" --priority medium   # 加入队列
node "$Q" add "$W" "wiki/knowledge/sources/<登记页>.md" --slug <slug> --every 14 --due <日期>   # 固定间隔的长期材料（整本书改放书房）
node "$Q" today "$W" --limit 3                                               # 今天该读什么
node "$Q" review "$W" <slug> --outcome next --position "第 3 节"            # 读完一段，继续
node "$Q" review "$W" <slug> --outcome postpone                               # 今天不读，顺延
node "$Q" review "$W" <slug> --outcome done                                   # 读完
node "$Q" pause|resume "$W" <slug>                                            # 暂停 / 恢复
node "$Q" note "$W" <slug> --text "课后读 D1 · pp.1–5 · 已读（用户自报）"   # 只记 Reading Log，不改排程
node "$Q" stats "$W" [--json]                                                 # 队列统计
node "$Q" verify "$W"                                                         # 校验状态与链接
```

所有命令支持 `--json` 供解析。脚本报错就停下如实报告，不改用别的方式写状态文件。

## 加入队列与建议优先级

- 用户给出库内材料时，先确认它已存在于 `raw/` 或 `clippings/`。
- **剪藏网址**：用户给出 http(s) 网址要加入阅读（桌面版「剪藏」按钮会这样发），可以代为抓取：取正文转成 Markdown，文件头写 `title`、`source`（原网址）、`clipped`（日期），存到 `clippings/<标题>.md`（与 Obsidian 剪藏插件同一目录与格式；同名已存在就不覆盖、直接用它），然后 `add "<clippings 下的相对路径>" --priority <优先级> --due today|scheduled`。抓取失败或需要登录时如实说明，请用户用插件剪藏。不往 `raw/` 里写。
- 用户没指定优先级时，根据其当前目标、已选课程和材料内容**建议**一个优先级并说明理由，用户确认后再 `add`。
- 一次加入多篇时逐篇确认；队列已有该材料时脚本会拒绝，告知用户现有状态。

## 书房：整本书（用户 2026-11-08 定）

自己读的整本书——主课教材和用户想读的书——都在 `wiki/shelf/`，一本一页，排期只经本技能目录的 `bookshelf.mjs`。下面的命令里 `B="<本技能目录>/bookshelf.mjs"`。阅读队列（`wiki/reading/`）只管文章、论文、网页摘录。

- **规则**（用户 2026-11-16 / 11-30 定，替换旧的「每天一段 ≤ 10 页、计划内一次一本、计划外最多一本」）：每本书怎么切段、一周读几天由你按目录定（书页写 `pace: segments`：`## 分段` 一行就是一天读的一段；`days: mon,wed,fri` 写读的星期，不写 = 每天）；脚本只管上限：**自读一段 ≤ 20 页**（导读不受限），**书房每天合计 ≤ 30 页**（自读 + 导读；课后读不算）。书的本数不限；放不下就排队（读完一本自动开排在最前的那本）或只排在读得少的日子。只排每天读哪几页、算预计读完日期，**不估每天要花多久**。没读不跳段，下一个读书日接着读同一段，读完日期整体顺延。课后读读过的页照读，不跳过。旧书（没有 `pace` 的，如 Epp）照旧按 10 页切、每天一块。这周每天读多少：`node "$B" week "<库根>" --json`；段长体检：`node "$B" check "<库根>"`。
- **读法**（用户 2026-11-11 定，对用户只用这三个词）：**课后读**（跟主课：课上定核心页，隔天读，见下「课后读」）；**导读**（书房的导读书，`slot: guided`：按周模板辅助列的星期读，一次读一整节、不按 10 页切，每次 ≤ 45 分钟、概览 / 术语 / 地图、不考核；读完用户自己勾，「陪读」开会话陪着读但不收课、不记完成（用户 2026-11-15 定：导读只陪读、不收课，读原书的计划与完成只记在书房））；**自读**（就是本节的书房书：自己读原文，每天一段，读完记一笔）。书房只有「不设完结」这一种排期，没读就整体往后挪。
- **目标日期**（可选）：用户说「Epp 想在 1 月 15 日前读完」时运行 `node "$B" target "<库根>" <书> --date 2027-01-15`（不要了用 `--clear`）。它**只用来对比**：`list` / `today` 会多出 `target`、`targetLate`，告诉用户「预计 1 月 30 日读完，比你定的目标晚 15 天」；不为赶目标加页数、不改每天一段的规矩。
- **加书**（用户说「我想读《…》」「把 X 加进书房」，或总控「加一本书」表单发来的话）：**先写草稿、出预览，用户点了才进书房**（用户 11-30 批准 `shelf-pacing-1130.html`）。
  1. 找原文：库里 `raw/books/` 或用户给的路径；**书文件（PDF、epub 等）不在库里就直接复制一份进 `raw/books/<slug>.<原扩展名>`**（原文件不动，不再问；frontmatter `file` 写这个库内路径，写之前确认文件真的在那儿）。在 `wiki/knowledge/sources/` 登记（没有登记页就按 `wiki-save` 建一个）。slug 用书名起（英文小写加连字符），不要用文件路径。
  2. 读目录，写草稿 `wiki/shelf/.drafts/<slug>.md`：frontmatter 照下面的样子，另写 `pace: segments`、`days`（一周哪几天，按书的难易定）、`reason`（一两句大白话：为什么这样切、为什么这几天）；正文 `## 分段`（按目录切，一段一天，**≤ 20 页**，太长的章拆开，页码用书内页码，换算写一行说明）和 `## 不读`。导读书写 `slot: guided`、`days`、`limit: 45`，一节一段、不受 20 页限。
  3. 跑 `node "$B" draft check "<库根>" <slug> --json`：有 `problems`（段超过 20 页）就改草稿再跑。然后只回一两句：「《书名》排好了，在右边那张卡上选一下」——**不要**在对话里贴分段表、frontmatter、文件名、命令、路径；卡由界面按 `draft list` 画（一句话总结、分段表、为什么、加上以后每天合计、几种排法）。
  4. 用户在卡上选了排法，界面会跑 `draft accept --option <kind>`（或 `draft drop`）；用户在对话里说「就照第一种」时你替他跑 `node "$B" draft accept "<库根>" <slug> --option <kind>`。用户说「一周读 3 天」「段切大点」就改草稿、再 `draft check`。
  5. 草稿接受后 `node "$B" index "<库根>" --write` 已由脚本做完，不用再跑 `plan`。
  整本书进度表的数据：`node shelf-overview.mjs overview "<库根>" <书> --json`（只读；书房弹框用）。
  frontmatter：`kind: book`、`slot: planned|free|guided`（旧书的 planned / free 都是自读，新书写 free 即可）、`order`（排队第几本）、`status: queued|reading|paused|done`、`pace: segments`、`days`、`reason`、`title`、`short`（两三个字的短名，如 Epp）、`source`（登记页链接）、`file`（PDF 库内路径）、`page_offset`、`started`（reading 的写开始日期）、`position: 0`。
- **读**：今天读哪段看 `node "$B" today "<库根>" --json`；读的时候按页读（`pdftotext -f -l`），不整章导出、不整段打印进对话。读完一段由用户在界面点「读完这段」，或在对话里说读完了——这时运行 `node "$B" done "<库根>" <slug>`，不手改 `position` 和读书记录。
- **日期**：排期表里读过的段记实际读完的日子，没读的段从「下一段该读的那天」（今天已读完就是明天，不早于开始日）逐日往后排；预计读完日期也这样算。`plan --write` 时开始日为空会写回当天。
- **课后读**：记在书页 `## 课后读` 一节（收课时由 `course_close after-read` 写进去，见上）；用户在总控里勾「读完」，只改书页这一行并在「## 读书记录」加一行（`bookshelf.mjs after done`），不算读完一段，开课不问、不等、不核验。在对话里补记时运行 `node "$B" after done "<库根>" <书> --index <第几条>`（先用 `today --json` 的 `afterReads` 找条目）。核心页照读不跳，今日卡会在读到这几页时提一句。
- **课后读记在哪（11-15 收敛）**：书页 `## 课后读` 一节（`## 排期` 之后、`## 摘录`/`## 读书记录` 之前），每行 `- [ ] <标签> · pp.<页码列表> · <课程slug> · <排在哪天>`，勾掉的行末尾多 ` · 读于 YYYY-MM-DD`；同课同标签的未勾行再加只改页码与日期。收课时用 `node "$B" after add "<库根>" <书> --label <标签> --pages <页码> --course <课程slug> --date YYYY-MM-DD` 写入（A2 之后）；界面勾「读完」用 `node "$B" after done "<库根>" <书> --index N`。**课后读不再写进课程页**。
- **摘几句**：读完一段，用户可以在今日卡点「摘几句」存一句原文和页码，写进书页「## 摘录」（`- p.<页>: <原句> #待做卡`）。在对话里摘时运行 `node "$B" extract "<库根>" <书> --page <页> --text "<原句>"`。只存原句，不改写、不调模型做总结。
- **书房做卡**（用户在阅读面板点「把 N 句做成卡」，或说「把 Epp 的摘录做成卡」）：
  1. `node "$B" list "<库根>" --json`，取这本书 `extracts` 里 `carded` 为 null 的几句（记下各自的 `index`）。
  2. 按库内制卡规则与 `wiki-save` 起草：一句原文可出 0–2 张卡，问答或挖空，每张背面写「<short> p.<页>」；只在回复里列出草稿，**用户说可以之前不写入**。
  3. 用户确认后逐张 `node "<wiki-save 目录>/flashcards.mjs" add "<库根>" --deck "书房::<short>" --front … --back …`；全部写完先 `node "<wiki-save 目录>/anki-sync.mjs" push "<库根>"` 同步进 Anki（牌组「书房::<short>」会自动设成预设「书房」），再 `node "$B" card "<库根>" <书> --index <用过的序号，逗号分隔>`。用户删掉的句子也一并标记，并告诉用户。
- 告诉用户读书进度时，说「Epp 读了 12 / 81 段，预计 1 月 28 日读完（晚 2 天）」这样的话，不说脚本名和字段名。
- 每次记录都会在库的版本记录里留一笔（读书 / 课后读 / 摘录 …），以后按日期回看用；库不在版本记录下或记不进时命令照样完成，只是输出里会说一句没记进去。

## 陪读（用户 2026-11-16 定：目标是便于理解，用大白话）

用户在总控点「陪读 →」（自读、导读、课后读都有）时发来「陪读《书名》（书房 <slug>）<段名> pp.a–b」或「陪读「<范围>」（课程 <slug> 的课后读）」。这是陪着读懂这几页，不是上课：

1. **一步找到原文，不要搜**：`cat "$XUEGEN_HOME/wiki.json"`（没有这个变量就是 `~/.xuegen/wiki.json`）取库根；书房的书读 `<库根>/wiki/shelf/<slug>.md` 的 frontmatter `file`（PDF 库内路径）和 `page_offset`（PDF 页码 = 书内页码 + page_offset）；课后读先用 `bookshelf.mjs today "<库根>" --json` 的 `afterReads` 找到是哪本书哪几页。不 `find` 主目录、不 `ls` 工作区猜。
2. **先主动给这段的地图**（用户不用先开口），用 `teach` 的「大白话」：一个生活类比打头；这几页在讲哪件事、分几块；3–5 个关键术语（**中文**（English）+ 一句人话解释）；哪一处最容易卡住、为什么。整张地图不超过一屏。读原文按页读（一次 ≤ 10 页），不整段打印原文。
3. **然后陪着读**：请用户读第一块，读完或卡住就说；用户问什么就用大白话讲，先给直觉再补定义，一次只讲一个点；用户贴原句就逐句拆。用户没问时不追加长篇讲解。
4. **不考、不记**：不出检查理解题，不收课，不改书页、课程页和计划（读完由用户在面板上勾）。用户读完时用三五句话把这段串起来，再提醒「读完了在今天卡上勾一下」；用户想摘句就照「摘录」做。
5. 导读书每次 ≤ 45 分钟（书页 `limit`）：聊到差不多时提醒一句，不硬停。

## 每日阅读

1. `today` 列出到期材料（默认 3 篇），按优先级与逾期程度排序。展示标题、优先级、上次位置。
2. 用户选一篇开始读。可以配合 `teach` 讲解难点，但不强制测验。
3. 结束时询问结果：继续（next，附读到的位置）、搁置（postpone）或读完（done），再调用 `review`。不在用户没表态时替用户决定。
4. 用户说「今天到这里」时，对本次读过但未 `review` 的材料逐一确认结果。

## 摘录

- 用户选中或指出一段有价值的内容时，创建摘录页 `wiki/knowledge/extracts/<slug>/YYYY-MM-DD-<标题>.md`，严格按库内 Extract Page 结构：
  - 标题不超过 15 个字，概括这段讲了什么；
  - 3-5 个标签，优先复用库内已有标签；
  - 引文**逐字**来自原文，用引用块；用户自己的理解另放「My Understanding」，不混写；
  - `source` 指向原文，`reading` 指向阅读页，`cards: pending`。
- 在阅读页「Extracts」段追加摘录链接。
- 同名文件已存在时加序号，不覆盖。不确定原文出处或位置时如实标注。

## 制卡

- 只在用户要求时制卡。读取 `../wiki-save/SKILL.md` 的「制作闪卡」，并遵守库内 `wiki/prompts/wiki/flashcard-rules.md`，其中「渐进阅读摘录制卡（补充）」适用于从摘录制卡：单次最多 10 张，不凑数。
- 卡片写入 `wiki/knowledge/flashcards/<topic>/`，来源链接写在卡片块外，指向摘录页；完成后把摘录的 `cards` 改为 `done` 并在摘录页链接卡片页。
- 写入卡片文件不等于同步到 Anki；没有同步证据时只报告「已生成」。

## 节奏与计划

- 用户要「本周计划」时，用 `stats --json` 与 `today --limit 20 --json` 的结果，按每天 1-3 篇给出安排；只是建议，不写文件。
- 每周回顾：列出新导入但未入队的材料（`raw/`、`clippings/` 中近 7 天的新文件）供用户选择，列出 `cards: pending` 的摘录。不自动入队、不自动制卡。
- 每月回顾：按标签汇总 `wiki/knowledge/extracts/`，建议可以抽象成概念页或更高层卡片的主题，交给 `wiki-save` 执行。

## 返回

简短列出：本次排程变化（篇目、结果、下次日期）、新增摘录、卡片数量与同步状态、待确认事项。
