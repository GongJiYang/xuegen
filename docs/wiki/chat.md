---
order: 10
---

# 对话区

> 本页对应功能清单「对话区（所有会话共用）」一组；核对于 2026-12-01，代码提交 effe70c。

这一组是所有会话共用的对话界面：回答怎么显示、怎么输入、回答进行中看到什么，以及上方的通知、标题栏里的上下文用量、模型和风格。大多数按钮只是把话、命令或设置发给学根，真正写库的还是技能和脚本。

## 对话正文（流式 Markdown、表格、代码块、公式、wiki 链接）

**在哪、怎么用**：任意会话的对话栏。发一条消息，回答就逐段出现在下面；正文里该有的表格、代码块、公式、`[[…]]` 引用都按原样渲染。
**会发生什么**：内容先过一遍分类（`parseContent`），围栏代码、Mermaid、块公式、Obsidian callout、GFM 表格各走各的渲染，剩下的是普通 Markdown；`[[目标|标题]]` 改成带 `xg-wikilink` 样式的引用小片。一次回答里的工具调用在回答开头折成一行「学根做了 N 步操作」（`strings.chat.toolSteps`），点开才看到每一步的工具名、参数、结果和状态。只读显示，不写库、不再调模型。
**规则与限制**：
- 工具步折叠按「连续的 assistant 消息」算一轮，折叠行只出现在轮首（`apps/desktop/src/renderer/core/chat/turns.ts:24-42`、`apps/desktop/src/renderer/skins/bear/slots.tsx:165-175`）。
- 流式还没收完的围栏或表格按普通 Markdown 处理，不会因为半截内容报错（`apps/desktop/src/renderer/core/content/parse-content.ts:1-13`）。
- `[[…]]` 只改纯文本里的引用；代码、公式和已有链接里的方括号保持原样（`apps/desktop/src/renderer/core/content/wikilink.ts:1-16`）。
- 工具详情里 running / success / error 的文字取自 `strings.tool`（`apps/desktop/src/renderer/skins/bear/slots.tsx:281-311`）。

**背后是谁**：消息接线 [core/chat/message-renderer.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/chat/message-renderer.tsx)；内容分类 [core/content/parse-content.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/content/parse-content.ts)、[markdown-to-hast.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/content/markdown-to-hast.ts)、[wikilink.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/content/wikilink.ts)；折叠 [core/chat/turns.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/chat/turns.ts)；界面 [bear/slots.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/slots.tsx)、[bear/content.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/content.tsx)、[bear/rich.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/rich.tsx)；数据是 Pi 事件映射出的协议消息。
**相关**：[检查理解题](#检查理解题) · [输入区](#输入区) · [功能清单的「对话区」一组](/FEATURES#对话区-所有会话共用) · [架构图](https://gongjiyang.github.io/xuegen/graph/)

## 检查理解题

**在哪、怎么用**：回答里的 `> [!question]` 块渲染成一张题卡，标题默认「检查理解」（`strings.content.exerciseTitle`），卡底三个按钮「我来回答」（`strings.content.exerciseAnswer`）/「给点提示」（`exerciseHint`）/「跳过」（`exerciseSkip`）。
**会发生什么**：点「我来回答」，光标进输入框，输入卡顶部出现「正在回答：第 n 题」（`strings.content.answering`）和「取消」（`strings.input.cancelAnswer`），接着发的消息会被加上「第 n 题：」前缀。点「给点提示」发「给我第 n 题的提示」，点「跳过」发「跳过第 n 题」并清掉正在回答；这两个立刻发消息、会调模型。「我来回答」只是把光标放进输入框，等用户发出答案才调模型。
**规则与限制**：
- 题号按一条消息里 question callout 的出现顺序从 1 数（`apps/desktop/src/renderer/core/chat/message-renderer.tsx:64-98`）。
- 三个动作在 `useExerciseActions` 里，前缀与两段提示词在 `core/strings.ts`（`apps/desktop/src/renderer/core/chat/use-exercise-actions.ts:25-43`、`apps/desktop/src/renderer/core/strings.ts:918-923`）。
- 题卡标题和按钮原文（`apps/desktop/src/renderer/core/strings.ts:910-913`）。
- 只发提示词，界面不直接写文件。

**背后是谁**：路由 [core/chat/message-renderer.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/chat/message-renderer.tsx)；状态 [core/chat/use-exercise-actions.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/chat/use-exercise-actions.ts)；题卡 [bear/slots.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/slots.tsx)（`Exercise`）与 [bear/composer.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/composer.tsx)（正在回答条）；数据是提示词消息；技能 [skills/teach](https://github.com/GongJiYang/xuegen/blob/desktop/skills/teach/SKILL.md)。
**相关**：[输入区](#输入区) · [钉板](#钉板「本课要点-当前题目」) · [功能清单的「对话区」一组](/FEATURES#对话区-所有会话共用) · [架构图](https://gongjiyang.github.io/xuegen/graph/)

## 钉板「本课要点 / 当前题目」

**在哪、怎么用**：课上，`> [!abstract]` 要点框和最近一轮 `> [!question]` 题会钉在对话栏**左边**的空白里；窗口或抽屉把左边挤到不足 300px 时，收成一颗「要点 n · 题目 m」小钮（`strings.chat.pinChip`），点开是浮层。
**会发生什么**：钉板取最后一条带要点框的消息和最后一条带题目的消息。两节各有标题「本课要点」（`strings.chat.pinDefs`）/「当前题目」（`strings.chat.pinQuestions`），点标题可收起，节底「跳到原文 ↑」（`pinJumpDefs`）/「跳到原题 ↑」（`pinJumpQuestions`）滚回原消息。只读，不写库。
**规则与限制**：
- 要点取最后一条含 `> [!abstract]` 的 assistant 消息，题目取最后一条含 question callout 的消息（`apps/desktop/src/renderer/core/chat/pin-board.ts:79-92`）。
- 要点每行是 `- **术语**：定义` 或普通列表；题目若含表格就保留换行，否则拼成一行（`apps/desktop/src/renderer/core/chat/pin-board.ts:29-52,63-76`）。
- 左栏至少要有 300px，否则用 chip + 浮层（`apps/desktop/src/renderer/skins/bear/pin-rail.tsx:21-22,135-164`）。
- 要点标题用框内标题，没有才用默认；题目标题固定「当前题目」（`apps/desktop/src/renderer/skins/bear/pin-rail.tsx:56,86`）。

**背后是谁**：推导 [core/chat/pin-board.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/chat/pin-board.ts)；界面 [bear/pin-rail.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/pin-rail.tsx)；接线 [bear/slots.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/slots.tsx)；数据是消息内的 callout 块；技能 [skills/teach](https://github.com/GongJiYang/xuegen/blob/desktop/skills/teach/SKILL.md)。
**相关**：[检查理解题](#检查理解题) · [对话正文](#对话正文-流式-markdown、表格、代码块、公式、wiki-链接) · [功能清单的「对话区」一组](/FEATURES#对话区-所有会话共用) · [架构图](https://gongjiyang.github.io/xuegen/graph/)

## 学根代发指令折叠

**在哪、怎么用**：对话里由界面替用户发出的整段提示词（开课、收课、制卡、陪读、今日简报等），显示成一行标签，点开才看全文。
**会发生什么**：界面发出的消息末尾带 `⟦xuegen:<action>⟧`（可再带课程 slug 和标题），显示时把这个标记拆掉，整条折成 `strings.actions` 里的名字；带课程标题时写成「开今天的课 · 离散数学」这样的形式。旧的 `/skill:…` 消息也折成「旧指令 · 名字」。只影响显示。
**规则与限制**：
- 认得的动作写在 `ACTION_KINDS`（`apps/desktop/src/renderer/core/chat/action-marker.ts:9-28`）；标记必须在消息末尾（同文件 `:45`）。
- 折叠名取 `strings.actions[action]`，有课程标题就追加（`apps/desktop/src/renderer/core/chat/action-marker.ts:57-61`）。
- 「先重读课程页 / 技能」这类插在消息开头的提示会先剥掉，再认标记（`apps/desktop/src/renderer/core/chat/message-renderer.tsx:100-116`）。
- 只改显示，不写库。

**背后是谁**：标记与折叠 [core/chat/action-marker.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/chat/action-marker.ts)；渲染 [core/chat/message-renderer.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/chat/message-renderer.tsx)、[bear/slots.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/slots.tsx)（`UserMessage`）；数据是提示词消息。
**相关**：[输入区](#输入区) · [上课按钮](#上课按钮-总结-制卡-收课-▾-撤销收课) · [功能清单的「对话区」一组](/FEATURES#对话区-所有会话共用) · [架构图](https://gongjiyang.github.io/xuegen/graph/)

## 活动行

**在哪、怎么用**：回答生成中，对话正文最底下一行：小机器人头像 + 一句状态，右边跟用时和步数。
**会发生什么**：学根在跑工具时，只看文件的显示「正在查资料：X」（`strings.chat.activitySearching`），其余显示「正在动手：X」（`activityWorking`）；空着时「正在思考」（`thinking`）；开始吐字时「正在写」（`activityWriting`）。超过 1 秒后在右边补用时，有工具步时再补「 · 第 m 步」（`activityMeta`），超过 3 分钟变琥珀色。回答结束这一行就消失。
**规则与限制**：
- 只读工具集合与只读 bash 命令集合决定「查资料」还是「动手」（`apps/desktop/src/renderer/core/chat/activity.ts:21-28`）。
- 工具说明最长 40 字（`apps/desktop/src/renderer/core/chat/activity.ts:28,45-47`）。
- 步数 = 用户上一条消息之后的工具调用总数（`apps/desktop/src/renderer/core/chat/activity.ts:94-103`）。
- 秒数用 1 秒一次的计时器算，`<1` 秒不显示 meta，`>=180` 秒标长（`apps/desktop/src/renderer/core/chat/use-turn-activity.ts:14-27`、`activity.ts:106-110`）。

**背后是谁**：推导 [core/chat/activity.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/chat/activity.ts)；计时 [core/chat/use-turn-activity.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/chat/use-turn-activity.ts)；界面 [bear/slots.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/slots.tsx)（`ActivityLine`）、[bear/control-bot.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/control-bot.tsx)；数据是 Pi 事件。
**相关**：[对话正文](#对话正文-流式-markdown、表格、代码块、公式、wiki-链接) · [回答状态行](#回答状态行-重试-重新回答) · [功能清单的「对话区」一组](/FEATURES#对话区-所有会话共用) · [架构图](https://gongjiyang.github.io/xuegen/graph/)

## 输入区

**在哪、怎么用**：底部白卡。占位「问学根，或输入 / 查看功能」（`strings.input.placeholderShort`），下面一行「Enter 发送，Shift+Enter 换行」（`enterHint`），右下角是 ↑ 发送钮（`strings.input.send`）。
**会发生什么**：Enter 发送、Shift+Enter 换行；回答中且输入框没字时，↑ 变成 ■ 停止（`strings.input.stop`），按 Esc 也停。回答中还能继续打并发出，话会排在这条回答之后，卡下提示「学根正在回答，可以继续输入，发出后排在这条回答之后。」（`queueHint`）。点停止会把还没开答的排队话放回输入框。停在「没有这个命令」时这一条不会发出。往上滚离底部后，输入框上沿浮出「↓ 回到最新」（`strings.chat.backToLatest`）。
**规则与限制**：
- 输入框最多长到 8 行，再长就内部滚动（`apps/desktop/src/renderer/skins/bear/composer.tsx:35`）。
- 发送有 600ms 防连点（`apps/desktop/src/renderer/skins/bear/composer.tsx:33,121-123`）。
- ■ 只在「正在回答且没字」时出现；Esc 在回答中都停（`apps/desktop/src/renderer/skins/bear/composer.tsx:212-228`）。
- 排队提示只在回答中显示（`apps/desktop/src/renderer/skins/bear/composer.tsx:357`）；停止时撤回排队话（`apps/desktop/src/renderer/core/chat/useChat.ts:96-109,171`），放回时插在已有草稿前面并聚焦（`apps/desktop/src/renderer/skins/bear/composer.tsx:147-160`）。
- 「回到最新」由 Thread 发布滚动状态，Composer 负责画在卡上沿（`apps/desktop/src/renderer/skins/bear/back-to-latest.ts`、`slots.tsx:110-113`、`composer.tsx:236-240`）。

**背后是谁**：界面 [bear/composer.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/composer.tsx)；滚动状态 [bear/back-to-latest.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/back-to-latest.ts)；收发 [core/chat/useChat.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/chat/useChat.ts)；数据是提示词 / 停止消息。
**相关**：[「/」菜单](#「-」菜单) · [回答中切走确认](#回答中切走确认-换会话守卫) · [功能清单的「对话区」一组](/FEATURES#对话区-所有会话共用) · [架构图](https://gongjiyang.github.io/xuegen/graph/)

## 回答状态行（重试 / 重新回答）

**在哪、怎么用**：回答末尾。手动停掉时是一行 ■，「已停止」后面跟「重新回答」（`strings.chat.answerAgain`）和「或直接接着问」（`askOn`）；出错时是「!」加一句中文摘要，后跟「重试」（`retry`）和「详情」（`errorDetail`）。
**会发生什么**：点「重新回答」或「重试」都会把上一条用户提问再发一遍。点「详情」展开上游原始错误。如果是网络断开、Pi 自己在自动重试，就只留一行软提示（`strings.chat.retrying` / `retried`），没有按钮；已经恢复的那次不留错误块。
**规则与限制**：
- 状态行只在消息带错误且判定为真错误时画（重试中的软行除外）（`apps/desktop/src/renderer/skins/bear/slots.tsx:78-81,252-253`）。
- 错误按 402 余额 / 401-403 认证 / 429 限流 / 网络 / 用户停止 / 其它分类成中文摘要，原文放详情（`apps/desktop/src/renderer/core/chat/model-error.ts:19-80`）。
- 自动重试的几种状态：`superseded` 藏起来，`recovered` 一行软字，其余重试中一行软字，否则就是错误块（`apps/desktop/src/renderer/core/chat/retry-state.ts:20-28`）。
- 重发的是上一条用户消息，原文照发（`apps/desktop/src/renderer/core/chat/useChat.ts:242-250`）。

**背后是谁**：状态行 [bear/answer-status.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/answer-status.tsx)、[bear/slots.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/slots.tsx)（`RetryLine`）；错误翻译 [core/chat/model-error.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/chat/model-error.ts)；重试显示 [core/chat/retry-state.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/chat/retry-state.ts)；数据是重发消息。
**相关**：[活动行](#活动行) · [通知条](#通知条) · [功能清单的「对话区」一组](/FEATURES#对话区-所有会话共用) · [架构图](https://gongjiyang.github.io/xuegen/graph/)

## 「/」菜单

**在哪、怎么用**：输入框里打一个 `/` 就弹出分组菜单，组是「风格 / 上课 / 会话 / 打开 / 技能」（`COMMAND_GROUPS`）；键盘「↑↓ 选择 · Enter 执行 · Esc 关闭」（`strings.input.slashKeys`），也可以直接点。
**会发生什么**：菜单随打出的字过滤并排序，Enter 执行选中的那条。选 `/skill:<名>` 时只把命令填进输入框，由用户接着写要求；其它命令直接执行（选风格、开会话、开工具、发总结 / 收课等）。打了一个菜单不认识的 `/xxx`，这条不会发给模型，卡下显示「没有这个命令」（`strings.commands.unknown`）。
**规则与限制**：
- 组顺序固定，内置命令表固定（`apps/desktop/src/renderer/core/commands/commands.ts:18,32-48`）。
- 不在课程会话里时隐藏「上课」组（`apps/desktop/src/renderer/core/commands/commands.ts:78-84`）。
- 空查询不列「技能」组，只有打字后才搜技能（`apps/desktop/src/renderer/core/commands/commands.ts:107-116,154-164`）。
- 认不认识的判定：`/skill:` 永远放行，其它 `/xxx` 必须在内置表里（`commands.ts:216-221`）。
- `/skill:` 只填输入框不发（`apps/desktop/src/renderer/skins/bear/composer.tsx:130-134`）；未知命令在发送前拦下（`composer.tsx:112-127,250-253`）。

**背后是谁**：命令表与过滤 [core/commands/commands.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/commands/commands.ts)；菜单状态 [core/commands/use-slash.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/commands/use-slash.ts)；执行 [core/commands/run-command.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/commands/run-command.ts)；界面 [bear/slash-menu.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/slash-menu.tsx)、[bear/composer.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/composer.tsx)；数据是命令触发的提示词 / 工具；各技能。
**相关**：[输入区](#输入区) · [讲课风格](#讲课风格) · [功能清单的「对话区」一组](/FEATURES#对话区-所有会话共用) · [架构图](https://gongjiyang.github.io/xuegen/graph/)

## 通知条

**在哪、怎么用**：对话栏顶部，一条一行，右侧「关闭」（`strings.chat.dismiss`）。来自旧会话、存档、会话状态、报错、未登录、皮肤加载等。
**会发生什么**：打开一个更早日期的课程会话时，提示「这是 {date} 的「{title}」会话。」（`strings.notice.staleSession`）并给「开今天的课 →」（`staleSessionAction`）。课程会话上下文到 60% 时提示先存档，给「先存档 →」；存档答完改成「存档好了：开一个新会话，从存档点接着上。」并给「开新会话接着上 →」。学根启动 / 重启 / 崩溃 / 停止时各有一句状态（`strings.notice.agent*`）。报错、未登录、皮肤回退也走同一条通知条。
**规则与限制**：
- 旧会话通知只在「当前是某门课记住的那个会话文件，且文件名日期早于今天」时出（`apps/desktop/src/renderer/core/board/session-freshness.ts:37-48`）。
- 存档通知的 `offer` / `saved` 由检查点阶段决定：发过存档提示后不再出「先存档」，等这次回答结束才出「开新会话接着上」（`session-freshness.ts:86,95-106`、`use-session-freshness.ts:59-78,107-152`）。
- 会话状态文字（`apps/desktop/src/renderer/core/chat/view-models.ts:39-53`）。
- 关闭时按通知来源分派到聊天通知或 freshness 通知（`view-models.ts:65-72`、`apps/desktop/src/renderer/App.tsx:393-396`）。

**背后是谁**：界面 [bear/slots.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/slots.tsx)（`Notice`）、[bear/shell.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/shell.tsx)；旧会话 / 存档 [core/board/session-freshness.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/board/session-freshness.ts)、[core/board/use-session-freshness.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/board/use-session-freshness.ts)；报错 / 状态 [core/chat/view-models.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/chat/view-models.ts)；数据是会话文件日期、上下文用量、agent 状态。
**相关**：[上下文用量与存档点](#上下文用量与自动压缩-60-存档点) · [回答状态行](#回答状态行-重试-重新回答) · [功能清单的「对话区」一组](/FEATURES#对话区-所有会话共用) · [架构图](https://gongjiyang.github.io/xuegen/graph/)

## 上下文用量与自动压缩 / 60% 存档点

**在哪、怎么用**：标题栏的「上下文 N%」钮（`strings.chat.context`）。点开是详情「已用 X / Y token」（`contextDetail`）、一条进度条和「立即压缩」（`compactNow`）。
**会发生什么**：用量每轮回答结束、切换会话、压缩结束后刷新。到 80% 时标签加上「 · 即将压缩」（`strings.chat.contextSoon`）；压缩中标签变成「正在压缩较早的对话…」（`compacting`），刚压完还没新用量时显示「上下文 —」。课程会话到 60% 时通知条出「先存档 →」，点了发一段存档提示词，等回答结束再改成「开新会话接着上 →」。
**规则与限制**：
- 80% 的「即将压缩」是界面自己的提示阈值（`CONTEXT_SOON_PERCENT = 80`，`apps/desktop/src/renderer/core/chat/context-usage.ts:14`），标签与详情在同文件 `:16-29`。
- 自动压缩由 Pi 在接近上限时触发，reason 只会是 `threshold` 或 `overflow`；xuegen 不设这个阈值，只在压缩期间改标题（`apps/desktop/src/shared/protocol.ts:88`、`apps/desktop/src/renderer/core/chat/useChat.ts:266`）。
- 点「立即压缩」发 `compact`，agent 调 `session.compact()`（`apps/desktop/src/agent/turn.ts:88-95`、`useChat.ts:197`）。压缩改的是 Pi 的会话文件，不是 wiki 库。
- 60% 存档只对课程会话（有课程会话文件）出（`CHECKPOINT_PERCENT = 60`，`apps/desktop/src/renderer/core/board/session-freshness.ts:86,95-106`）。
- 点「先存档 →」只发提示词；学根用 `course_close` 做一次 `stage → commit`，label 写「存档点」，把当前题目、答到哪、下一步写进课程页 `Next Session`，jj 记「存档点」（`skills/course/SKILL.md:126`、`apps/desktop/src/agent/tools/course-close-tool.ts:52-62`）。

**背后是谁**：按钮 [bear/shell.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/shell.tsx)（`ContextButton`）；用量 [core/chat/context-usage.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/chat/context-usage.ts)；存档阶段 [core/board/session-freshness.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/board/session-freshness.ts)、[core/board/use-session-freshness.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/board/use-session-freshness.ts)；读取 [agent/index.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/agent/index.ts)；数据是上下文用量、压缩事件。
**相关**：[通知条](#通知条) · [模型与思考强度](#模型与思考强度选择) · [功能清单的「对话区」一组](/FEATURES#对话区-所有会话共用) · [架构图](https://gongjiyang.github.io/xuegen/graph/)

## 讲课风格

**在哪、怎么用**：输入区底部一排**文字单选**（RadioGroup，不是下拉），依次是「默认 · {科目默认}」（`strings.input.defaultStyle`）、「大白话」「细讲」「深度」（`strings.data.styles.*`）。
**会发生什么**：选中后，接着发出的消息带上 `[风格：X]` 标签；对话里那条用户消息把这个标签显示成一个小片，不混在正文里。「默认」不加标签，学根按科目的讲解偏好讲；科目页写了默认风格时，按钮显示成「默认 · 细讲」这样的名字。改动只留在内存里。
**规则与限制**：
- 四个风格的顺序与标签来自共享表（`apps/desktop/src/shared/protocol.ts:357-362`）。
- 「默认」按钮名看当前课程所在科目的默认风格（`apps/desktop/src/renderer/core/board/default-style.ts:15-22`）。
- 选择按课程 / 自由会话分开记，只在当天有效；换一天回到默认，不写库（`apps/desktop/src/renderer/core/chat/style.ts:26-41`、`use-session-style.ts:22-33`）。
- 加前缀时不重复加，空消息不加，命令不加；`/skill:` 要加在命令后面（`apps/desktop/src/renderer/core/chat/style-prefix.ts:23-41`）。
- 界面显示时把前缀拆回小片（`style-prefix.ts:52-72`、`message-renderer.tsx:100-116`）。

**背后是谁**：界面 [bear/composer.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/composer.tsx)、[bear/slots.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/slots.tsx)（`UserMessage styleTag`）；状态 [core/chat/style.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/chat/style.ts)、[use-session-style.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/chat/use-session-style.ts)；前缀 [core/chat/style-prefix.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/chat/style-prefix.ts)；默认名 [core/board/default-style.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/board/default-style.ts)；数据是风格前缀注入的提示词；技能 [skills/teach](https://github.com/GongJiYang/xuegen/blob/desktop/skills/teach/SKILL.md)。
**相关**：[输入区](#输入区) · [「/」菜单](#「-」菜单) · [功能清单的「对话区」一组](/FEATURES#对话区-所有会话共用) · [架构图](https://gongjiyang.github.io/xuegen/graph/)

## 模型与思考强度选择

**在哪、怎么用**：标题栏「⋯」菜单里两个子菜单，单选：「模型」（`strings.topBar.modelLabel`）列出可选模型，「思考强度」（`thinkingLevel`）列出低 / 中 / 高。
**会发生什么**：点一个模型，当前会话换成它；点一个思考强度，当前会话换档。两者都会记成 Pi 的默认，下次开会话沿用。模型不支持思考时，「思考强度」里没有可选值、整组点不动。Bear 主界面没有单独的模型选择器，只有这个菜单（`ModelPicker` 插槽只在画廊 / 其它皮肤出现）。
**规则与限制**：
- 菜单与子菜单结构、单选标记（`apps/desktop/src/renderer/skins/bear/menu.tsx:74-133`）。
- 换模型发 `set-model`，agent 用 `persist: true` 记住（`apps/desktop/src/agent/index.ts:245-256`）；换强度同理（`:259-262`）。
- 模型不支持思考时，快照里强度为 null、可选列表为空，菜单项禁用（`apps/desktop/src/agent/snapshot.ts:35-46`、`menu.tsx:124`）。
- 渲染层只接受 low / medium / high 三档（`apps/desktop/src/renderer/core/chat/useChat.ts:231-235`）；三个标签来自 `apps/desktop/src/shared/protocol.ts:346-350`。

**背后是谁**：菜单 [bear/menu.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/menu.tsx)；会话设置 [core/chat/useChat.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/chat/useChat.ts)；agent 侧 [agent/index.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/agent/index.ts)、[agent/snapshot.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/agent/snapshot.ts)；数据是会话语设置消息 `set-model` / `set-thinking-level`；短名 [core/chat/model-short-name.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/chat/model-short-name.ts)。
**相关**：[上下文用量与存档点](#上下文用量与自动压缩-60-存档点) · [「/」菜单](#「-」菜单) · [功能清单的「对话区」一组](/FEATURES#对话区-所有会话共用) · [架构图](https://gongjiyang.github.io/xuegen/graph/)

## 课程开场卡

**在哪、怎么用**：开一门课的会话里，第一条消息位置有一张卡；对话还是空的时候，这张卡代替空提示出现。
**会发生什么**：点开课时，界面先用本地已有的课程数据画卡：课程名，加三行「上次学到这里：…」或「第一次学这门课」/「这次从这里开始：…」或「由学根根据课程文件决定」/「本周 n/m」。卡片先于开场提示词出现，学根还没读文件、没出字时就能看到。
**规则与限制**：
- 卡片来自课程的周任务、最后一条记录日期、下次起点、本周进度（`apps/desktop/src/renderer/core/board/course-intro.ts:55-67`）。
- 三行文字的兜底顺序（`course-intro.ts:38-52`、`apps/desktop/src/renderer/core/strings.ts:217-230`）。
- 插入位置记成 `beforeIndex`，落在开场提示词之前（`apps/desktop/src/renderer/core/board/use-course-sessions.ts:206`、`bear/slots.tsx:114-116,146-155,193`）。
- 纯本地数据（`courses.list`），不调模型、不写库。

**背后是谁**：卡片内容 [core/board/course-intro.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/board/course-intro.ts)；接线 [core/board/use-course-sessions.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/board/use-course-sessions.ts)；界面 [bear/slots.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/slots.tsx)（`CourseIntroCard`）；数据种类 `courses.list`；技能 [skills/course](https://github.com/GongJiYang/xuegen/blob/desktop/skills/course/SKILL.md)。
**相关**：[上课按钮](#上课按钮-总结-制卡-收课-▾-撤销收课) · [对话正文](#对话正文-流式-markdown、表格、代码块、公式、wiki-链接) · [功能清单的「对话区」一组](/FEATURES#对话区-所有会话共用) · [架构图](https://gongjiyang.github.io/xuegen/graph/)

## 上课按钮（总结 / 制卡 / 收课 ▾ + 撤销收课）

**在哪、怎么用**：课程会话输入区底部的一组文字钮：「总结」（`strings.lesson.summary`）、「制卡」（`cards`）、「收课 ▾」（`close`）。悬停时下方一行显示这个按钮会改什么。收课 ▾ 里三项：「收课」（`closePlain`）/「收课，不写概念页」（`closeNoWiki`）/「不记录，直接结束」（`closeNoRecord`）。
**会发生什么**：总结发「把这次讲过的整理成今日要点和题目」的提示词；制卡发起草卡片的提示词；收课三项各发对应的收课提示词。收课回答之后，这组按钮换成「撤销这次收课」（`undoClose`）+「制卡」，撤销把这次收课改过的已有文件恢复。按钮只发提示词，写库由学根按 course / wiki-save 技能跑脚本完成。
**规则与限制**：
- 只在课程会话里、且学根已经答过至少一次后出现（`apps/desktop/src/renderer/core/chat/lesson-actions.ts:28-30`）。
- 总结 / 制卡 / 收课三项与收课菜单、撤销判定（`lesson-actions.ts:39-79`）；文字与说明（`core/strings.ts:187-205`）。
- 回答生成中按钮禁用（`apps/desktop/src/renderer/skins/bear/composer.tsx:310,328`）；悬停说明画在卡底（`composer.tsx:355`）。
- 界面不直接写文件，收课流程见课程会话页（`skills/course/SKILL.md:17`）。

**背后是谁**：按钮 [bear/composer.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/composer.tsx)；列表 [core/chat/lesson-actions.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/chat/lesson-actions.ts)、[use-lesson-actions.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/chat/use-lesson-actions.ts)；数据是提示词消息；技能 [skills/course](https://github.com/GongJiYang/xuegen/blob/desktop/skills/course/SKILL.md)、[skills/wiki-save](https://github.com/GongJiYang/xuegen/blob/desktop/skills/wiki-save)。
**相关**：[学根代发指令折叠](#学根代发指令折叠) · [课程开场卡](#课程开场卡) · [功能清单的「对话区」一组](/FEATURES#对话区-所有会话共用) · [架构图](https://gongjiyang.github.io/xuegen/graph/)

## 回答中切走确认（换会话守卫）

**在哪、怎么用**：学根还在回答时切换会话（点开课、换页签、会话列表、总控等），标题栏下面出现一张卡：「学根还在回答，切走会中断这次回答。」（`strings.switchGuard.text`），两个按钮「切换」（`confirm`）/「等它说完」（`cancel`，Esc 同效）。
**会发生什么**：学根同一时间只跑一个会话，切走要结束正在说的这轮。点「切换」＝像停止按钮一样停掉当前回答，把排队里还没开答的话带去新会话，等下一次「不在回答」的状态再切；2 秒内没等到也照样切。点「等它说完」或按 Esc＝放弃这次切换，当前会话和回答都不动。正在回答的那半句留在旧会话，发完一半的文字会先落盘再拆会话。
**规则与限制**：
- 空闲时切换直接执行；只有正在回答才拦下来问（`apps/desktop/src/renderer/core/chat/use-switch-guard.ts:92-103`）。
- 确认后等 2 秒超时也切（`SETTLE_TIMEOUT_MS = 2000`，`use-switch-guard.ts:22,105-117`）；「等它说完」清掉待切（`:119-127`）；Esc 等同「等它说完」（`apps/desktop/src/renderer/skins/bear/shell.tsx:373-397`）。
- 带走的是排队中被撤回的用户原话，不是正在回答的那半句（`use-switch-guard.ts:110-115`、`core/chat/useChat.ts:96-109`）；新会话的输入框只接收一次（`bear/composer.tsx:169-182`）。
- 拆会话前先 `abort()` 再 `dispose()`，保证已流出的半截回答写进会话文件（`apps/desktop/src/agent/restart.ts:28-34`）。

**背后是谁**：守卫 [core/chat/use-switch-guard.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/chat/use-switch-guard.ts)；界面 [bear/shell.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/shell.tsx)（`SwitchGuard`）；接入口 [core/chat/useChat.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/chat/useChat.ts)；拆会话 [agent/restart.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/agent/restart.ts)；数据是会话切换 / 停止，无独立数据种类。
**相关**：[输入区](#输入区) · [通知条](#通知条) · [功能清单的「对话区」一组](/FEATURES#对话区-所有会话共用) · [架构图](https://gongjiyang.github.io/xuegen/graph/)
