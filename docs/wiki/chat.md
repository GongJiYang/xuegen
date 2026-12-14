---
order: 10
---

# 对话区

> 本页对应功能清单「对话区（所有会话共用）」一组；核对于 2026-12-08，代码提交 2cf0fbc。

这一组是所有会话共用的对话界面：回答怎么显示、怎么输入、答题栏和学习栏、回答进行中看到什么，以及上方的通知、标题栏里的上下文用量、输入框底部的模型。大多数按钮只是把话、命令或设置发给学根，真正写库的还是技能和脚本。

## 对话正文（流式 Markdown、表格、代码块、公式、wiki 链接）

**在哪、怎么用**：任意会话的对话栏。发一条消息，回答就逐段出现在下面；正文里该有的表格、代码块、公式、`[[…]]` 引用、Mermaid 图和字符图都按原样渲染。
**会发生什么**：内容先过一遍分类（`parseContent`），围栏代码、Mermaid、字符图（diagram 块）、块公式、Obsidian callout、GFM 表格各走各的渲染，剩下的是普通 Markdown；`[[目标|标题]]` 改成带 `xg-wikilink` 样式的引用小片。Mermaid 图外面是一张卡：标题「图」、类型（流程图 / 时序图 / 思维导图 / 关系图）、「放大」和「存进概念页」；放大在弹框里看大图，存进概念页把图的源码交给学根写进对应概念页的「## 图」一节（领域会话只读，不显示这个按钮）。回答的文字按稳定速度显示，新段落淡入；表格、块公式、流程图没收完时先显示占位条，收完一次换成成品；系统开了「减少动态效果」时都关掉。一次回答里的工具调用在回答开头折成一行步骤行（开课「开课 · 8 步走完 · 4 个操作」、收课同理，没有流程时只报「N 个操作」，`core/flow/` 的 `foldLabel`）；点开按步骤分组列出人话行（如「2 · 顺延排期并取开课信息」「6 · 定这节要读的页」「讲课中」），每行再点开看原始工具名、参数、结果和状态。只读显示，不写库、不再调模型。新回答开始时把开头对齐到视口顶部，之后不再追着底部跑；用户往上滚后不会被拉回（`apps/desktop/src/renderer/core/chat/use-follow-bottom.ts:64-96,99-184`）。
**样式**：你发的消息显示在右侧浅色气泡里，回答在左侧整宽（`apps/desktop/src/renderer/skins/bear/skin.css`）。
**规则与限制**：工具步折叠按「连续的 assistant 消息」算一轮，折叠行只出现在轮首（`apps/desktop/src/renderer/core/chat/turns.ts:24-42`、`apps/desktop/src/renderer/skins/bear/slots.tsx:172-181`）；流式还没收完的围栏或表格不会因为半截内容报错（`apps/desktop/src/renderer/core/content/parse-content.ts:1-13`），其中文末未闭合的 Mermaid、`$$` 公式和表格会先占位；`[[…]]` 只改纯文本里的引用，代码、公式和已有链接里的方括号保持原样（`apps/desktop/src/renderer/core/content/wikilink.ts:1-16`）；字符图用等宽的 BearDiagramMono 单独渲染（`apps/desktop/src/renderer/skins/bear/content.tsx:69-77,164-165`），工具详情里 running / success / error 的文字取自 `strings.tool`（`apps/desktop/src/renderer/skins/bear/slots.tsx:305-334`）。打开旧会话时也按同样的步骤行与分组显示（工具步骤从会话记录里还原）。

**背后是谁**：消息接线 [core/chat/message-renderer.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/chat/message-renderer.tsx)；内容分类 [core/content/parse-content.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/content/parse-content.ts)、[markdown-to-hast.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/content/markdown-to-hast.ts)、[wikilink.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/content/wikilink.ts)；字符图 [bear/content.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/content.tsx)；折叠 [core/chat/turns.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/chat/turns.ts)；跟读 [core/chat/use-follow-bottom.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/chat/use-follow-bottom.ts)；界面 [bear/slots.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/slots.tsx)；数据是 Pi 事件映射出的协议消息。
**相关**：[检查理解题](#检查理解题) · [输入区](#输入区) · [功能清单的「对话区」一组](/FEATURES#对话区-所有会话共用) · [架构图](https://gongjiyang.github.io/xuegen/graph/)

## 问你一下

**在哪、怎么用**：学根拿不准、需要你拍板时（几种做法里选一种、要不要删、要不要写进库），会在对话里给一张选项卡：一个问题、一句为什么、2–4 个选项，最多标一个推荐；你点选，或自己写回答。问完这一轮就停，等你回答再继续。
**会发生什么**：模型调用 `ask_user` 工具，问题和选项随工具调用带进协议（`ToolCallView.ask`，由 `apps/desktop/src/shared/ask.ts` 校验和截断），本轮到此结束，等用户回答再继续。回答下面出现一张卡：顶部「问你一下」，问题、一句为什么、每个选项一行说明，推荐项带「（推荐）」；点一个选项就把「我选：…」发出去，也可以在自己的输入框里写答案回车。回答之后卡折成一行「问你一下 · 问题 → 你选的」，留在原处，翻记录看得到。侧栏里在等的会话（科目行、会话行、「总控」行）右边一个蓝点，答完消失；窗口在后台时同时弹系统通知，点通知回到窗口。
**规则与限制**：一轮最多问一次；能从库里查到的不问；只是顺口确认、没有选项的小事照常在正文里说。问题必须非空，选项 2–4 个且各有 label；多于一个标推荐时全部当不推荐；问题截 120 字、为什么 120 字、选项 label 40 字、说明 80 字，超出加「…」。参数不合法时退回普通工具行，不画坏卡。

**背后是谁**：[shared/ask.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/shared/ask.ts)（校验与截断）、[agent/tools/ask-user-tool.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/agent/tools/ask-user-tool.ts)（工具）、[agent/event-mapper.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/agent/event-mapper.ts) / [agent/history.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/agent/history.ts)（带上问题）；卡片 [core/chat/ask.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/chat/ask.ts)（`askCardOf` / `waitingAsk`）、[bear/ask-card.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/ask-card.tsx)；侧栏蓝点 [core/chat/pending-asks.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/chat/pending-asks.ts)；后台通知 [core/chat/use-ask-notify.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/chat/use-ask-notify.ts)；数据是协议里的 `ToolCallView.ask`。
**相关**：[对话正文](#对话正文-流式-markdown、表格、代码块、公式、wiki-链接) · [功能清单的「对话区」一组](/FEATURES#对话区-所有会话共用)

## 检查理解题

**在哪、怎么用**：回答里的 `> [!question]` 块渲染成一张题卡。卡底是一个状态小片（没答 / 批改中… / 对 / 部分对 / 没对 / 跳过）加一个按钮：没答时「去回答」，答过显示「看批改」（`apps/desktop/src/renderer/skins/bear/slots.tsx:348-364`、`apps/desktop/src/renderer/core/exercise/strings.ts:5-6,39`）。点「去回答」打开右侧学习栏里的答题栏，光标在答题栏里，学习栏同时切到「检查理解」页签（`apps/desktop/src/renderer/core/exercise/use-answer-panel.ts:76-88`、`apps/desktop/src/renderer/skins/bear/study-panel.tsx:42-49`）。
**会发生什么**：答题栏一次答一题。写了答案点「交这题」（或 ⌘↵）后，界面把这一题和之前的往来交给一次独立的真模型调用批改，结果（对 / 部分对 / 没对 + 说明）回到答题栏；批改、给提示、追问都是各自独立的一次模型调用，不碰主会话、不写库（`apps/desktop/src/agent/exercise.ts:47-80`、`apps/desktop/src/renderer/core/exercise/request.ts:1-30`）。每题的「给点提示」最多 3 次，「跳过」直接标成跳过，都在栏里完成（`apps/desktop/src/renderer/core/exercise/use-answer-panel.ts:134-156`、`apps/desktop/src/renderer/skins/bear/answer-panel.tsx:18,118-138`）。答案写在答题栏里，不进主对话（`apps/desktop/src/renderer/core/exercise/strings.ts:15`）。关栏时把批改过或跳过的题合成一条结果消息交给学根，它据此补讲再接着上课（`apps/desktop/src/renderer/core/exercise/use-answer-panel.ts:91-105`、`apps/desktop/src/renderer/core/exercise/result-message.ts:62-77`）。
**规则与限制**：题号按一条消息里 question callout 的出现顺序从 1 数（`apps/desktop/src/renderer/core/chat/message-renderer.tsx:68-93`）；打开某一轮时按 assistant 消息里带题的次数算出「第 n 轮」，同一条消息可以有多题（`apps/desktop/src/renderer/core/exercise/use-answer-panel.ts:22-43,76-88`）；状态机在 `core/exercise/answer-state.ts`，状态是 open / grading / right / partial / wrong / skipped，提交、提示、追问各有 pending 锁，重复点击不会发第二次（`apps/desktop/src/renderer/core/exercise/use-answer-panel.ts:111-176`）；批改请求超时（120 秒）当失败处理，栏里给「没批改成 · 重试」（`apps/desktop/src/renderer/core/exercise/request.ts:24-30`、`apps/desktop/src/renderer/skins/bear/answer-panel.tsx:231-237`）。题卡标题取 `strings.content.exerciseTitle`（`apps/desktop/src/renderer/core/strings.ts:872`），按钮与状态取 `core/exercise/strings.ts`；只发请求和一条结果消息，界面不直接写文件。

**背后是谁**：题卡路由 [core/chat/message-renderer.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/chat/message-renderer.tsx)；控制器 [core/exercise/use-answer-panel.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/exercise/use-answer-panel.ts)、状态机 [answer-state.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/exercise/answer-state.ts)、请求 [request.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/exercise/request.ts)、结果消息 [result-message.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/exercise/result-message.ts)、文案 [strings.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/exercise/strings.ts)；题卡 [bear/slots.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/slots.tsx)（`Exercise`）、答题栏 [bear/answer-panel.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/answer-panel.tsx)；数据是独立的批改请求 / 回复；技能 [skills/teach](https://github.com/GongJiYang/xuegen/blob/desktop/skills/teach/SKILL.md)。
**相关**：[学习栏](#学习栏-今日要点-检查理解) · [输入区](#输入区) · [功能清单的「对话区」一组](/FEATURES#对话区-所有会话共用) · [架构图](https://gongjiyang.github.io/xuegen/graph/)

## 学习栏（今日要点 / 检查理解）

**在哪、怎么用**：课程会话右侧第三栏「学习栏」，宽度固定 420px，窄窗口时收成浮层（`apps/desktop/src/renderer/skins/bear/skin.css:5711-5723`）。页签依次是「今日要点」「检查理解 n / m」「术语 n」（`apps/desktop/src/renderer/core/exercise/strings.ts:22-23`、`apps/desktop/src/renderer/core/terms/strings.ts:2`），课程会话再加「这节课」（`structureStrings.lessonTab`，`apps/desktop/src/renderer/core/structure/strings.ts:3`；放今天要讲的几节、要讲的要点和要用到的旧知识）；右边 ⇥ 收起（`apps/desktop/src/renderer/skins/bear/study-panel.tsx:174-212`）；收起后对话右上角剩一颗「学习栏」按钮，点开再展开（`apps/desktop/src/renderer/skins/bear/study-panel.tsx:54-67,79-102`）。
**会发生什么**：「今日要点」取最后一屏 `> [!abstract]` 要点框，底部「跳到原文 ↑」滚回原消息，并写「本节 n 个术语」（`apps/desktop/src/renderer/skins/bear/study-panel.tsx:104-126`）。「检查理解」页签在答题栏没开时列出这一轮题目，每行「去回答 →」；打开后就是一次一题的答题栏（`study-panel.tsx:128-152`）。收起状态记在 `localStorage` 的 `xuegen.pin.hidden`（`apps/desktop/src/renderer/skins/bear/pin-rail.tsx:26-40`）。只读，不写库。
**规则与限制**：要点取最后一条含 `> [!abstract]` 的 assistant 消息，题目取最后一条含 question callout 的消息，推导在 `core/chat/pin-board.ts:79-92`；要点每行是 `- **术语**：定义` 或普通列表，题目若含表格就保留换行，否则拼成一行（`pin-board.ts:29-52,63-76`）。没有两节标题，也没有各自折叠，靠页签切换；旧的左侧 `PinRail` 已经没有生产代码在用，只有它自己的测试还引用（`apps/desktop/src/renderer/skins/bear/pin-rail.tsx:178`）。

**背后是谁**：推导 [core/chat/pin-board.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/chat/pin-board.ts)；界面 [bear/study-panel.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/study-panel.tsx)、[bear/pin-rail.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/pin-rail.tsx)（`PinDefs`）；接线 [bear/slots.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/slots.tsx)；数据是消息内的 callout 块；技能 [skills/teach](https://github.com/GongJiYang/xuegen/blob/desktop/skills/teach/SKILL.md)。
**相关**：[检查理解题](#检查理解题) · [书的会话右栏](#书的会话右栏-分段-要点) · [功能清单的「对话区」一组](/FEATURES#对话区-所有会话共用) · [架构图](https://gongjiyang.github.io/xuegen/graph/)

## 术语悬停与速查

**在哪、怎么用**：课程、书、问答会话的回答正文里，库里已有概念页的词带一条淡点状下划线（`apps/desktop/src/renderer/skins/bear/skin.css` 的 `.xg-term`）。鼠标停 300ms 弹出一张小框；点一下钉住，再点别处或按 Esc 收起；Tab 到词上按 Enter 同点击（`apps/desktop/src/renderer/skins/bear/term-popover.tsx`）。学习栏第三个页签「术语 n」把这一节的新词和用到的旧术语列在一起（`apps/desktop/src/renderer/skins/bear/study-panel.tsx`）。
**会发生什么**：小框里有中文词、英文名、一行定义（定义是公式时照常渲染；没有定义显示「这个词还没有一行定义，打开概念页看。」）、科目与课次日期，以及两个按钮「打开概念页 →」「问这门课 →」：前者在右侧阅读层打开概念页，后者把「X 是什么？」发给当前课程会话（`apps/desktop/src/renderer/core/terms/use-term-wiring.tsx`）。学习栏「术语」页签分两组——「这节课的新词」只读，「这节用到的旧术语」点一行会把对话滚到正文里那个词并弹出小框；底部一行「点一个词看完整讲解」。
**规则与限制**：只标库里已有概念页（或词条）的词；每条回答里同一个词只标第一次；代码、公式、链接、表格单元格、题卡和用户消息都不标（`apps/desktop/src/renderer/core/terms/mark-terms.ts`）。课程、书、问答会话只认本科目的词表，总控认所有有概念页的科目（`session-subjects.ts`）；取不到词条就不弹。
**背后是谁**：词表与标注 [core/terms/](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/terms/)（`term-index.ts`、`mark-terms.ts`、`terms-view.ts`、`use-session-terms.ts`、`session-subjects.ts`、`use-term-wiring.tsx`）；小框 [bear/term-popover.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/term-popover.tsx)；正文下划线 [bear/content.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/content.tsx)；页签 [bear/study-panel.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/study-panel.tsx)；文案 [core/terms/strings.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/terms/strings.ts)。
**相关**：[学习栏](#学习栏-今日要点-检查理解) · [对话正文](#对话正文-流式-markdown、表格、代码块、公式、wiki-链接) · [功能清单的「对话区」一组](/FEATURES#对话区-所有会话共用) · [架构图](https://gongjiyang.github.io/xuegen/graph/)

## 书的会话右栏（分段 / 要点）

**在哪、怎么用**：书的会话里，右栏不画学习栏，而是这本书的面板：两个页签「分段」（有章节时叫「目录」）和「要点 n」（`apps/desktop/src/renderer/core/shelf-book/panel-strings.ts`、`apps/desktop/src/renderer/skins/bear/book-panel.tsx:110-127`）。
**会发生什么**：分段页签按书页的 `## 分段` / `## 目录` 列每一段或每一节，标出读过、今天在读；点一段就把「讲讲第 n 段…」填进输入框。要点页签展开已经写过的 `## 要点 · 第 N 段`（`book-panel.tsx:53-127`）。⇥ 收起，收起后是一颗「分段」按钮，点开再展开。只读，不写库。
**规则与限制**：书的会话有书面板时优先画它，否则才画学习栏（`apps/desktop/src/renderer/skins/bear/book-panel.tsx:201-206`）；接线在 `SideStudy`，只在书的会话里出现（`apps/desktop/src/renderer/skins/bear/slots.tsx:148,209-215`）；点一段只把问题填进输入框，不自动发送。

**背后是谁**：视图 [core/shelf-book/](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/shelf-book/)；界面 [bear/book-panel.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/book-panel.tsx)；接线 [bear/slots.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/slots.tsx)；数据是书页的 `## 分段` / `## 目录` / `## 要点`；技能 [skills/reading](https://github.com/GongJiYang/xuegen/blob/desktop/skills/reading/SKILL.md)。
**相关**：[学习栏](#学习栏-今日要点-检查理解) · [输入区](#输入区) · [功能清单的「对话区」一组](/FEATURES#对话区-所有会话共用) · [架构图](https://gongjiyang.github.io/xuegen/graph/)

## 学根代发指令折叠

**在哪、怎么用**：对话里由界面替用户发出的整段提示词（开课、收课、制卡、陪读、今日简报、检查理解结果等），显示成一行标签，点开才看全文。
**会发生什么**：界面发出的消息末尾带 `⟦xuegen:<action>⟧`（可再带课程 slug 和标题），显示时把这个标记拆掉，整条折成 `strings.actions` 里的名字；带课程标题时写成「开今天的课 · 离散数学」这样的形式。答题栏关栏时那条结果消息折成「检查理解 · 第 n 轮 · 对 2 · 没对 1」（`apps/desktop/src/renderer/core/exercise/result-message.ts:62-77`、`apps/desktop/src/renderer/core/strings.ts:170`）。旧的 `/skill:…` 消息也折成「旧指令 · 名字」。只影响显示。
**规则与限制**：认得的动作写在 `ACTION_KINDS`，已包括 `answers`（检查理解）、`ahead`（接着学下一节）、`plan-accept`（接受课程草稿）、`draw`（画图）、`article`（写成文章）、`save-diagram`（图存进概念页）等，名字照 `core/strings.ts:168`，标记必须在消息末尾（`apps/desktop/src/renderer/core/chat/action-marker.ts:9-33,52-61`）；折叠名取 `strings.actions[action]`，有课程标题就追加（`action-marker.ts:83-86`）；「先重读课程页 / 技能」这类插在消息开头的提示会先剥掉，再认标记，开课提示词和用户第一句话拼在一起时也会拆回折行和原话（`apps/desktop/src/renderer/core/chat/message-renderer.tsx:99-125`）；只改显示，不写库。

**背后是谁**：标记与折叠 [core/chat/action-marker.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/chat/action-marker.ts)；渲染 [core/chat/message-renderer.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/chat/message-renderer.tsx)、[bear/slots.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/slots.tsx)（`UserMessage`）；数据是提示词消息。
**相关**：[输入区](#输入区) · [上课按钮](#上课按钮-下课-▾) · [功能清单的「对话区」一组](/FEATURES#对话区-所有会话共用) · [架构图](https://gongjiyang.github.io/xuegen/graph/)

## 活动行

**在哪、怎么用**：回答生成中，正文下面一张浅底步骤卡。第一行是小机器人头像 + 粗体状态（如「开课 · 第 6/8 步 · 读原书 pp.145–154」），右边跟用时；有流程时下面还有一排进度格（走完的蓝、当前的在闪、没到的灰），普通提问只有第一行。
**会发生什么**：学根在跑工具时，只看文件的显示「正在查资料：X」（`strings.chat.activitySearching`），其余显示「正在动手：X」（`activityWorking`）；空着时「正在思考」（`thinking`）；开始吐字时「正在写」（`activityWriting`）。开课 / 收课进行中优先报步数，进度格跟着填；读到「今日要点」后回到「查资料 / 动手」这类原话、不再画进度格（`core/flow/` 的 `progressLine` / `flowProgress`）。超过 1 秒后在右边补用时，有工具步时再补「 · 第 m 步」（`activityMeta`），超过 3 分钟变琥珀色。回答结束这张卡就消失。
**规则与限制**：只读工具集合与只读 bash 命令集合决定「查资料」还是「动手」（`apps/desktop/src/renderer/core/chat/activity.ts`）；工具说明最长 40 字；步数 = 用户上一条消息之后的工具调用总数；进度格用 `flowProgress` 算出的「第几步 / 共几步」，步骤名与步骤数沿用开课 / 收课的固定步骤，进度只在步数变化时重画；秒数用 1 秒一次的计时器算，`<1` 秒不显示 meta，`>=180` 秒标长（`apps/desktop/src/renderer/core/chat/use-turn-activity.ts`）；系统开了「减少动态效果」时进度格不闪。

**背后是谁**：推导 [core/chat/activity.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/chat/activity.ts)、[core/flow/flow-progress.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/flow/flow-progress.ts)；计时 [core/chat/use-turn-activity.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/chat/use-turn-activity.ts)；界面 [bear/activity-line.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/activity-line.tsx)（`ActivityLine`）、[bear/control-bot.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/control-bot.tsx)；数据是 Pi 事件。
**相关**：[对话正文](#对话正文-流式-markdown、表格、代码块、公式、wiki-链接) · [回答状态行](#回答状态行-重试-重新回答) · [功能清单的「对话区」一组](/FEATURES#对话区-所有会话共用) · [架构图](https://gongjiyang.github.io/xuegen/graph/)

## 输入区

**在哪、怎么用**：底部白卡分两排：上面一整行文字框，下面一排是「＋」、上课按钮、模型名和圆形发送键（`apps/desktop/src/renderer/skins/bear/composer.tsx:267-345`）。「＋」等于打开 `/` 菜单（框里没字时先填一个 `/`，`composer.tsx:143-147,282-294`）；模型名可点，见[模型与思考强度选择](#模型与思考强度选择)。占位随会话变：书的会话「问《书》…」、问答会话「问科目里的词或概念…」、其余「问学根，或输入 / 查看功能」（`apps/desktop/src/renderer/App.tsx:337`、`core/shelf-book/strings.ts:7`、`core/domain/ask-strings.ts:8`、`core/strings.ts:134`）。不再有「Enter 发送，Shift+Enter 换行」这一行提示。
**会发生什么**：Enter 发送、Shift+Enter 换行；回答中且输入框没字时，发送键变成 ■ 停止（`strings.input.stop`），按 Esc 是**撤回这次提问**：回答停下，问题和半句回答从对话和上下文里都撤掉，原话放回输入框（已有草稿时放在草稿前面）；■ 是停止但保留已回答的部分。回答中还能继续打并发出，话会排在这条回答之后，卡下提示「学根正在回答，可以继续输入，发出后排在这条回答之后。」（`queueHint`）。点停止会把还没开答的排队话放回输入框。停在「没有这个命令」时这一条不会发出。往上滚离底部后，输入框上沿浮出「↓ 回到最新」（`strings.chat.backToLatest`）。
**规则与限制**：输入框最多长到 8 行，再长就内部滚动（`apps/desktop/src/renderer/skins/bear/composer.tsx:37,106-116`）；发送有 600ms 防连点（`composer.tsx:35,131-137`）；■ 只在「正在回答且没字」时出现，Esc 在回答中撤回（`composer.tsx:221-225` 的 Esc 分支），撤回由 agent 退回会话树（`apps/desktop/src/agent/turn.ts:100` 的 `retract`）；排队提示只在回答中显示（`composer.tsx:347`），停止时撤回排队话（`apps/desktop/src/renderer/core/chat/useChat.ts:96-109,171`），放回时插在已有草稿前面并聚焦（`composer.tsx:164-186`）；「回到最新」由 Thread 发布滚动状态，Composer 负责画在卡上沿（`apps/desktop/src/renderer/skins/bear/back-to-latest.ts`、`slots.tsx:248-250`）。

**背后是谁**：界面 [bear/composer.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/composer.tsx)、[bear/composer-model.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/composer-model.tsx)；滚动状态 [bear/back-to-latest.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/back-to-latest.ts)；收发 [core/chat/useChat.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/chat/useChat.ts)、[core/chat/use-follow-bottom.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/chat/use-follow-bottom.ts)；数据是提示词 / 停止消息。
**相关**：[「/」菜单](#「-」菜单) · [回答中切走](#回答中切走) · [功能清单的「对话区」一组](/FEATURES#对话区-所有会话共用) · [架构图](https://gongjiyang.github.io/xuegen/graph/)

## 课程草稿卡

**在哪、怎么用**：总控对话末尾会出现一张课程草稿卡，四行表：科目、放在哪、课次、排期；放在哪可以三选一（按路线 / 现在就学 / 只放进书房），主按钮跟着变成「接受，记进路线」「接受，建课」或「接受，放进书房」（`apps/desktop/src/renderer/skins/bear/plan-draft-card.tsx:15-80`、`core/plan-draft/strings.ts`）。
**会发生什么**：表下面是三个动作：主按钮接受并交给学根写库；「改一下再说」只把光标放到输入框；「不要了」丢掉这张草稿。草稿有问题时按钮不可点，并列出问题（`plan-draft-card.tsx:72-80`）。卡里带「还没写进库」，确认后才改库。
**规则与限制**：卡画在总控对话里的动态草稿列表（`apps/desktop/src/renderer/skins/bear/slots.tsx:204-205`）；文案表在 `core/plan-draft/strings.ts`；接受后发一条带 `plan-accept` 标记的消息；只读展示，接受前不改库。

**背后是谁**：视图 [core/plan-draft/](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/plan-draft/)；界面 [bear/plan-draft-card.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/plan-draft-card.tsx)、[bear/slots.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/slots.tsx)；数据是课程草稿；技能 [skills/plan-intake](https://github.com/GongJiYang/xuegen/blob/desktop/skills/plan-intake/SKILL.md)。
**相关**：[学根代发指令折叠](#学根代发指令折叠) · [会话与标签页](/sessions) · [功能清单的「对话区」一组](/FEATURES#对话区-所有会话共用) · [架构图](https://gongjiyang.github.io/xuegen/graph/)

## 回答状态行（重试 / 重新回答）

**在哪、怎么用**：回答末尾。手动停掉时是一行 ■，「已停止」后面跟「重新回答」（`strings.chat.answerAgain`）、「撤回这句」（`strings.chat.retract`，只在最后一条回答上）和「或直接接着问」（`askOn`）；出错时是「!」加一句中文摘要，后跟「重试」（`retry`）和「详情」（`errorDetail`）。
**会发生什么**：点「重新回答」或「重试」都会把上一条用户提问再发一遍。点「详情」展开上游原始错误。如果是网络断开、Pi 自己在自动重试，就只留一行软提示（`strings.chat.retrying` / `retried`），没有按钮；已经恢复的那次不留错误块。
**规则与限制**：状态行只在消息带错误且判定为真错误时画（重试中的软行除外）（`apps/desktop/src/renderer/skins/bear/slots.tsx:78-81,252-253`）；错误按 402 余额 / 401-403 认证 / 429 限流 / 网络 / 用户停止 / 其它分类成中文摘要，原文放详情（`apps/desktop/src/renderer/core/chat/model-error.ts:19-80`）；自动重试的几种状态是 `superseded` 藏起来、`recovered` 一行软字、其余重试中一行软字，否则就是错误块（`apps/desktop/src/renderer/core/chat/retry-state.ts:20-28`）；重发的是上一条用户消息，原文照发（`apps/desktop/src/renderer/core/chat/useChat.ts:242-250`）。

**背后是谁**：状态行 [bear/answer-status.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/answer-status.tsx)、[bear/slots.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/slots.tsx)（`RetryLine`）；错误翻译 [core/chat/model-error.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/chat/model-error.ts)；重试显示 [core/chat/retry-state.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/chat/retry-state.ts)；数据是重发消息。
**相关**：[活动行](#活动行) · [通知条](#通知条) · [功能清单的「对话区」一组](/FEATURES#对话区-所有会话共用) · [架构图](https://gongjiyang.github.io/xuegen/graph/)

## 「/」菜单

**在哪、怎么用**：输入框里打一个 `/`（或点「＋」）就弹出分组菜单，分三组：「上课」「画图」「技能」（`COMMAND_GROUPS`）；键盘「↑↓ 选择 · Enter 执行 · Esc 关闭」（`strings.input.slashKeys`），也可以直接点。
**会发生什么**：菜单随打出的字过滤并排序，Enter 执行选中的那条。上课组是四条内置命令：`/收课`、`/制卡`、`/总结`、`/总结成文`；画图组是五种类型：`/画图 流程图`、`/画图 对比图`、`/画图 时序图`、`/画图 思维导图`、`/画图 概念关系图`（`apps/desktop/src/renderer/core/commands/commands.ts`、`draw-strings.ts`），选中后直接执行。`/画图 <类型>` 发出「按 diagram 技能画一张<类型>，内容用刚才讲的」，`/总结成文` 发出「按 article 技能把这次会话学的写成一篇文章存进库」（`run-command.ts`），写完在回答里出一张「文章写好了」卡；只在自由会话里，卡下再问要不要把这个会话移到回收站，移走后回到总控（`core/content/article-saved.ts` 的 `canTrashAfterArticle`、`App.tsx:313`）。选 `/skill:<名>` 时只把命令填进输入框，由用户接着写要求。课程会话里空查询先列内置命令（上课组 → 画图组）；不在课程会话时也出 `/总结成文` 和画图组，但收课、制卡、总结只在课程里出；问答会话是只读的，`/总结成文` 和 `/画图` 整组不出，总控和自由会话照常出（`commands.ts`、`apps/desktop/src/renderer/App.tsx:133`）。打了一个菜单不认识的 `/xxx`，这条不会发给模型，卡下显示「没有这个命令」（`strings.commands.unknown`）。
**规则与限制**：组顺序固定，内置命令表固定（`apps/desktop/src/renderer/core/commands/commands.ts`）；不在课程会话里时只隐藏收课 / 制卡 / 总结，`/总结成文` 和画图组照常出；问答会话（只读）再把 `/总结成文` 和画图组滤掉，判定是 `readOnly` 时按 `writesToVault` 过滤（`apps/desktop/src/renderer/core/commands/commands.ts:74-76`）；空查询列内置命令，没有内置命令时列技能；认不认识的判定是 `/skill:` 永远放行，其它 `/xxx` 必须在内置表里（画图命令按 `/画图 ` 前缀认）；`/skill:` 只填输入框不发（`apps/desktop/src/renderer/skins/bear/composer.tsx:148-152`），未知命令在发送前拦下（`composer.tsx:129-133`）。

**背后是谁**：命令表与过滤 [core/commands/commands.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/commands/commands.ts)；菜单状态 [core/commands/use-slash.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/commands/use-slash.ts)；执行 [core/commands/run-command.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/commands/run-command.ts)；界面 [bear/slash-menu.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/slash-menu.tsx)、[bear/composer.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/composer.tsx)；数据是命令触发的提示词 / 工具；各技能。
**相关**：[输入区](#输入区) · [模型与思考强度选择](#模型与思考强度选择) · [功能清单的「对话区」一组](/FEATURES#对话区-所有会话共用) · [架构图](https://gongjiyang.github.io/xuegen/graph/)

## 通知条

**在哪、怎么用**：对话栏顶部，一条一行，右侧「关闭」（`strings.chat.dismiss`）。来自旧会话、存档、会话状态、报错、未登录、皮肤加载等。
**会发生什么**：打开一个更早日期的课程会话时，提示「这是 {date} 的「{title}」会话。」（`strings.notice.staleSession`）并给「开今天的课 →」（`staleSessionAction`）。课程会话上下文到 60% 时提示先存档，给「先存档 →」；存档答完改成「存档好了：开一个新会话，从存档点接着上。」并给「开新会话接着上 →」。学根启动 / 重启 / 崩溃 / 停止时各有一句状态（`strings.notice.agent*`）。报错、未登录、皮肤回退也走同一条通知条。
**规则与限制**：旧会话通知只在「当前是某门课记住的那个会话文件，且文件名日期早于今天」时出（`apps/desktop/src/renderer/core/board/session-freshness.ts:37-48`）；存档通知的 `offer` / `saved` 由检查点阶段决定，发过存档提示后不再出「先存档」，等这次回答结束才出「开新会话接着上」（`session-freshness.ts:86,95-106`、`use-session-freshness.ts:59-78,107-152`）；会话状态文字在 `core/chat/view-models.ts:39-53`；关闭时按通知来源分派到聊天通知或 freshness 通知（`view-models.ts:65-72`、`apps/desktop/src/renderer/App.tsx:393-396`）。

**背后是谁**：界面 [bear/slots.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/slots.tsx)（`Notice`）、[bear/shell.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/shell.tsx)；旧会话 / 存档 [core/board/session-freshness.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/board/session-freshness.ts)、[core/board/use-session-freshness.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/board/use-session-freshness.ts)；报错 / 状态 [core/chat/view-models.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/chat/view-models.ts)；数据是会话文件日期、上下文用量、agent 状态。
**相关**：[上下文用量与存档点](#上下文用量与自动压缩-60-存档点) · [回答状态行](#回答状态行-重试-重新回答) · [功能清单的「对话区」一组](/FEATURES#对话区-所有会话共用) · [架构图](https://gongjiyang.github.io/xuegen/graph/)

## 上下文用量与自动压缩 / 60% 存档点

**在哪、怎么用**：标题栏的「上下文 N%」钮（`strings.chat.context`）。点开是详情「已用 X / Y token」（`contextDetail`）、一条进度条和「立即压缩」（`compactNow`）。
**会发生什么**：用量每轮回答结束、切换会话、压缩结束后刷新。到 80% 时标签加上「 · 即将压缩」（`strings.chat.contextSoon`）；压缩中标签变成「正在压缩较早的对话…」（`compacting`），刚压完还没新用量时显示「上下文 —」。课程会话到 60% 时通知条出「先存档 →」，点了发一段存档提示词，等回答结束再改成「开新会话接着上 →」。
**规则与限制**：80% 的「即将压缩」是界面自己的提示阈值（`CONTEXT_SOON_PERCENT = 80`，`apps/desktop/src/renderer/core/chat/context-usage.ts:14`），标签与详情在同文件 `:16-29`；自动压缩由 Pi 在接近上限时触发，reason 只会是 `threshold` 或 `overflow`，xuegen 不设这个阈值，只在压缩期间改标题（`apps/desktop/src/shared/protocol.ts:88`、`apps/desktop/src/renderer/core/chat/useChat.ts:266`）；点「立即压缩」发 `compact`，agent 调 `session.compact()`，改的是 Pi 的会话文件，不是 wiki 库（`apps/desktop/src/agent/turn.ts:88-95`、`useChat.ts:197`）；60% 存档只对课程会话（有课程会话文件）出（`CHECKPOINT_PERCENT = 60`，`apps/desktop/src/renderer/core/board/session-freshness.ts:86,95-106`）；点「先存档 →」只发提示词，学根用 `course_close` 做一次 `stage → commit`，label 写「存档点」，把当前题目、答到哪、下一步写进课程页 `Next Session`（`skills/course/SKILL.md:47`、`apps/desktop/src/agent/tools/course-close-tool.ts:52-62`）。

**背后是谁**：按钮 [bear/shell.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/shell.tsx)（`ContextButton`）；用量 [core/chat/context-usage.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/chat/context-usage.ts)；存档阶段 [core/board/session-freshness.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/board/session-freshness.ts)、[core/board/use-session-freshness.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/board/use-session-freshness.ts)；读取 [agent/index.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/agent/index.ts)；数据是上下文用量、压缩事件。
**相关**：[通知条](#通知条) · [模型与思考强度选择](#模型与思考强度选择) · [功能清单的「对话区」一组](/FEATURES#对话区-所有会话共用) · [架构图](https://gongjiyang.github.io/xuegen/graph/)

## 模型与思考强度选择

**在哪、怎么用**：主界面的模型选择器就是输入框底部第二排的模型名。点名字打开菜单，按来源分组（OpenDesign / DeepSeek 官方 / MiniMax / Claude / OpenAI），模型多时在框里滚动；当前模型那一组排在最前（`apps/desktop/src/renderer/skins/bear/composer-model.tsx:40-88`、`core/settings/model-groups.ts:1-40`）。「⋯」菜单里也仍有一个平坦的「模型」子菜单，「思考强度」也还在「⋯」菜单（`apps/desktop/src/renderer/skins/bear/menu.tsx:73-133`）。
**会发生什么**：点一个模型，当前会话换成它；点一个思考强度，当前会话换档。两者都会记成 Pi 的默认，下次开会话沿用。模型不支持思考时，「思考强度」里没有可选值、整组点不动。
**规则与限制**：模型菜单按 provider 分组（`apps/desktop/src/renderer/core/settings/model-groups.ts:1-40`）；「⋯」里的子菜单结构、单选标记（`apps/desktop/src/renderer/skins/bear/menu.tsx:73-133`）；换模型发 `set-model`，agent 用 `persist: true` 记住（`apps/desktop/src/agent/index.ts:245-256`），换强度同理（`:259-262`）；模型不支持思考时，快照里强度为 null、可选列表为空，菜单项禁用（`apps/desktop/src/agent/snapshot.ts:35-46`、`menu.tsx:124`）；渲染层只接受 low / medium / high 三档（`apps/desktop/src/renderer/core/chat/useChat.ts:231-235`），三个标签来自 `apps/desktop/src/shared/protocol.ts:346-350`。

**背后是谁**：输入框模型名 [bear/composer-model.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/composer-model.tsx)；分组 [core/settings/model-groups.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/settings/model-groups.ts)；「⋯」菜单 [bear/menu.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/menu.tsx)；会话设置 [core/chat/useChat.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/chat/useChat.ts)；agent 侧 [agent/index.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/agent/index.ts)、[agent/snapshot.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/agent/snapshot.ts)；数据是会话语设置消息 `set-model` / `set-thinking-level`；短名 [core/chat/model-short-name.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/chat/model-short-name.ts)。
**相关**：[上下文用量与存档点](#上下文用量与自动压缩-60-存档点) · [输入区](#输入区) · [功能清单的「对话区」一组](/FEATURES#对话区-所有会话共用) · [架构图](https://gongjiyang.github.io/xuegen/graph/)

## 课程开场卡

**在哪、怎么用**：开一门课的会话里，第一条消息位置有一张卡；对话还是空的时候，这张卡代替空提示出现。卡片带一个主按钮：今天第一次开是「开始上课」，从存档接着上时是「接着上次」（`apps/desktop/src/renderer/skins/bear/slots.tsx:222-233`、`core/board/intro-strings.ts:2`）。
**会发生什么**：点开课时，界面先用本地已有的课程数据画卡：课程名，加三行「上次学到这里：…」或「第一次学这门课」/「这次从这里开始：…」或「由学根根据课程文件决定」/「本周 n/m」。开场提示词是**暂存**的，不点按钮不发；用户直接打字时，提示词接在第一句话前面一起发出去（`apps/desktop/src/renderer/core/board/use-course-sessions.ts:171-177,395-409`、`apps/desktop/src/renderer/core/chat/chat-controller.ts:51-60`）。
**规则与限制**：卡片来自课程的周任务、最后一条记录日期、下次起点、本周进度（`apps/desktop/src/renderer/core/board/course-intro.ts:55-67`）；三行文字的兜底顺序（`course-intro.ts:38-52`、`apps/desktop/src/renderer/core/strings.ts:203-215`）；插入位置记成 `beforeIndex`，落在开场提示词之前（`apps/desktop/src/renderer/core/board/use-course-sessions.ts:190,209`、`skins/bear/slots.tsx:122,193`）；纯本地数据（`courses.list`），不调模型、不写库。

**背后是谁**：卡片内容 [core/board/course-intro.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/board/course-intro.ts)；按钮文案 [core/board/intro-strings.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/board/intro-strings.ts)；接线 [core/board/use-course-sessions.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/board/use-course-sessions.ts)；界面 [bear/slots.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/slots.tsx)（`CourseIntroCard`）；数据种类 `courses.list`；技能 [skills/course](https://github.com/GongJiYang/xuegen/blob/desktop/skills/course/SKILL.md)。
**相关**：[上课按钮](#上课按钮-下课-▾) · [对话正文](#对话正文-流式-markdown、表格、代码块、公式、wiki-链接) · [功能清单的「对话区」一组](/FEATURES#对话区-所有会话共用) · [架构图](https://gongjiyang.github.io/xuegen/graph/)

## 上课按钮（下课 ▾）

**在哪、怎么用**：课程会话输入框**第二排、「＋」的右边**是一个「下课」按钮（`endStrings.end`，悬停 `endHint`：「记下这节课，小结和打勾交给学根在后台写」），旁边一个 ▾；原来单独的「总结」「制卡」收进了 ▾（`apps/desktop/src/renderer/core/chat/lesson-actions.ts:91-108`、`apps/desktop/src/renderer/skins/bear/composer.tsx:293-327`）。鼠标停在按钮上会出浏览器原生提示，说明这个按钮会改什么（`title`，`composer.tsx:296`）。下课 ▾ 里五项，按顺序：「只总结（不下课）」（`endStrings.onlySummary`）/「只制卡」（`onlyCards`）/「收课」（`strings.lesson.closePlain`）/「收课，不写概念页」（`closeNoWiki`）/「不记录，直接结束」（`closeNoRecord`）（`apps/desktop/src/renderer/core/chat/lesson-actions.ts:91-108`）。
**会发生什么**：▾ 里「只总结（不下课）」发「把这次讲过的整理成今日要点和题目」的提示词，「只制卡」发起草卡片的提示词，三种收课各发对应的提示词。点「下课」时界面先用脚本写好一条学习记录骨架、让 jj 记一笔「下课」，再把带 `⟦xuegen:close-finish⟧` 的一句发给学根；学根在后台按 course 技能「下课之后」补完勾不勾、小结和卡片草稿，这一步可以切去别的会话等（`apps/desktop/src/renderer/core/chat/use-lesson-actions.ts:32-54`）。对话里留一张「下课了 · D5」卡（`endStrings.title`，`apps/desktop/src/renderer/skins/bear/end-card.tsx`、`core/chat/end-results.ts`）：卡上写「学习记录已记下（时间），还没打勾」（`recorded`）、「下一节 D6 · 日期」（`next`）、「学根在后台看完成条件、写小结和卡片草稿……可以先去别处」（`working`），补完换成「学根补完了，见下面」（`done`），右上还有「撤销下课」；没写成会提示「没下成课：…」（`failed`）。下课（或手动收课）回答之后，按钮换成「撤销下课」（`endStrings.undo`；手动收课的是「撤销这次收课」`strings.lesson.undoClose`）+「制卡」；如果后面还有课次，最前面还会多一个「接着学 D6 →」（`compactStrings.ahead`）（`apps/desktop/src/renderer/core/chat/lesson-actions.ts:75-95`）。一门课收过两次课后，按钮最前面还有「今天到这里」：点它开一个「后面的课往前排？」预览框，确认才改课程页（`apps/desktop/src/renderer/core/chat/use-lesson-actions.ts:62-65`、`core/course-compact/strings.ts`）。撤销把这次收课改过的已有文件恢复。按钮只发提示词，写库由学根按 course / wiki-save 技能跑脚本完成；下课的完整流程见[课程会话的「收课」](/course#收课)。
**规则与限制**：只在课程会话里、且学根已经答过至少一次后出现（`apps/desktop/src/renderer/core/chat/lesson-actions.ts:41-47`）；没收课时只有「下课 ▾」一个按钮、收课后换成接着学 / 撤销 / 制卡的判定（`lesson-actions.ts:49-105`）；文字与说明（`core/strings.ts:187-205`、`core/chat/end-strings.ts:3-15`）；回答生成中按钮禁用（`apps/desktop/src/renderer/skins/bear/composer.tsx:300,322`）；提示是原生 `title`，卡底没有那行说明（`composer.tsx:296`）；界面不直接写文件，收课流程见课程会话页（`skills/course/SKILL.md:18`）。

**背后是谁**：按钮 [bear/composer.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/composer.tsx)；列表 [core/chat/lesson-actions.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/chat/lesson-actions.ts)、[use-lesson-actions.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/chat/use-lesson-actions.ts)；多学文案 [core/course-compact/strings.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/course-compact/strings.ts)；数据是提示词消息；技能 [skills/course](https://github.com/GongJiYang/xuegen/blob/desktop/skills/course/SKILL.md)、[skills/wiki-save](https://github.com/GongJiYang/xuegen/blob/desktop/skills/wiki-save)。
**相关**：[学根代发指令折叠](#学根代发指令折叠) · [课程开场卡](#课程开场卡) · [功能清单的「对话区」一组](/FEATURES#对话区-所有会话共用) · [架构图](https://gongjiyang.github.io/xuegen/graph/)

## 回答中切走

**在哪、怎么用**：学根还在回答时可以直接切走（开课、换侧栏会话、回总控）：不拦、不弹框，原来那个会话在后台接着答完，侧栏对应那行亮一个呼吸点（`apps/desktop/src/renderer/skins/bear/sidebar-folders.tsx:183,220`）。学根能同时答几个会话，最多 4 个（`apps/desktop/src/agent/pool.ts` 的 `MAX_STREAMING`）；已经开满 4 个还发，这条不发出，对话里提示「已有 4 个会话在回答，等一个答完再发。」（`apps/desktop/src/agent/index.ts:182`）。
**会发生什么**：切走不打断正在回答的会话，回答照常写进那个会话的记录，切回来还看得见。哪些会话在答由 agent 用 `busy-sessions` 事件报给界面（`apps/desktop/src/renderer/core/chat/use-busy-sessions.ts`），侧栏据此画点；正在回答的课次行右边写「回答中…」（`navStrings.busy`），下面每条会话行也亮同一个点。系统开了「减少动态效果」时点不闪（`apps/desktop/src/renderer/skins/bear/skin.css:5786-5788`）。
**规则与限制**：上限是同时 4 个会话在回答（`MAX_STREAMING = 4`，`apps/desktop/src/agent/pool.ts:8`；判断在 `canStartAnother`，`:47-51`）；已经在答的那个会话再发不算多开（`pool.ts:47-51`）；超过上限时 agent 只回那条错误，不建新回答（`apps/desktop/src/agent/index.ts:180-183`）；侧栏的点只表示「在回答」，答完就消失。
**背后是谁**：会话池 [agent/pool.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/agent/pool.ts)、[agent/index.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/agent/index.ts)；在答会话 [core/chat/use-busy-sessions.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/chat/use-busy-sessions.ts)；侧栏 [bear/sidebar-folders.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/sidebar-folders.tsx)、[bear/skin.css](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/skin.css)（`.bear-side-pulse`）；数据是 agent 的 `busy-sessions` 事件。
**相关**：[输入区](#输入区) · [通知条](#通知条) · [功能清单的「对话区」一组](/FEATURES#对话区-所有会话共用) · [架构图](https://gongjiyang.github.io/xuegen/graph/)
