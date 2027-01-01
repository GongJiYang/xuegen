---
order: 60
---

# 知识点

> 本页对应功能清单「知识点」一组；核对于 2026-12-01，代码提交 be9417b。

这一组是「忘了的词去哪儿找」。科目页「问这门课」→ 问答会话（问 · 科目名）：聊天占满中间，顶上有一行范围说明（「只答这一科」·「按库里 n 个知识点回答」），还没问过时给三个问法；点了回答里的出处链接才在左边出那一页概念页。收课存进库的概念页会在这里冒出来，最近存的还带「新」。全部从已有的 Markdown 页读出来，不改库、不改计划。

## 科目页

**在哪、怎么用**：点侧栏列表里科目那一行打开这一科的画布（科目行不再有展开箭头，以前的对话收在「⋯ → 以前的对话 N」；「⋯ → 科目资料」也能直接进科目页；不再有单独的问答页）；原来的科目页原样保留，从画布右上角「科目资料」进（知识地图里的「打开科目页 →」仍直接进科目页）；科目资料页顶栏写「<科目名> · 科目资料」，右上角是「回到画布」（点了走点侧栏科目那一行同一条路：`useSubjectCanvas` 的 `open`，没有画布就新建），不显示上下文用量。科目页有「章节 / 知识点 / 知识结构 / 讲义 / 问这门课 / 资料」六个页签：「章节」页签每章的状态由课程排期算：有课次显示课次与日期，没有课次显示「未排课」；只有课程页「明确缺口」里写了 `- 不学：…` 的章才显示「不学：原因」（书页不再记不读）。没学的课次（今天、以前、以后都算）是一个按钮，鼠标移上去或键盘选中时后面出现「学这节 →」（在学的写「接着学 →」，走旧路的仍写「上这节 →」`subjectStrings.studyLesson`），出现时别的东西不动位置；点了走 `studyCourse(slug, 课次)`，和今日卡的「学这节 →」同一条路：有对应科目就打开这科画布开始讲；没排期写「打开画布 →」只打开画布；今天已在旧的上课里开过、还没学完的写「接着上完 →」回旧对话；没有对应科目、停用的仍走旧的上课；学完的只写文字不出按钮。科目资料标题行的按钮写「学 Dn →」，在学写「接着学 Dn →」（走旧路的仍写「接着上课 Dn →」）。学完的课次还是纯文字；停用的课不出按钮；智能体没准备好时按钮不可点。「知识点」页签列出这一科的知识点（标题 / 出处 / 哪次课），点一行在右侧读概念页；「问这门课」页签点「问这门课 →」打开这一科的问答会话。科目页标题行「继续 … →」右边有次要按钮「把学过的放到画布」/「打开画布」（按 `canvas.fromCoursePreview`：没有画布且有页可放时是前者，悬停说明「N 个知识点，一页一张卡」；已有画布时是后者，有新页时旁边多一条文字链「补上新学的 N 页」；一页都没有时不显示；生成中按钮写「正在放…」且不能连点，失败原因写在按钮下）。科目页「问这门课」页签直接输入；页里不再另设右上角「问这门课」按钮。总控面板底部「知识点」一行（`strings.domain.stripTitle`，说明 `domainMergeStrings.stripNote`「每节课存的词都在这里；只读，不改计划」）的科目 chip「{科目} n 页 · m 个词」（`domain.chip`）仍可直接新开或回到这一科的问答会话。
**会发生什么**：科目页「知识点」只读，搜索框占位「搜知识点」（`subjectStrings.searchConcepts`），每行列知识点标题、出处（书 + 页码，没记就「页码没记」）和哪次课；点一行在右侧读概念页，不起会话、不调模型。「问这门课 →」打开的是问答会话（问 · 科目名）：聊天占满中间，词表和「到目前为止学了什么」不再占左边；只有点了回答里的出处链接，才在左边开那一页概念页——面包屑「概念页 · {组}」（`entryCrumb`），底栏「← 回到对话」「← 上一个」「下一个 →」「在 Obsidian 打开」（`back`、`feed.readerPrev`/`readerNext`/`openInObsidian`）；概念页里的 `[[…]]` 链到本科目别的页，点了也开在左边。
**规则与限制**：
- 词表来自 `wiki/knowledge/concepts/<科目>/` 下全部 `.md`：每页一条 `kind:"page"`（标题去掉开头「书：」这类前缀），正文里 `**中文**（English）` 的再加 `kind:"term"`；定义取 `## Definition` 首句、超 60 字截断（`skills/domain/domain.mjs:43-86`、`skills/course/course-terms.mjs:23,85-99`）。每个 `kind:"term"` 词条也带一行定义（取自概念页里定义这个词的那一行 `**词**（English）：…`，到第一个「。」为止），给对话里的术语悬停用。
- 分组按收课「存库」记录里日期最早的那节课；没进任何记录的页归「其他」；组标题用课程短名加课次（`skills/course/course-terms.mjs:135-170`、`skills/domain/domain.mjs:235-262`）。
- 科目只列文件名合 `^[a-z0-9][a-z0-9-]*$` 的 `wiki/subjects/*.md`；符号链接和 `.` 开头的都跳过，词表不读库外内容（`skills/domain/domain.mjs:16,43-61,197-232`）。
- 小结读科目页 `## 领域小结` 一节的原文；这节由收课顺手写（`skills/course/SKILL.md:90`）。
- 词表仍按课次分组（组标题「课程短名 课次」，没进任何记录的页归「其他」），问答会话的三个问法取新到旧的概念页名（去掉「CTM：」这类前缀）；← → 只在概念页开着时翻页，焦点在输入框里时不拦（`apps/desktop/src/renderer/skins/bear/domain-reader.tsx:26-36`）。
- 科目页「知识点」行来自 `subject.outline`（`core/subject/use-subject-outline.ts`、`outline-view.ts`）；概念页正文仍经 `wiki.read` 读取。
- 数据只经 `subject.outline` / `domain.subjects` / `domain.glossary` / `wiki.read` 读取，界面这边不写库（`apps/desktop/src/main/data/handler.ts:137-140`）。

**背后是谁**：科目页 [bear/subject-page.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/subject-page.tsx)、知识点页签 [bear/subject-concepts.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/subject-concepts.tsx)；问答会话顶上的范围一行与问法 [bear/ask-intro.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/ask-intro.tsx)；左边那一页概念页 [bear/domain-panel.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/domain-panel.tsx)；知识点行外壳 [bear/domain-strip.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/domain-strip.tsx)；纯函数与数据 [core/board/domain.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/board/domain.ts)、[core/board/use-domain.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/board/use-domain.ts)、[core/subject/](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/subject/)；左栏槽位 [core/board/domain-slot.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/board/domain-slot.tsx)；数据种类 `subject.outline`、`domain.subjects`、`domain.glossary`、`wiki.read`（[shared/data-protocol.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/shared/data-protocol.ts)）；脚本 [skills/domain/domain.mjs](https://github.com/GongJiYang/xuegen/blob/desktop/skills/domain/domain.mjs)。
**相关**：[问这门课](#问这门课) · [知识结构](#知识结构) · [新词徽标与开课前回想](#新词徽标与开课前回想) · [功能清单的「知识点」一组](/FEATURES#知识点) · [架构图](https://gongjiyang.github.io/xuegen/graph/)

## 知识结构

**在哪、怎么用**：科目页「知识结构」页签，排在「知识点」后面。左边是从左往右的思维导图：科目 → 章 → 节 → 知识点四列卡片，只展开当前那一章（别的章收成一张卡，末尾连续没学的章合成一张「Ch5–Ch10 未学」）；知识点卡里挂着它的术语小标签，超过 6 个折成「+n」。点章换成那一章、点节只看那一节、点知识点在右边出详情卡；点科目卡或工具条的「回到今天」回到今天那一章。工具条三段「全部 / 学过的 / 今天」筛状态，「显示依赖」开关默认开。卡片左边一条色线：绿 = 学过、橙 = 今天、虚线 = 没学；紫的虚线把「用到的」连到「被用到的」。
**会发生什么**：详情卡写标题、层级路径，再一行一项：是什么、术语、书上哪几页、哪次课学的、依赖、被用到、Anki 卡几张、仍待验证；空的项不画。底部「打开概念页」切到「知识点」页签并打开那一页，「在这一科问」带着「讲讲{标题}」去问这一科。整页只读，不起会话、不改库。
**规则与限制**：
- 数据只经 `subject.structure`（[shared/subject-structure.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/shared/subject-structure.ts)）读；视图、详情、文案都在 `core/structure/`（`mindMapView`、`conceptDetail`、`structureStrings`），皮肤里不写中文。
- 卡片 key：根 `root`、章 `ch-<章 label>`、合成章 `rest`、节 `sec-<章 label>-<节 label>`、知识点 `c-<概念 path>`；连线与依赖都用这些 key，视图里找不到的那一头不画。
- 点章会把节清空，列 3 给整章的知识点；点了节才收窄到那一节。「今天」筛法下列 3 换成这节课要用到的旧知识；科目页的「今天」取默认那节（讲了一半的 → 今天排的 → 第一节没学的）。
- 加载中不画图；取数失败一行提示；没有链书或目录时写「这一科还没有能画的结构（没有链书或目录）」。
- 连线在挂载和尺寸变化时按卡片的 `getBoundingClientRect` 现算：父子之间是贝塞尔曲线，从父卡右边中点到子卡左边中点；依赖从卡上沿绕过去。量不到尺寸时不画。

**背后是谁**：思维导图 [bear/structure-map.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/structure-map.tsx)、详情卡 [bear/structure-detail.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/structure-detail.tsx)、页签与工具条 [bear/subject-structure-tab.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/subject-structure-tab.tsx)、接入 [bear/subject-page.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/subject-page.tsx)；视图 [core/structure/mind-map.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/structure/mind-map.ts)、详情 [core/structure/detail.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/structure/detail.ts)、取数 [core/structure/use-structure.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/structure/use-structure.ts)、文案 [core/structure/strings.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/structure/strings.ts)；样式 `skin.css` 的 `.bear-mm-*`；设计稿 [知识结构第二版](/designs)。
**相关**：[科目页](#科目页) · [问这门课](#问这门课) · [架构图](https://gongjiyang.github.io/xuegen/graph/)

## 问这门课

**在哪、怎么用**：科目页「问这门课」页签里点「问这门课 →」打开这一科的问答会话（页签与标题「问 · {科目}」），对话占满中间，直接打字发出去；输入框占位是「问{科目}里的词或概念…」。打开这一步本身不发任何消息。新开的问答会话里，第一句会被包成「/skill:domain 在「{科目标题}」科目（{科目 id}）里回答我下面这个问题：」加原话（`domain.askPrefix`），对话里仍只显示你打的那句。
**会发生什么**：这个会话是只读的 `domain` 角色。学根按 `skills/domain/SKILL.md` 的顺序找答案：先本科目知识页、科目页小结、各课学习记录；不够再按概念页 `sources:` 读原书 PDF 那几页（一次不超过 10 页）；这个词在别的科目学过也可以答，并说明出自哪一科；库里、书上都没有时先说明「…都没有 X」，再用自己的知识答，开头写「以下是学根自己的解释，不在你的库里」。每个说法带出处。答完不改库、不制卡。
**规则与限制**：
- 第一问的消息带 `⟦xuegen:domain|科目|标题⟧` 标记；转录时把 `/skill:domain …` 前缀和标记去掉，气泡只显示原话（`apps/desktop/src/renderer/core/board/domain.ts:72-86`、`apps/desktop/src/renderer/core/chat/message-renderer.tsx:109-113`）。
- 同一天同一科再点「问这门课 →」或总控「知识点」行的 chip 会回到今天那个问答会话，不新开；没有今天那个才新建，且打开时不发话（`apps/desktop/src/renderer/core/board/use-domain-session.ts:50-97`）。
- 只有新会话的第一问套前缀，之后的消息原样发（`apps/desktop/src/renderer/core/board/use-domain-session.ts:99-103`）。
- `domain` 角色一律拒写：`write`/`edit`、`course_close`/`course_plan`/`cycle_open` 等专用工具和清单外工具都拒；读工具与 `bash` 照常（写保护靠沙盒）（`apps/desktop/src/agent/guard/roles.ts:123-126,270-273`）。
- 技能规矩：按科目顺序找、找到够答就停；原书最多 10 页、不整章导出；不写文件、不制卡、不出检查理解题（`skills/domain/SKILL.md:16-33`）。
- 会话页签标题是「问 · {科目}」（`strings.domain.tabTitle`），会话列表的行也是；11-15 以前带「领域 · 」前缀的旧标记同样只显示「问 · {科目}」。恢复会话时靠消息里的标记认回 `domain` 角色（`apps/desktop/src/agent/guard/session-role.ts:60`）。

**背后是谁**：发送与待定科目 [core/board/use-domain-session.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/board/use-domain-session.ts)、[core/board/domain.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/board/domain.ts)；转录 [core/chat/message-renderer.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/chat/message-renderer.tsx)；角色 [agent/guard/roles.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/agent/guard/roles.ts)、[agent/guard/session-role.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/agent/guard/session-role.ts)；装配 [App.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/App.tsx)；技能 [skills/domain/SKILL.md](https://github.com/GongJiYang/xuegen/blob/desktop/skills/domain/SKILL.md)。
**相关**：[科目页](#科目页) · [新词徽标与开课前回想](#新词徽标与开课前回想) · [架构图](https://gongjiyang.github.io/xuegen/graph/)

## 找扩展阅读

**在哪、怎么用**：科目页「知识点」页签每一行末尾有「找扩展阅读」（`readingStrings.find`）；也可以在总控或这一科的问答会话里直接说「给『X』找几篇值得读的扩展文章」。点按钮等于打开这一科的问答会话并替你问这一句（`readingStrings.findPrompt`）。
**会发生什么**：学根先用库里 X 的概念页知道自己学到哪，再用网页搜索、抓网页、arXiv、OpenAlex 这些合法免费来源找 3–6 篇，回一张扩展阅读卡：卡头写「扩展阅读 · {知识点}」（`readingStrings.title`）和查了几次（`searched`），每篇一行标题（点开用系统浏览器打开）、来源站点 · 篇幅、一句为什么读；卡上两个按钮「加进书房待读」「打开」。
**规则与限制**：
- 结果是一个 `reading` 代码块里的 JSON（`topic` / `searched` / `items`，每条 `title` / `url` / `site` / `length` / `why` / `kind`），由 `core/content/reading.ts` 的 `parseReading` 校验：`url` 不是 `https://` 开头、缺字段、`kind` 不是 `web` / `arxiv` 的条目丢掉；整体解析失败时卡上显示「这份扩展阅读读不出来」和原文代码块。
- 「加进书房待读」不直接写库：把 `readingStrings.addPrompt` 发到总控，由总控按 `skills/reading/SKILL.md` 收：arXiv 先问再下载；网页抓正文存成 `raw/papers/<slug>.md` 再登记进论文待读。点过的按钮变成禁用的「已交给总控」。
- 扩展阅读不进计划、不排日子、不上今日卡。
- 联网工具给总控、问答会话和自由会话（`webAllowed`，`apps/desktop/src/agent/guard/web-tools.ts:13-15`）；课程会话和书的会话不联网，会回「课程会话（ctm）不联网：查网页、搜论文请到总控或这一科的问答里问。」（`webDeniedReason`，`:17-19`）。读到的东西只当资料。

**背后是谁**：扩展阅读卡 [bear/reading-card.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/reading-card.tsx)、知识点行 [bear/subject-concepts.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/subject-concepts.tsx)；解析 [core/content/reading.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/content/reading.ts)、文案 [core/content/reading-strings.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/content/reading-strings.ts)；技能 [skills/domain/SKILL.md](https://github.com/GongJiYang/xuegen/blob/desktop/skills/domain/SKILL.md)、[skills/reading/SKILL.md](https://github.com/GongJiYang/xuegen/blob/desktop/skills/reading/SKILL.md)。
**相关**：[问这门课](#问这门课) · [科目页](#科目页) · [书房](/shelf) · [架构图](https://gongjiyang.github.io/xuegen/graph/)

## 新词徽标与开课前回想

**在哪、怎么用**：总控「知识点」行的科目 chip 上会带「新 n」（`domainMergeStrings.fresh`）；问答会话不再画词表，所以组标题旁的「新」也就不再出现。另一处是总控「今天」块右边的「开课前回想一下」（`strings.panel.recallTitle`，说明 `recallCaption`「先想，想不起来再点开」）。
**会发生什么**：「新 n」标的是这一科最近一节课存了几页概念页，超过 7 天就不标。回想块只列还有主课要上的课（今天没上完的，加上逾期最早的那节）：按上一节（如 D3）列它存过的概念页标题，最多 8 页，标题去掉「CTM：」这类课程前缀；点标题在阅读层打开那一页。页多了显示「还有 n 页」（`recallMore`），能打开问答时点它进这一科的问答会话；块底「{科目} 全部概念页 → 知识点」（`recallDomain`）也打开问答。都不改库。
**规则与限制**：
- 「新 n」用科目列表里的 `latest`（最近一组）算：日期在今天往前 7 天内（含今天）才返回页数，否则 0；`FRESH_DAYS = 7`（`apps/desktop/src/renderer/core/board/domain.ts:146-159`、`apps/desktop/src/renderer/core/board/use-control-planbook.ts:281-291`）。
- 「新 n」只看最近那组的日期是否在 7 天内，分组本身来自 `domain.glossary`（`apps/desktop/src/renderer/core/board/domain.ts:146-159`）；组标题旁的「新」（`freshGroup`）随词表一起撤了，函数和文案还在，2/2 或下一张单再清。
- 回想每组最多 8 页（`RECALL_MAX = 8`），超出的只计数；上一节用课次减一（`D4`→`D3`）（`apps/desktop/src/renderer/core/board/recall.ts:13,31-45,102-115`）。
- 回想只算 `day.roles[course] === "main"` 且没做完的课；今天没有就看逾期最早的那节；没有可回想的组时整块不显示（`apps/desktop/src/renderer/core/board/recall.ts:48-90`、`apps/desktop/src/renderer/skins/bear/recall-block.tsx:22`）。
- 回想靠 `terms.list`（即 `course-terms.mjs list`）取存过的概念页，不是知识点词表；数据种类 `terms.list`（`apps/desktop/src/main/data/handler.ts:130-136`、`skills/course/course-terms.mjs`）。
- 回想块只在「今天」块显示、窗口够宽时出现，窄面板被 CSS 隐藏（`apps/desktop/src/renderer/skins/bear/control-panel.tsx:194-200`、`apps/desktop/src/renderer/skins/bear/recall-block.tsx:1-10`）。
- 知识点行只在科目列表读到且非空时显示；超过 4 颗 chip 收进「另外 n 个 ▾」（`apps/desktop/src/renderer/skins/bear/domain-strip.tsx:22,43-47,71-79`）。

**背后是谁**：知识点行 [bear/domain-strip.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/domain-strip.tsx)；回想块 [bear/recall-block.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/recall-block.tsx)；纯函数 [core/board/recall.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/board/recall.ts)、[core/board/terms.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/board/terms.ts)、[core/board/domain.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/board/domain.ts)；装配 [core/board/use-control-planbook.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/board/use-control-planbook.ts)；脚本 [skills/course/course-terms.mjs](https://github.com/GongJiYang/xuegen/blob/desktop/skills/course/course-terms.mjs)。
**相关**：[科目页](#科目页) · [问这门课](#问这门课) · [架构图](https://gongjiyang.github.io/xuegen/graph/)
