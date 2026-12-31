---
order: 40
---

# 课程会话（开课、上课、收课）

> 本页对应功能清单「课程会话（开课、上课、收课）」一组；核对于 2026-12-08，代码提交 5c8a96c。

这一组是一节课从开始到写进库的全过程：点开课、跟着学根学、到「今天学到这里」把结果收进课程页，再决定撤销、改计划、停用或恢复这门课。学完还想往前赶，可以「接着学」或把后面的课往前排；课上的偏好会记到科目页，整合日还要做周核实（可在「技能与设置 → 流程与设定」里关掉）；没排课的教材可以在这里排进周期。

## 开课

**在哪、怎么用**：入口多处：总控今日卡、计划本今天的课次和总进度、今天页焦点块和辅助课、科目资料页都写「学这节 →」（在学的那节写「接着学 →」），点了打开这科画布开始讲；没排期或没有课次可学时写「打开画布 →」（`studyRouteStrings.open`），点了只打开这科画布，不建待发请求、不发消息；今天已在旧的上课里开过、还没学完的写「接着上完 →」（`studyRouteStrings.finishOld`），点了回旧对话；没有对应科目、停用的仍写原来的字并走旧上课（`strings.cycle.start` / `strings.today.resume` / `control.card.study` / `progress.study`）；学完的一节写「看这节 →」（`studyRouteStrings.see`），在画布上学的打开画布停在「Dn 学的」那张收起来的卡，在旧对话里上的打开那次对话，两处都有画布优先，两处都没有就不显示按钮。「接着上次」块、标题栏会话名 ▾ 里的「学一门课」和旧皮肤：有科目时同样先走这条判断，没科目时仍写「开课 →」走旧上课；侧栏列表里没连上科目的课程行有今天 / 下一节时点了照旧走旧上课。总控今日卡「上课」一栏的小字写「在画布上讲」。也可以直接对学根说要上哪门课。打开科目画布时，标题栏下面是「课程进度」那一行，点「学这节」在画布上讲：先发 `canvas.startLesson`，再按这节课的小节顺序写讲解卡、移过去，不用进原来的上课；没有书、对不上小节的课次按课次主题在画布上讲（写明「没有对上原书」，不再进原来的上课），科目页的课次按钮和标题行「学 … → / 接着学 … →」也走这条新路（没排期时写「打开画布 →」，上到一半的旧课写「接着上完 → / 接着上完 Dn →」；走旧路的仍写「上这节 → / 接着上课 … →」），见[课程进度那一行](/canvas#课程进度那一行)。

**会发生什么**：第一次点开，切到这门课自己的会话（今天的第一次课开新会话）。同一天想上另一节，点那一节就给这一节开一个新会话，之前那节的会话留在侧栏；再点回那一节就切回它的会话，不重发开课消息；点已经开着的那一节只聚焦输入框。没点名课次（会话标签页、科目行）仍回到这门课当前的会话；没连上科目的课在侧栏列表里那一行（标题接上课次）和画布顶上那一行按同一处算是哪一节（在学且没学完 → 今天开过旧的上课且没学完 → `course.today` 默认那节，`core/board/current-lesson.ts`；学没学完两处都只用 `lessonDoneOf`，先看课程页同一份完成记录 `doneLessons`），那一行显示的课次和顶上跟着写同一节，学完的课次不再写「在学」。每次开课都会把今天默认或点名的那一节的编号和对应会话文件记下来（按课程 slug、按日期存）；没有排期表或没有课次的课不记，仍是一天一个会话。会话真正落盘后如果文件名变了，课程和这一节的记录一起改到新文件；同一会话里点「接着学下一节」后，也会把那一节记到这个会话（那一节今天已有自己的会话就不覆盖）。点开课只会**暂存**一条开场提示词（`studyPrompt` / `resumePrompt`，课次与日期取 `course.today` 的默认那节——只由排期表 + 完成记录算，课程页 `Next Session` 的文字只作为「开场要补的事」附在后面——只在开的这一节就是 `course.today` 的 `nextLesson`（讲了一半的，否则第一节没学的）时才附；点别的节、或今天排的但前面还有没学的那节都不附，没有排期表的课照旧附；还带课程文件位置；点某一行开课时就开那一行点名的那一节）：界面上先出本地开场卡（上次学完、下次起点、本周进度，这次开的课次和日期；没有排期表的课才显示起点文字），卡下面一个「开始上课」或「接着上次」按钮（`introStrings.start` / `introStrings.resume`）；点了按钮才把提示词发给学根，不点就不发。用户直接打字时不另发提示词，而是把它折在第一句话前面一起发。已经开过课再点「接着上课」或点回某节时，若记着的会话文件打不开，同样在新会话里出开场卡、暂存开场提示词，并把新文件记到这一节名下，不把对应表换成空白会话；真正发出开课请求后才记下新文件。学根收到后按开课顺序调 `course_close` 的 `brief` 取开课信息（只读，不改文件）、出「今日要点」，然后讲课。开课本身不写概念页；只有用户明确说要把没学的往后推时，学根才调 `course_close` 的 `shift`，这一步会改课程页的排期表并提交，没有要顺延的就什么都不写。开课取信息那一步会把默认那节（或点名的那节）、上次记录、讲解偏好一次取回来，学根不再逐个翻文件。

**规则与限制**：
- 每节课一个会话：同一天点另一节会开另一个会话，点回这一节就切回它的会话。会话里已经是别的课、更早日期的课或今天的另一节，就停下请用户从「今天」点那一节开新会话；例外只有消息末尾带 `⟦xuegen:ahead⟧`（接着学下一节）在同一个会话里接着讲，用户在会话里直接打字说想学另一节也照用户说的讲（`skills/course/SKILL.md:49`）。
- `Key Facts` 标了「状态：停用」的课不开、不收（`skills/course/SKILL.md:43`）。
- 课程页是只读状态文件（0444），只有 `course_close` / `course_plan` 事务能写（`skills/course/SKILL.md:16,18`）。
- 同一次点击只开一个会话：还没开完时再点不发第二条（`apps/desktop/src/renderer/core/board/use-course-sessions.ts:300`）；已经开过的那节课切回去不重发同一条请求（`apps/desktop/src/renderer/core/board/course-session-match.ts` 的 `alreadyAsked`）。
- 排期只是建议：用户想学哪节就讲哪节，不问今天有没有课，不解释排期，不提跳过了几节；开课只取信息不改排期，只有用户明确说要把没学的往后推才用 `shift`（`skills/course/SKILL.md:56,64`）。
- 排期的默认开哪节只有一处规则（`skills/course/course-today.mjs` 的 `lessonToday` 返回 `defaultLesson`；界面顶上和侧栏显示哪一节另按上面的顺序把在学和今天开过的旧上课排在它前面，那节学完了就不算）：讲了一半的那节 → 没有就今天排的第一节没学的（`todayLesson`）→ 没有就第一节没学的（`nextLesson`）→ null。讲了一半只认每条学习记录自己讲的那节——标题括号里写 `（收课：Dn · …）` 或 `（下课：Dn · …）`，标题没写课次才看该条 `- 课次：` 行开头的第一个课次，正文别处提到的不算；这条记录已经写了这节的「完成：」就不算；多节讲了一半时最近讲的在前（按标题的日期-NN，`skills/course/course-schedule.mjs` 的 `partialLessonIds`）。今天排过但已学完的那节只进 `plannedToday`，不再算「今天这节」。开课 brief、周期视图、科目页「知识结构」的今天共用同一份结果；学习栏「这节课」按这个会话讲的那一节显示（见「讲课」）。
- 「本周」也由同一份派生结果算：按课程所属周期的周（周期页 frontmatter 的 `start` 是第 1 周第一天），没有周期就退回自然周（周一到周日）；有排期表的课，当前周与本周进度一律用 `第 N 周 · MM-DD ~ MM-DD · 课次范围`（本周没课写「本周无课」），不读 `Key Facts` 手写的「当前周」，看板、dashboard、`course-state list` 与桌面都是这一个值；没有排期表的课照旧读手写。

**背后是谁**：开课判定 [core/board/opening-action.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/board/opening-action.ts)；会话与点击 [core/board/use-course-sessions.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/board/use-course-sessions.ts)；提示词 [core/today.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/today.ts)（`studyPrompt` / `resumePrompt`）；开场卡 [core/board/course-intro.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/board/course-intro.ts)、[bear/slots.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/slots.tsx)；按钮文字 [core/board/intro-strings.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/board/intro-strings.ts)、[core/strings.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/strings.ts)；工具 [agent/tools/course-close-tool.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/agent/tools/course-close-tool.ts)；技能 [skills/course/SKILL.md](https://github.com/GongJiYang/xuegen/blob/desktop/skills/course/SKILL.md)。
**相关**：[讲课](#讲课) · [收课](#收课) · [改计划 / 顺延](#改计划-顺延) · [功能清单的「课程会话」一组](/FEATURES#课程会话-开课、上课、收课) · [架构图](https://gongjiyang.github.io/xuegen/graph/)

## 讲课

**在哪、怎么用**：没有独立的「讲课」按钮，就是课程会话里的对话。学根按 teach 技能「诊断 → 计划 → 推导 → 检验」走；每轮讲完会出一个「检查理解」框（`> [!question]`），界面上变成一张题卡，卡上只有一个「去回答」按钮（答过是「看批改」，`exerciseStrings.goAnswer` / `viewGrading`）；点它到右侧学习栏逐题作答。讲不下去时可以让学根画字符图（`skills/diagram`），复杂图改用 mermaid。

**会发生什么**：开课后的第一条讲解回复以「今日要点」框（`> [!abstract]`）开头，列出这节最核心的术语。对话右侧有一条学习栏，四个页签：「今日要点」放这节的术语，「检查理解」放最近一轮的题目，「术语」放这节课的新词和答题用到的旧术语，「这节课」按这个会话讲的那一节的几节和要点、要用到的旧知识（点开看详情），整节课都能看见；会话里点「接着学下一节」后跟着变成后面那节。这节收课后，「这节课」仍只列这节（显示为已学），开场卡下的摘要换成「今天上完：… · n 节 · 用到 n 个旧知识点」（`structureStrings.lessonDoneSummary`），只有这节确实学完才写「今天上完」，今天没排课不再当成上完；「要用到的旧知识」只列这节以前学的；这个会话的课次在 `course.today` 和 `subject.structure` 两边都找不到时才显示整章（兜底），科目页「知识结构」的「今天」用默认那节（讲了一半的 → 今天排的 → 第一节没学的）（`core/structure/lesson.ts`、`core/structure/use-structure.ts`、`skills/domain/domain.mjs` 的 `today.done`）。整科全图在科目页「知识结构」。点题卡「去回答」或在「检查理解」页签里点某题，答题栏打开，一次答一题：写答案后自己调模型批改（打出「对 / 部分对 / 没对」并给评语），卡住可以要提示（最多 3 次）或跳过，也能追问这题。答题过程不进主对话；关栏（「回到课上 · 交给学根」）时才把这一轮的结果发成一条消息，学根据此补讲、接着上课，不再重批。讲课过程不写库：概念页要等收课才写。画布上学课用画布右侧自己的学习栏（内容从画布上的卡取，默认收起，见[学习栏](/canvas#学习栏)）；这条旧的上课学习栏只在课程会话里显示，两边的开合分开记。

**规则与限制**：
- 「今日要点」标题写「今日要点 · 课程短名 课次」，4–8 条，每条一行术语加定义；同一节课只出一个框（`skills/teach/SKILL.md:94-103`）。
- **讲课清单**（#554）：开课时 `skills/reading/lesson-outline.mjs` 从原书 PDF 抽出这节课的小标题、例题、定理、定义（带书内页码），随开课信息交给学根。学根在今日要点框后面出一个「讲课清单」框（`> [!todo]`），每条标「讲 / 略讲 / 不讲（理由）」：完成条件要用的条目不能标不讲，定义和定理至少略讲，讲法可以压缩，知识点不省；顺序可以改、几条可以并讲，但要在框里写明。每讲一块之前先读原书那几页，讲完在回复最后一行写「讲完：… · 下一条：…」。清单比一节课能讲的多时，开场说清今天大概讲到哪。还没讲过的方法不出要你作答的题。抽不出清单时（没链书、不是 PDF、本机没有 `pdftohtml`），学根自己读原书列，或者照常讲（`skills/teach/SKILL.md`「讲课清单」）。
- 「检查理解」一题一个 `> [!question]` 框，框里只放题干、不放答案；题卡按钮是「去回答」（答过「看批改」），提示、跳过、追问都在右侧答题栏里（`skills/teach/SKILL.md:104-115`）。
- 陪读（书房导读、课后读、自读）不出检查理解题，只帮用户读懂那几页——括号里这三个叫法是技能原文，照抄（`skills/teach/SKILL.md:109`）。
- 讲到一个完整的关键关系就停，没有字数和段数限制；说「继续」就接着讲下一个，不停下来等答题；说过「别出题」本会话不主动出题。出题在关键关系讲完、或回答显示没把握时，一次 1–2 道；按答题表现加快或放慢、回退一步换讲法。冲突时的优先级：事实与安全 > 用户当场的要求 > 课程与偏好 > 技能默认 > 界面格式（`skills/teach/SKILL.md`「规则冲突时听谁的」「讲解」「检验」「按表现调整」）。开课第一条回复最多一道回忆题，答完或直接说「继续」都行；上次欠下的补写、验收题等讲到相关内容后再出。课程页「下次起点」写了几道补缺口的题也一样，学根照样只出一道，其余讲到相关内容再出，补问时换数字或换对象、不出原题。开课不念排期内部情况，只在今天要上的内容因此变了时说一句；界面加的「先重读课程页」提示，学根静默照做、不汇报，且只在课程页在你最后一次说话之后真的改过时才加（`skills/course/SKILL.md`「以文件为准」「开课顺序」、`core/board/session-freshness.ts` `needsRefresh`）。
- 字符图放在 ` ```text ` 围栏里，画完必须跑 `diagram-check.mjs` 校验；节点超过 6 个或连线会交叉时改用 mermaid（`skills/diagram/SKILL.md:10,22,33,46-51`）。
- 学习卡自动对照原书可以在「技能与设置 → 流程与设定」里关掉；关着时不再显示「已对照原书 / 在对照原书 / 没对照原书」，已有结果照旧显示。
- 讲课阶段不写任何库文件（`skills/course/SKILL.md:42`）。

**背后是谁**：讲法与版式 [skills/teach/SKILL.md](https://github.com/GongJiYang/xuegen/blob/desktop/skills/teach/SKILL.md)；字符图 [skills/diagram/SKILL.md](https://github.com/GongJiYang/xuegen/blob/desktop/skills/diagram/SKILL.md) 与 [skills/diagram/diagram-check.mjs](https://github.com/GongJiYang/xuegen/blob/desktop/skills/diagram/diagram-check.mjs)；右侧学习栏 [bear/study-panel.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/study-panel.tsx)、[bear/structure-lesson.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/structure-lesson.tsx)、[core/structure/lesson.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/structure/lesson.ts)、[core/chat/pin-board.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/chat/pin-board.ts)；答题栏 [bear/answer-panel.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/answer-panel.tsx)、[core/exercise/use-answer-panel.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/exercise/use-answer-panel.ts)、[core/exercise/result-message.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/exercise/result-message.ts)；文案 [core/exercise/strings.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/exercise/strings.ts)；批改 [apps/desktop/src/agent/exercise.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/agent/exercise.ts)。
**相关**：[开课](#开课) · [收课](#收课) · [制卡](https://gongjiyang.github.io/xuegen/anki#制卡) · [架构图](https://gongjiyang.github.io/xuegen/graph/)

## 上课视图

**在哪、怎么用**：设定里已经没有「上课视图」；旧对话一律按对话看，学根讲的学习卡排在对话里，讲解卡看得到。旧的上课画布已经没有入口了（代码暂留，第 5 步再删）；以前在旧上课画布上手写过的笔记还存着，但在对话里看不到。

**画布上能做什么**（以下都是旧上课画布的能力，现在已经没有入口了）：
- 底部的消息框平时收成右下角的小按钮「问学根」，不挡正文；打开一节课、换一节课都是收起的。点它或按 ⌘J 就展开，光标进框里；发完、点一下画布、没在回答且框里没字时按 Esc / ⌘J 或点「收起」收回，里面有没发的字就不收，字不会丢。学根在回答时小按钮写「回答中」，旁边是停止，按 Esc 撤回这次提问（收着、展开都行），原话放回输入框；开着弹框、菜单或自己点开的提问小卡时，第一下 Esc 先关它，再按才撤回。学根问你话时自动展开，答完再收。右边开着原书、术语那一叠时小按钮改放左下角。下课、制卡和停止都在展开后的框里。
- 出错、停下或自动重试时，提示只在底部中间说一条：输入框收着时在「问学根」上面，展开时在白卡正上方、同宽，查看模式下也看得见；提问失败写「「提问」没答出来：<摘要>」（超过 24 个字截断，全文放在悬停提示里），讲下一张失败写「下一张没写出来：<摘要>」，其他代发动作失败只写摘要，手动停止照旧写「已停止 · 重新回答…」，失败的回答已经写出一部分又没进提问卡时放进「详情」最前面；提问卡没有正文时，正在回答（含自动重试中）写「在回答…」，已经结束、出错或停下写「还没有回答」；切走再回来、关窗重开后，最后一次出错的提示和「重试」还在；没在回答的提问写「还没有回答」；同时有「现在问不了」的提示时只显示那一条。问不了时画布上替用户发消息的按钮变灰，自动预写下一张也不发，好了以后恢复。
- 拖卡头移动卡片；滚轮平移，鼠标停在哪都行；长目录、长汇报滚它们自己，⌘ + 滚轮缩放。
- 没选中卡片时，在输入框里提问会贴到正在看的那一节旁边，重新打开后还在那一节；旁边的提问收成段落旁的「问 n」，点了展开；自己拖过、上过色、连过线的不收，重新打开后位置、颜色和连线都还在。
- 标题栏左边的「目录」点开浮在画布左上角，点一条跳过去并收起；标题栏上的「生成下一节」让学根接着讲。窗口窄时，缩放和「上下文」收进标题栏的「⋯」菜单。自动预写下一节可以在「技能与设置 → 流程与设定」里关掉，关了就点「生成下一节」才写；上一条回答出错或停下时先不预写。
- 选中一段文字，可以拿它新建节点，也可以直接问「这句哪里不懂」。双击空白处新建一个节点。新建的节点会自动选中并可以直接打字，被挡住时画布会移过去；打开以前的课也能看「原书」和术语。
- 选中节点后上方出工具条：上色、换形状、删除、由这节新建、放回自动排。
- 从节点边缘拖出连线：连到另一个节点就连上；线上可以改颜色、加字、删除。

**画布存在哪**：画布存进这节课的会话里，下次打开这节课还在。

**相关**：[讲课](#讲课) · [架构图](https://gongjiyang.github.io/xuegen/graph/)

## 查看模式

**在哪、怎么用**：旧上课画布标题栏「缩放」右边是「查看」按钮（眼睛图标 + 「查看」，`title`「只看不改 ⌘L」，`aria-pressed` 表示开没开）；旧上课画布已经没有入口了，下面说的是留下的旧代码和画布页。窗口窄、缩放收进「⋯」时「查看」仍留在栏上。快捷键 ⌘L 切换；焦点在输入框里也管用，有弹框时不拦，对话式、总控等没有画布的页面不拦。开着时按钮底 `var(--accent-3)`、边 `var(--accent-9)`、字 `var(--accent-11)`。开没开只存在 `core/canvas/view-mode.ts` 一处：旧上课画布记 `localStorage` 的 `xuegen.canvas.viewMode.lesson`，画布页记 `xuegen.canvas.viewMode.page`，读写包 try/catch，坏值当没开，第一次是关的；同类画布共用，换课、换画布、重开学根都还在，两种画布互不影响。打开的那一刻清掉选中的卡和线、工具条收起、正在拖的放下，画布位置和缩放不变。

**开着时什么不能做**：不能拖卡片、不能从圆点拉连线、点卡片或点线不选中；双击空白不新建；Delete / Backspace 不删；往画布页拖文件不放；滚轮只上下走（左右的量丢掉），捏合、⌘ / Ctrl + 滚轮不缩放但拦掉默认行为；鼠标在画布世界 `.bear-canvas-world` 里竖着滚一律移动画布，卡片里能竖滚的列表和输入框不抢，横着滑时里面能横滚的代码块自己滚、否则什么都不动；浮在上面的长列表（目录、展开的下课卡、原书术语那一叠、确认框）照旧滚自己，滚到头不带动画布。选中文字不弹浮条（⌘C 照常），笔记文字只读、× 不显示，鼠标经过不冒出「问」和连线圆点（样式隐藏，不在每段里判断）。按住空白处拖仍能四面移动。

**什么照常**：点原书页码、术语小卡、「想一想」作答、目录跳转、「生成下一节」、缩放按钮、「看全部」、双击卡片放大。

**画面只剩正文**：上课画布不显示下课那一行、标题栏的目录按钮、平时的「问学根」；开着的目录和展开的下课卡收起。下课卡不画的时候不记成「看过了」，关掉查看后该自动展开的还会展开。照样看得见：「回答中」和停止、学根的确认框和输入框、报错、⌘J 叫出来的输入框（用完收回，又不显示）。关掉查看后这些都回来。

**相关**：[讲课](#讲课) · [画布页](/canvas#画布页) · [架构图](https://gongjiyang.github.io/xuegen/graph/)

## 收课

**在哪、怎么用**：课程会话输入框第二排、`＋` 右边的主按钮「下课」（`endStrings.end`，悬停 `endHint`）；点它旁边的 ▾ 只有「只总结（不下课）」（`endStrings.onlySummary`）、「只制卡」（`onlyCards`）和手动收课三项（「收课」`strings.lesson.closePlain`、「收课，不写概念页」`closeNoWiki`、「不记录，直接结束」`closeNoRecord`）。也可以对学根说「今天学到这里」（`strings.topBar.todayDone`，⌘E 同效，快捷键在 `bear/shell.tsx:158-161`）。学根随后调 `course_close` 工具。这一节已学完（`lessonDoneOf(...) === true`，不管是在这里下的课还是在画布上点的「学完了」）时，旧对话里不出「下课」和 `/收课`；没学完或认不出是哪一节照旧；刚下完课那一刻的「撤销下课」「制卡」照旧。

**点「下课」会怎样**：界面先用脚本写好一条学习记录骨架（`### <日期>-NN（下课：D5 · 小结待写）`），写骨架时顺手按收课规矩归档旧记录（`Learning Record` 只留最近 2 条）并让 jj 记一笔「下课」，马上把带 `⟦xuegen:close-finish⟧` 的一句发给学根。学根在后台照 course 技能「下课之后」补完：按证据决定勾不勾（完成条件没满足就不勾，记录里写清还差什么），把「学到哪」「还差什么」「下次从哪开始」三句写进这条学习记录（只存在课程页的学习记录里，界面不另存），起草卡片（按 wiki-save「课程卡」规则，只列不写），最后回复只说仍待验证几条、卡片草稿几张、改了哪些页面。补完在后台做，可以直接切去别的会话，切会话不打断。对话里留一张「下课了 · D5」卡（`bear/end-card.tsx`、`end-card-summary.tsx`、`core/chat/end-results.ts`、`core/chat/use-end-summary.ts`）：学根补完后按记录编号（`course.record`）读课程页这条记录的三句，卡上直接写这节课怎么样了——记录有「完成：Dn」写「学完了」，没写完成且「学到哪」是「没讲完」写「没讲完，下次接着讲」，没写完成且「学到哪」是「讲完了」写「讲完了，还没验证」；下面列三句（`dl`），「下一节 Dn · 日期」只在下一节和刚下课的不是同一节时显示；其余收进默认收起的「详情」：学根的回复（只有画布有）、「学习记录已记下（时间）」、「学习卡张数」那行和检查那行，一样都没有就不画「详情」；「今天的量 / 难度」和「接着学 D6 →」仍在外面。没有这三句的旧课照原样显示；学根在写、等你点头、中途停了这三种状态也不变。等你回答时卡上写「等你点头」，真写完才写「补完了」。用画布上课时，下课卡是标题下面一行，收起时那一行写状态文字（正在读时仍写「学根补完了」），点「展开」看全部，学根补完的汇报和「接着学 D6 →」按钮都在这张卡上。学根补完后自动展开一次，点画布空白、按 Esc 或点「收起」收回一行。

**会发生什么**：学根先 `stage` 开暂存（正式库一个字不动），在暂存里改这次要改的全部内容，再 `check`，通过后 `commit` 一次提交并上锁。可能改到的库内文件：课程页 `wiki/courses/<slug>.md`（`Learning Record` 的 `完成：` 行与记录正文、非课次任务的勾、`Next Session`）；旧记录归档 `wiki/courses/<slug>/records/YYYY-MM.md`；概念页 `wiki/knowledge/concepts/<科目>/`；索引 `wiki/index.md`；日志 `wiki/log.md`；收课截图 `wiki/courses/<slug>/snapshots/`；主课的课后读写进课程页 `wiki/courses/<slug>.md` 的「## 课后读」；科目页 `wiki/subjects/<科目>.md` 的「## 领域小结」；提交时自动重画 `wiki/_generated/courses.md` / `.html` 看板，库里有书房时同时重画书房索引 `wiki/shelf/index.md`。这一串会调模型；正常一次收课会写库（重复收课没有新内容时除外）。

**规则与限制**：
- 只收本会话里真的讲过的课；一句没讲就回「这节课还没讲，没有可收的」，不写文件（`skills/course/SKILL.md:75` 第 0 步）。
- 下课骨架记哪一节：界面先从会话里带「开课 / 接着上次 / 接着学下一节」标记的消息（含折在用户第一句话前的开课消息）中取**最后一条**认得出课次的，文字分别来自 `studyPrompt` / `resumePrompt` / `aheadPrompt`；都没有才看会话标题（先去掉课程名再认，避免把「CS 61」这类课名里的数字当课次），还取不到就不传 `lesson`，由脚本用默认那节。用户自己打的「从 X 开始」不算课次。默认那节与开课 brief 同口径：都用 `lessonToday` 的 `defaultLesson`（讲了一半的 → 今天排的第一节没学的 → 第一节没学的 → null；`skills/course/course-today.mjs`）；`end --lesson <id>` 可以点名写哪节。`end` 返回的 `next` 是下课后把刚下课这节先放一边、重新算出的 `defaultLesson`（不能是刚下课这一节；只剩这节时为 null）；学根补完后，下课卡的「下一节」和「接着学 Dn →」按钮都用补完后的默认那节（`useNextLesson`）；「下一节」一行只在下一节和刚下课的不是同一节时显示。下课卡的三句按记录标题开头的 `YYYY-MM-DD-NN` 去课程页学习记录里读（`core/chat/use-end-summary.ts`），只存在课程页，不另存。
- `commit` 前不碰正式库，不 unlock/lock、不直接写课程页；`check` 不过或报 `conflict` 就停下，不硬改（`skills/course/SKILL.md:75`、`skills/course/references/close.md:21-29`）。
- `wiki/index.md` 不能删条目和标题，条目后面的说明可以改（日期、课次数写错了就改对）（`skills/course/close/rules.mjs`）。
- 一次收课只开一个暂存、只提交一次；漏项在本次暂存里补（`skills/course/SKILL.md:85`）。
- 哪几节学完了，只认学习记录里**行首单独一行**的「完成：…」（含归档记录 `records/YYYY-MM.md` 里的同样行）；行首可以有列表符或加粗，冒号全角半角都认；「未完成：D6」、句子中间的「完成：」不算；括号里的备注不算（「完成：D7（收课）」取 D7）。课次 id 以排期表为准：表里写 `L3`、`第3讲`、`W2-1` 就按这些认，表里没有的名字不算（`周核实W6` 这类周核实 id 例外）；没有排期表的老课程按写出来的名字算。开课取信息、下课、科目页 ✓、排紧都用这一份（`skills/course/course-schedule.mjs` `completedIds`、`skills/course/done-ids.mjs`，#523）。
- 有讲课清单的课，收课时先核对：逐条看讲了 / 略讲了 / 没讲，写进学习记录的「清单：」一行（没有这一行 `check` 不让提交）。完成条件用到的条目没讲到，这节不打勾，没讲的写进下次起点。今日要点和课上给的定义、定理、公式会回原书那一页对一次，对不上的写「更正：」一行，概念页按原书写，收课回复里会告诉你；这里的核对是收课步骤，不受「自动对照原书」开关影响（`skills/course/SKILL.md`「核对讲课清单与原书」、`close/rules.mjs` `checkOutlineLine`）。
- 收课时会把这节课的对话原文存进库里 `wiki/courses/<课>/lectures/raw/`（不调模型，Obsidian 里能看）。原文在科目页「讲义」页签里按课次列出。
- 写完这次记录后 `Learning Record` 超过 2 条就 `archive`，多出的整条挪进按月归档（`skills/course/close/archive.mjs`、`skills/course/references/close.md:30`）；下课也会顺手归档旧记录。课程页尽量不超过约 200 行（「课后读」不算），超过了只提醒、不拦，照常提交。
- 概念页写 4–8 个本次术语，已有同名页就补充不重建（`skills/course/SKILL.md:42`）。
- 课后读：讲课时在小标题后标原书页码；收课把今天讲到的页写一条进课程页「## 课后读」，日期今天，不扩成整节、不拆到后面几天（`stage` 的 `brief.afterRead.sections` 只作候选）。课后读默认不新增，可以在「技能与设置 → 流程与设定」里打开（`skills/course/SKILL.md` 收课清单 ①）。
- 领域小结 3–20 行，只改这一节和「讲解偏好」，别的不动（`skills/course/SKILL.md:86`）。
- 可写的库内路径由课、科目、链着的书决定（`skills/course/close/rules.mjs:62-82`）；课程会话用编辑工具直接写课程页/概念页会被拦（`apps/desktop/src/agent/guard/roles.ts:303-320`）。

**背后是谁**：按钮与提示词 [core/chat/lesson-actions.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/chat/lesson-actions.ts)；工具 [agent/tools/course-close-tool.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/agent/tools/course-close-tool.ts)；事务脚本 [skills/course/course-close.mjs](https://github.com/GongJiYang/xuegen/blob/desktop/skills/course/course-close.mjs) 与 `skills/course/close/`（staging / rules / archive / durable / board / jj）；技能与格式 [skills/course/SKILL.md](https://github.com/GongJiYang/xuegen/blob/desktop/skills/course/SKILL.md)、`skills/course/references/close.md`、`record.md`、`snapshot.md`；看板脚本 [skills/course/render-board.mjs](https://github.com/GongJiYang/xuegen/blob/desktop/skills/course/render-board.mjs)、[render-snapshot.mjs](https://github.com/GongJiYang/xuegen/blob/desktop/skills/course/render-snapshot.mjs)。
**相关**：[撤销收课](#撤销收课) · [周核实](#周核实) · [课后读](https://gongjiyang.github.io/xuegen/shelf#课后读) · [领域小结](https://gongjiyang.github.io/xuegen/domain) · [制卡](https://gongjiyang.github.io/xuegen/anki#制卡) · [架构图](https://gongjiyang.github.io/xuegen/graph/)

## 讲义

**在哪、怎么用**：科目页「讲义」页签里勾一节或几节上课原文，点「整理成讲义」；也可以直接在课程会话里说「把 <日期> 那节整理成讲义」。学根按 `lecture-notes` 技能把选中的原文整理成一篇讲义。

**会发生什么**：只读 `wiki/courses/<课>/lectures/raw/` 里选中的那几份原文，按讲的顺序分节、保留例子和推导、把来回问答收成「当时你问」小框、标原书页码、术语链到已有概念页，最后列「还没验证的」。写成 `wiki/courses/<课>/lectures/<日期>-<短名>.md`（frontmatter `kind: lecture-notes`、`title`、`date`、`sources`），经 `course_close` 一次小事务（`stage` → 写这一个文件 → `check` → `commit --label 讲义`）提交。原文一个字不动。

**规则与限制**：
- 讲义提交只许新增或改 `wiki/courses/<课>/lectures/` 下的 `.md`；碰 `lectures/raw/` 原文或课程页会被拒（`skills/course/close/staging.mjs`）。
- 「讲义」提交不在「撤销这次收课」范围内，撤销收课不会撤它。
- 讲义按需生成，不改课程进度、不新建概念页。

**背后是谁**：技能 [skills/lecture-notes/SKILL.md](https://github.com/GongJiYang/xuegen/blob/desktop/skills/lecture-notes/SKILL.md)；提示词 [core/lectures/prompts.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/lectures/prompts.ts)；事务 [skills/course/course-close.mjs](https://github.com/GongJiYang/xuegen/blob/desktop/skills/course/course-close.mjs)。
**相关**：[收课](#收课) · [科目页](/domain#科目页) · [架构图](https://gongjiyang.github.io/xuegen/graph/)

## 多学 / 补课

**在哪、怎么用**：两处入口。收课后出现「接着学 D5 →」（`compactStrings.ahead`；用画布上课时只在下课卡上，对话式在输入框里），点它先走画布讲下一节（`studyRoute.study(slug, id)`），返回 `false` 才在这个会话发提示词。同一门课收过两次课后，输入框里多一个「今天到这里」（`compactStrings.wrapUp`），点开是重排预览框「多学了：后面的课往前排？」（`compactStrings.title`）。科目页没学的课次点「学这节 →」开那一节（和今日卡同一条路，在画布上讲；没排期时写「打开画布 →」，上到一半的旧课写「接着上完 →」；走旧路的仍写「上这节 →」）。

**会发生什么**：「接着学 D5 →」先去画布讲下一节；画布接不了才发一条「接着学下一节 D5」的提示词，学根按 course 技能讲下一节，讲完照常收课。「今天到这里」先跑一次只读预览，弹框按课次列出「课次 / 原来 / 改后」三列日期，下面可选「往前排（默认）」或「日期不动，空出那天」；点「确认」才按所选方案改课程页排期，jj 记一笔「排紧」。预览和确认都不动别的库文件。

**规则与限制**：
- 「接着学」只在收课回答完之后出现，没讲下一节时不给这个按钮（`core/chat/lesson-actions.ts:60-79`）；点了先走画布讲下一节，画布返回 `false` 才在旧对话里发提示词。
- 旧对话里这一节已学完（`lessonDoneOf(...) === true`）时不出「下课」和 `/收课`；没学完或认不出是哪一节照旧；刚在这里下完课那一刻的「撤销下课」「制卡」照旧。
- 排紧只改这门课还没上的课次日期，结课日期跟着前移，周期不动；选「日期不动」时只在前面空出那天，后面的课日期都不变（`core/course-compact/view.ts`、`skills/course/course-close.mjs:607-645`）。
- 没有要挪的课次时弹框只说「后面的课不用挪。」，点「知道了」关掉，不写任何文件（`core/course-compact/use-compact-preview.ts`）。
- 总控的「撤销这次改动」认得「排紧」提交，能整轮撤回（`apps/desktop/src/main/data/plan-undo.ts:17`，`CHANGELOG.md` v0.23.0）。

**背后是谁**：按钮与提示词 [core/chat/lesson-actions.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/chat/lesson-actions.ts)、[core/chat/use-lesson-actions.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/chat/use-lesson-actions.ts)；下一节 [core/course-compact/use-next-lesson.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/course-compact/use-next-lesson.ts)；预览与视图 [core/course-compact/use-compact-preview.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/course-compact/use-compact-preview.ts)、[core/course-compact/view.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/course-compact/view.ts)、[bear/compact-dialog.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/compact-dialog.tsx)；文案 [core/course-compact/strings.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/course-compact/strings.ts)；科目页章节表 [bear/subject-chapters.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/subject-chapters.tsx)；脚本 [skills/course/course-close.mjs](https://github.com/GongJiYang/xuegen/blob/desktop/skills/course/course-close.mjs)（`compact`）；数据通道 `course.compactPreview` / `course.compactApply`（[apps/desktop/src/main/data/course-compact.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/main/data/course-compact.ts)）。
**相关**：[收课](#收课) · [改计划 / 顺延](#改计划-顺延) · [科目页](/domain#科目页) · [架构图](https://gongjiyang.github.io/xuegen/graph/)

## 撤销收课

**在哪、怎么用**：下课（或手动收课）回答完之后，输入区按钮换成「撤销下课」（下课后，`endStrings.undo`）或「撤销这次收课」（手动收课后，`strings.lesson.undoClose`，悬停 `undoCloseHint`），旁边仍有「制卡」；「下课了」卡右上角也有「撤销下课」。用画布上课时，输入框里不再画「撤销下课」和「接着学 Dn →」，两样都只留在下课卡上；对话式照旧，两边都在。也可以直接对学根说撤销这次收课。底层跑 `course_close` 的 `undo`。

**会发生什么**：学根按这门课的 slug 找最近一条「收课 slug 日期」提交，把那次改过的已有文件恢复到收课前：课程页勾、记录、概念页补充、索引、日志、书页、科目页、看板等。那次收课**新建**的页（新概念页、卡片页）保留不删，列出来问用户要不要删；那次新建的归档文件 `records/YYYY-MM.md` 会一起撤掉（记录已回到课程页，不留重复）；Anki 里的卡也不动。撤销本身记一笔 jj「撤销收课」。

**规则与限制**：
- 只撤最近一条本课的「收课」提交；`存档点`、`偏好`、`讲义` 的提交不在撤销范围（`apps/desktop/src/agent/tools/course-close-tool.ts:55-62`、`skills/course/course-close.mjs:219`）。
- 需要库在 jj 下；不是 jj 仓库会报错（`skills/course/course-close.mjs:288`）。
- 收课之后这些文件又被改过就拒绝撤销，避免盖掉后来的改动（`skills/course/course-close.mjs:349`，`guardLaterChanges`）。
- 没有可恢复的已有文件时只列新建页、不提交（`skills/course/course-close.mjs:341-378`）。

**背后是谁**：按钮 [core/chat/lesson-actions.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/chat/lesson-actions.ts)；工具 [agent/tools/course-close-tool.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/agent/tools/course-close-tool.ts)；撤销实现 [skills/course/course-close.mjs](https://github.com/GongJiYang/xuegen/blob/desktop/skills/course/course-close.mjs)（`cmdUndo`）与 `skills/course/close/restore.mjs`、`jj.mjs`。
**相关**：[收课](#收课) · [改计划 / 顺延](#改计划-顺延) · [架构图](https://gongjiyang.github.io/xuegen/graph/)

## 改计划 / 顺延

**在哪、怎么用**：两处界面入口。上课行右侧「⋯」→「挪到别的日子…」（`strings.control.card.menu.move`，副行「交给总控改排期」），它把请求交给总控、先问挪到哪天；计划本页「总进度」课行「改计划」（`strings.progress.editPlan`）就地开输入框（占位 `editPlanPlaceholder`）加「提交」（`progress.submit`）。也可以直接对总控说。课程会话里开课不再自动改排期；只有用户明确说要往后推时，学根才调 `course_close` 的 `shift`。

**会发生什么**：改计划只在总控会话里做，学根用 `course_plan` 的 `stage` 开计划暂存，改课次内容、需要时在同一暂存里跑 `schedule` 重排日期，写一条 `wiki/log.md`，`check` 通过后 `commit`（jj 记「计划」），并自动重画看板。用户明确说要把没学的往后推时，由 `course_close` 的 `shift` 一步完成：stage → 顺延没学的课次 → 校验 → 提交（jj 记「顺延」）；没有要顺延的就删暂存、不提交。开课时只调 `course_close` 的 `brief` 取信息（只读，不改文件）。要换的上课日和周期周模板冲突时，学根会先说明撞在哪、给几种改法让你选。

**规则与限制**：
- 改计划只在总控；课程会话里提出时，学根请用户回总控（`skills/course/references/plan.md:127-134`）。
- 日期只由脚本算，模型只列课次（`skills/course/references/plan.md:104-125`）；`course-schedule.mjs` 的 `--write` 在沙盒里会被拦，写入只经 `course_plan` / `course_close`。
- 主课不固定日期、不设完结，没学的留在原来那天，不砍课不压缩，周期长度跟主课排期走，周期结束日按排期表最后一节算（`skills/course/references/plan.md:121`）。存盘的周期页与路线页日期要跟上时跑 `cycle.mjs sync`：先 `--dry-run` 给你看后移几天，同意后再写（脚本自己记一笔 jj，`skills/cycle-plan/SKILL.md` 的「脚本」一节）。
- 计划暂存只写课程页（含 `wiki/courses/<slug>/`）、本科目页、`index.md`、`log.md`；不写概念页和卡片（`skills/course/references/plan.md:17`）。

**背后是谁**：菜单 [bear/lesson-menu.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/lesson-menu.tsx)；挪课提示词 [core/board/control-prompts.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/board/control-prompts.ts)（`moveLessonPrompt`）；总进度表单 [bear/progress-panel.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/progress-panel.tsx)；工具 [agent/tools/course-plan-tool.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/agent/tools/course-plan-tool.ts)；脚本 [skills/course/course-close.mjs](https://github.com/GongJiYang/xuegen/blob/desktop/skills/course/course-close.mjs)（`brief`、`shift`、`schedule`）与 [skills/course/course-schedule.mjs](https://github.com/GongJiYang/xuegen/blob/desktop/skills/course/course-schedule.mjs)。
**相关**：[开课](#开课) · [排课](#排课) · [架构图](https://gongjiyang.github.io/xuegen/graph/)

## 停用 / 恢复课程

**在哪、怎么用**：计划本页的「总进度」块里，每门主课行右侧「⋯」（`courseStopStrings.more`）→「停用这门课…」（`stop`）→ 确认框「停用 {name}？」（`dialogTitle`）里的「取消」/「停用」（`cancel`/`confirm`）。停用后这门课收进块底「已停用 n 门 · …」折叠（`summary`），每门一个「恢复」（`resume`）。

**会发生什么**：停用把课程页 `Key Facts` 加一行「- 状态：停用（日期，原因）」，jj 记「停用 slug 日期」；恢复去掉这行，排期表日期不动，没上的课次留在原来那天，jj 记「恢复 slug 日期」。两种操作都走计划暂存同一套事务：暂存、校验、原子提交、上锁、刷看板。停用的课不再排课，也不出现在今天、周表格和总进度主表里；学习记录、概念页、卡片都保留。

**规则与限制**：
- 停用行格式由脚本统一处理，恢复只去掉停用行、不改日期；原因默认「用户在总进度里停用」（`skills/course/course-stop.mjs`）。
- 停用课不进周期、不进看板主表（`skills/course/references/plan.md:123`）；停用课也不开课、不收课（`skills/course/SKILL.md:43`）。
- 恢复不动排期表日期，没学的课留在原来那天（`skills/course/course-stop.mjs`）。
- 数据通道 `course.stop` / `course.resume` 在 main 端分派到脚本（`apps/desktop/src/main/data/handler.ts:267-268`），界面不直接写课程页。

**背后是谁**：界面 [bear/course-stop.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/course-stop.tsx)、[bear/control-panel-blocks.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/control-panel-blocks.tsx)；文案 [core/course-stop/strings.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/course-stop/strings.ts)；视图 [core/course-stop/view.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/course-stop/view.ts)；脚本 [skills/course/course-stop.mjs](https://github.com/GongJiYang/xuegen/blob/desktop/skills/course/course-stop.mjs)。
**相关**：[改计划 / 顺延](#改计划-顺延) · [开课](#开课) · [架构图](https://gongjiyang.github.io/xuegen/graph/)

## 讲解偏好

**在哪、怎么用**：课上说一句「以后讲 科目 都…」就会被记下；学根先给出一行偏好原文等确认。「技能」工具的「讲解偏好」块（`prefsStrings.title`，说明 `hint`）按科目列已记的偏好，每行一个「删掉」（`remove`），删掉不弹确认。

**会发生什么**：确认后学根用 `course_close` 走一次小事务：`stage` → `add` 本科目页 `wiki/subjects/<科目>.md` → 只改它的「## 讲解偏好」一节 → `check` → `commit` 带 `label: "偏好"`，jj 记「偏好 slug 日期」。删一条偏好走 `prefs.remove`，脚本删科目页该节里完全相同的 `- ` 行，记 jj「偏好 subject 删一条」，下节课起不再照它讲。

**规则与限制**：
- 只改本科目页的「## 讲解偏好」，改别处 `check` 会拒绝；这一节不超过 15 行，行末带日期（`skills/course/SKILL.md:46`、`skills/course/references/close.md:24`）。
- 与旧行冲突时只原地替换冲突的那一条，其余几条原样保留（`skills/course/SKILL.md:46`）。
- 「偏好」提交不被「撤销这次收课」撤销（`apps/desktop/src/agent/tools/course-close-tool.ts:55-62`）。
- 说「这次…」只在本会话照做，不写文件；`profile.md` 只在用户明确要求时写（`skills/course/SKILL.md:46`）。
- 课程会话用编辑工具只能写本科目页（`apps/desktop/src/agent/guard/roles.ts:298-301,318-320`）。

**背后是谁**：界面 [bear/prefs-block.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/prefs-block.tsx)；视图与数据 [core/prefs/use-prefs.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/prefs/use-prefs.ts)；文案 [core/prefs/strings.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/prefs/strings.ts)；数据种类 `prefs.list` / `prefs.remove`（`apps/desktop/src/main/data/handler.ts:275-277`）；脚本 [skills/course/subject-prefs.mjs](https://github.com/GongJiYang/xuegen/blob/desktop/skills/course/subject-prefs.mjs)；技能规则 [skills/course/SKILL.md](https://github.com/GongJiYang/xuegen/blob/desktop/skills/course/SKILL.md)。
**相关**：[收课](#收课) · [领域小结](https://gongjiyang.github.io/xuegen/domain) · [架构图](https://gongjiyang.github.io/xuegen/graph/)

## 周核实

**在哪、怎么用**：整合日在今天页焦点块里，每门主课一行「{课}：本周 n/m」（`strings.cycle.verifyRow`）加「核实 →」（`cycle.verify`）；总控今日卡也有核实行：未开始显示「开始 →」（`control.card.verify`），开始过但没收课显示「回到核实 →」（`verifyBack`）和「进行中 · 在会话里收课才算做完」（`verifyInProgress`），已收课显示「已收课」（`verifyDone`）加「回到会话 →」（`verifyBackSession`）。

**会发生什么**：点「核实 →」切到这门课的会话，发一条核实提示词（`strings.cycle.verifyPrompt`，带课程文件位置，消息折叠成「周核实」）。学根按周核实流程出 2–3 道无提示题，核对完再在会话里收课；收课时写一条「周核实 Wn」记录（正文第一行 `完成：周核实W<n>`，n 是周期第几周）并给本周这条「周核实」任务打勾，今日卡才算做完。今天点过核实、记录还没写，界面读作「进行中」，用来区分「回到核实」和「开始」。

**规则与限制**：
- 只对主课做周核实（`skills/course/SKILL.md:69`）。
- 出的是无提示题，覆盖本周最核心的关系，不用讲解代替出题（`skills/course/references/weekly-check.md:1-6`）。
- 「已收课」以记录为准：课程页 Learning Record 里有 `完成：周核实W<n>`（老课程页的周核实任务还勾着也算）；今天点了核实不等于做完（`apps/desktop/src/renderer/core/board/planbook-items.ts:195-200`）。
- 「进行中」看今天的会话有没有这门课的核实（`sessions.studied` 的 `action` 是 `verify`），不看设置；周核实不再往 `desktop.json` 写标记（`apps/desktop/src/renderer/core/board/control-card.ts:175-177`）。
- 周核实可以在「技能与设置 → 流程与设定」里关掉；关着时今天页 / 今日卡 / 计划本 / 日历不再提醒，整合日只写「整合日」；用户仍可在对话里自己要求做。

**背后是谁**：界面 [bear/cycle-today.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/cycle-today.tsx)、[bear/control-card.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/control-card.tsx)、[bear/today-panel.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/today-panel.tsx)；消息与状态 [core/board/use-shell-panels.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/board/use-shell-panels.ts)、[core/board/control-card.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/board/control-card.ts)；技能 [skills/course/references/weekly-check.md](https://github.com/GongJiYang/xuegen/blob/desktop/skills/course/references/weekly-check.md)。
**相关**：[收课](#收课) · [开课](#开课) · [架构图](https://gongjiyang.github.io/xuegen/graph/)

## 排课

**在哪、怎么用**：计划本页的总进度里，资料行点「排课」（`strings.plan.planMaterial`）打开「排课 · {科目}」表单（`strings.progress.placementTitle`）。表单上方显示周期和角色标签（`placementTag`）、排法一行（`placementLine`）和说明（`placementHint`）；填课程名、资料、读法后点「交给学根排课」（`placementSubmit`）——不是「建课」。

**会发生什么**：按钮把这门资料按当前周期的主课 / 导读位次预填（星期、周期结束日、主课或辅助角色），发一条 `/skill:course 新建课程…` 提示词给总控。总控用 `course_plan` 走暂存：建课程页、用 `schedule` 调 `course-schedule plan` 把课次排到周期结束、校验后提交，登记索引与科目页资料行，再刷新看板。新建的课之后就能从今天页或计划本页的总进度「学这节 →」开始上（还没排期时写「打开画布 →」，走旧路的仍写「开课 →」）。

**规则与限制**：
- 排课是给「已登记没排期」的资料用的；周期课的日期一律服从周期模板，不按表单的开始/截止/休息日（`skills/course/references/plan.md:91-102`）。
- 主课按周期主项日排，加 `elastic`；辅助课（`placement.role === "aux"`）的提示词写「只铺课、加 elastic，不设完结」（`apps/desktop/src/renderer/core/board/course-prompts.ts:105-131`，`elastic` 在 `:118-119`）；辅助科目不建课，导读在书房里按星期读（`skills/course/references/plan.md:98`）。
- 日期仍只由 `course-schedule.mjs` 算；`course-schedule plan` 只替换课程页计划表标记之间的表格（`skills/course/course-schedule.mjs:1-18`）。
- 排不下时脚本报错并给「建议截止日期」：按资料排课、不为日期删减或略读，周期结束日按排期表最后一节算（`cycle.mjs sync`），模型不擅自压缩（`skills/course/references/plan.md:98`）。
- 界面按钮只发提示词，不直接写课程页（`apps/desktop/src/renderer/skins/bear/progress-panel.tsx:150-158`）。

**背后是谁**：界面 [bear/progress-panel.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/progress-panel.tsx)、[bear/plan-progress.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/plan-progress.tsx)、[bear/progress-groups.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/progress-groups.tsx)；周期位次 [core/board/plan-view.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/board/plan-view.ts)（`cyclePlacement`）；提示词 [core/board/course-prompts.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/board/course-prompts.ts)；工具 [agent/tools/course-plan-tool.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/agent/tools/course-plan-tool.ts)；脚本 [skills/course/course-schedule.mjs](https://github.com/GongJiYang/xuegen/blob/desktop/skills/course/course-schedule.mjs)。
**相关**：[改计划 / 顺延](#改计划-顺延) · [开课](#开课) · [架构图](https://gongjiyang.github.io/xuegen/graph/)
