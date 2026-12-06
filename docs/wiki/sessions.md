---
order: 100
---

# 会话与标签页

> 本页对应功能清单「会话与标签页」一组；核对于 2026-12-04，代码提交 639f607。

这一组是「同时开着好几个会话时怎么找回来」。标题栏左边一条页签，放今天的总控和今天开过的课；「＋」（或没页签时的标题 ▾）点开按天分组的会话列表、别处开过的会话，还能开一个不限主题的自由会话。打开今天以前的旧课程会话时，对话栏顶部会提醒你开今天这一节。

## 标签页

**在哪、怎么用**：标题栏左侧的页签条（`strings.sessions.tabsLabel`「今天的会话」）。第一个是「总控 · C1」（`strings.control.title`），后面是今天开过的课程会话，再后面——如果当前打开的不是课程、不是总控——放当前这一条记录自己的页签。课程标签是「短名 课次」如「离散 D4」；非课程记录用它的标题，认不出就用「自由提问」（`strings.chat.freeSession`）。点页签切换会话，点末尾「＋」开会话列表。
**会发生什么**：切到课程页签按课程角色重开这门课记住的会话，切到总控走 `openControl`，都经 `guardSwitch`。正在回答时切换会先问一句（见下方「相关」）。只改当前打开的会话，不写库、不调模型。
**规则与限制**：
- **哪些会话出页签**：总控永远第一个；课程会话只在 `courseStartedOn[slug] === today` 时出现，跨天就没了（`apps/desktop/src/renderer/core/board/session-tabs.ts:102-114`）。当前这条非课程、非总控记录（自由会话、领域会话、从列表打开的旧会话）只在它是打开的那个会话时有一个页签，切走就消失（同文件 `:116-136`）。没有周期（`cycleId` 为空）时整条页签条不出现（`:81`）。
- **顺序**：总控第一，课程按会话文件名（开始时间戳）排（`:102-104`）。
- **快捷键**：⌃Tab / ⌃⇧Tab 前后切、循环（`apps/desktop/src/renderer/skins/bear/use-tab-shortcuts.ts:24-27`）；⌘0（非 macOS 为 Ctrl+0）回总控（`:18-23`）。⌘1–⌘5 **不是**页签，是「课程与计划」抽屉里五个工具的快捷键（`apps/desktop/src/renderer/skins/bear/shell.tsx:166-178`）。
- **忙碌点**：只有当前的、正在回答的页签才亮那颗蓝点（读屏文字「学根正在回答」`strings.sessions.tabBusy`）；判定是 `busy = active && streaming`（`apps/desktop/src/renderer/core/board/session-tabs.ts:83-87`）。
- **放不下**：多出的页签收进「＋」，在「放不下的标签」组（`strings.sessions.foldedTabs`）；总控和当前页签永远留着，其余按顺序填满剩余宽度（`session-tabs.ts:148-173`、`apps/desktop/src/renderer/skins/bear/session-tabs.tsx:54-78`）。
- **现在没有关闭按钮**：页签只能靠「跨天」或「切走非课程记录」自动消失，没有手动关闭（`sessions` 组件里只有页签按钮和「＋」）。

**背后是谁**：纯函数 [core/board/session-tabs.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/board/session-tabs.ts)、[core/board/use-session-tabs.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/board/use-session-tabs.ts)；界面 [bear/session-tabs.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/session-tabs.tsx)、[bear/use-tab-shortcuts.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/use-tab-shortcuts.ts)；装配 [bear/shell.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/shell.tsx:189-205)；切换守卫 [core/chat/use-switch-guard.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/chat/use-switch-guard.ts)。
**相关**：[对话区 · 回答中切走确认](/chat#回答中切走确认-换会话守卫) · [会话列表](#会话列表按天分组弹层) · [功能清单的「会话与标签页」一组](/FEATURES#会话与标签页) · [架构图](https://gongjiyang.github.io/xuegen/graph/)

## 会话列表（按天分组弹层）

**在哪、怎么用**：标题栏的「＋」（有页签时）或「{标题} ▾」钮（没页签、周期外时；总控会话的按钮前带一个小机器人）。也能从 ⋯ 菜单「会话列表」（`strings.topBar.sessionList`）或输入 `/会话列表` 打开。弹层头行「会话」（`strings.sessions.title`）+「＋ 新会话」（`strings.sessions.newSession`）。
**会发生什么**：弹层里先「开一门课」（`strings.sessions.openCourse`）列出本周期还有课的课程，其余课程收进「其他课程 N 门」（`strings.sessions.otherCourses`）；再按天分组——「今天 · 11-17 周一」/「昨天 · …」/「MM-DD 周X」（`strings.sessions.today`/`yesterday`）——每组列「时间 · tag · 标题 · N 条」（`strings.sessions.count`）。读不到显示「读不到会话列表。」（`strings.sessions.failed`），一条没有显示「还没有会话。」（`strings.sessions.none`）。点一行打开那条会话。只读列表，不写库、不调模型。
**规则与限制**：
- 每个文件夹最多读 80 个 `.jsonl`，按文件名倒序（`apps/desktop/src/main/data/sessions.ts:22,93`）。
- 标题按行推断：总控是「今日简报」，课程按课次（如「D2 内容」），其余取第一条消息首行、最多 30 字、超出加「…」（`apps/desktop/src/renderer/core/board/session-list.ts:124-159`、`:54-76`）。
- 行按开始时间倒序、按本地日分组合并（`session-list.ts:218-230`）；开始时间取自会话文件名的时间戳（`apps/desktop/src/main/data/sessions.ts:19`）。
- 点一行经 `guardSwitch`，打开时的角色由行推断：总控→control、课程→course、领域→只读 domain、其余→free（`session-list.ts:113-122`、`apps/desktop/src/renderer/core/board/use-session-list.ts:107-119`）。
- 列表在每次打开时重新拉一次，新开的会话才看得到（`use-session-list.ts:49-69`）。
- 「开一门课」只列没学完的课，本周期主课（`day.roles[slug] === "main"`）在前、导读（`aux`）在后，其余按标题排序（`apps/desktop/src/renderer/core/board/open-courses.ts:48-81`）。

**背后是谁**：界面 [bear/sessions-popover.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/sessions-popover.tsx)；纯函数 [core/board/session-list.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/board/session-list.ts)、[core/board/open-courses.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/board/open-courses.ts)；取数 [core/board/use-session-list.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/board/use-session-list.ts)；数据种类 `sessions.list`；脚本 [main/data/sessions.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/main/data/sessions.ts)。
**相关**：[其他位置的会话](#其他位置的会话) · [标签页](#标签页) · [自由会话](#自由会话) · [功能清单的「会话与标签页」一组](/FEATURES#会话与标签页) · [架构图](https://gongjiyang.github.io/xuegen/graph/)

## 其他位置的会话

**在哪、怎么用**：同一个弹层底部的折叠条「其他位置的会话 · N 个」（`otherSessionsStrings.toggle`），点开按天分组列出。
**会发生什么**：这些是 `<数据根>/sessions/` 下、当前会话所在文件夹**以外**的其他会话文件夹里的 `.jsonl`（`apps/desktop/src/main/data/sessions.ts:149-201`）。每行末尾写「n 条 · {位置}」（`otherSessionsStrings.place`），位置是「主目录」（会话 cwd 是用户主目录时）或那个 cwd 的最后一段目录名（`:133-135`）。点一行和普通行一样打开，继续在那条记录里对话。
**规则与限制**：
- 只在弹层打开时才去取这一块（`apps/desktop/src/renderer/core/board/use-session-list.ts:71-80`），且不进日历的「这天的会话」（同文件文件头）。
- 排除当前会话所在的文件夹；不是自己 `sessions/` 内的目录、空文件夹都跳过（`apps/desktop/src/main/data/sessions.ts:158,178,180`）。
- 每个文件夹同样最多 80 条（`apps/desktop/src/main/data/sessions.ts:22,93`）。
- 打开时的角色按行推断，认不出就按自由会话（`apps/desktop/src/renderer/core/board/session-list.ts:113-122`）。

**背后是谁**：界面 [bear/sessions-popover.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/sessions-popover.tsx)（`OtherSessions`）；视图 [core/other-sessions/view.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/other-sessions/view.ts)、[core/other-sessions/strings.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/other-sessions/strings.ts)；取数 [main/data/sessions.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/main/data/sessions.ts)（`listOtherSessions`）；数据种类 `sessions.others`。
**相关**：[会话列表（按天分组弹层）](#会话列表按天分组弹层) · [功能清单的「会话与标签页」一组](/FEATURES#会话与标签页) · [架构图](https://gongjiyang.github.io/xuegen/graph/)

## 自由会话

**在哪、怎么用**：「＋ 新会话」（`strings.sessions.newSession`，在会话弹层头行）、⋯ 菜单的「新会话」（`strings.topBar.newSession`）、或输入 `/新会话`。打开后就是普通的对话栏，没有课程、不属于总控。
**会发生什么**：清空当前对话、发一条 `new-session`，开一个不属于任何课程的会话（`apps/desktop/src/renderer/core/chat/useChat.ts:202-208`）。页签条、标题栏在这条记录认不出课程时用「自由提问」兜底（`strings.chat.freeSession`）；它在页签条上只在自己被打开时有位置，切走就没了。它发的消息照常调模型。
**规则与限制**：不同会话角色能写的库内位置不同，自由会话的清单是：

| 会话种类 | 能写的库内位置 | 出处 |
|---|---|---|
| 自由会话 | 所有会话都能写的：`wiki/shelf`、`wiki/knowledge` 的 `flashcards`/`sources`/`synthesis`/`entities`、`wiki/log.md`、`wiki/index.md`；**再加** `wiki/knowledge`（概念页等知识页可直接写）。不能写 `wiki/cycles`、`wiki/subjects*`、`wiki/profile.md`、`wiki/courses*` | `apps/desktop/src/agent/guard/roles.ts:278-287,304-308` |
| 课程会话 | 共享位置；再加 `wiki/subjects`（本科目页）；知识页与课程页只能经 `course_close` 收课写（「讲解偏好」只改这一节，由收课暂存校验） | `roles.ts:278-287,298-301,318-320,169-186`；`skills/course/close/rules.mjs:203` |
| 总控会话 | 共享位置；再加 `wiki/cycles`、`wiki/subjects*`、`wiki/profile.md`；课程页只经 `course_plan`；不直接写知识页 | `roles.ts:278-287,289-297,322-342,140-152` |
| 领域会话 | 只读，写工具一律拒 | `roles.ts:123-127,271,302-303` |

- `course_close` 只有课程会话能用（`roles.ts:169-186`），`course_plan` / `cycle_open` 只有总控能用（`roles.ts:140-167`）；日历笔记任何角色都只经 `calendar.mjs` / `calendar_write` 写，不用文件工具（`roles.ts:133-135,344-347`）。
- `wiki/reading` 和 `wiki/knowledge` 下的 `extracts` 子目录已经不在任何规则路径里（`apps/desktop/src/agent/guard/vault-paths.ts:81-108` 的 `rulePaths` 里没有这两项），写权限清单里也不再有它们。

**背后是谁**：开新会话 [core/chat/useChat.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/chat/useChat.ts)、[core/board/use-course-sessions.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/board/use-course-sessions.ts:387-393)；命令 [core/commands/run-command.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/commands/run-command.ts:43)；角色与写权限 [agent/guard/roles.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/agent/guard/roles.ts)、[agent/guard/vault-paths.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/agent/guard/vault-paths.ts)（`rulePaths`）。
**相关**：[会话列表（按天分组弹层）](#会话列表按天分组弹层) · [标签页](#标签页) · [功能清单的「会话与标签页」一组](/FEATURES#会话与标签页) · [架构图](https://gongjiyang.github.io/xuegen/graph/)

## 旧会话提示（「这是 X 的会话 → 开今天的课」）

**在哪、怎么用**：打开某门课记住的会话、而它是今天以前创建的，对话栏顶部出一条通知：`strings.notice.staleSession` 写成「这是 MM-DD 的「课程名」会话。」+「开今天的课 →」（`strings.notice.staleSessionAction`），右侧「关闭」（`strings.chat.dismiss`）。
**会发生什么**：点「开今天的课 →」就在今天的新会话里开这一节课；点「关闭」只隐藏当前这一条通知，不切会话。这条通知只读，不写库、不调模型。
**规则与限制**：
- 只对**课程会话**触发：要求 `activeCourse` 与当前会话文件对得上，并且会话文件名的日期早于今天（`apps/desktop/src/renderer/core/board/session-freshness.ts:37-48`、`apps/desktop/src/renderer/core/board/use-session-freshness.ts:108-122`）。自由、领域、总控会话不触发。
- 日期来自会话文件名里的时间戳（`session-freshness.ts:7,24-31`），文案里只显示到 MM-DD（`use-session-freshness.ts:121`）。
- 它与 60% 存档点的提示由同一个 hook 决定，同一时刻只出一条通知（`use-session-freshness.ts:117-152`）。

**背后是谁**：纯函数判定 [core/board/session-freshness.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/board/session-freshness.ts)；接线 [core/board/use-session-freshness.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/board/use-session-freshness.ts)；通知条 [bear/slots.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/slots.tsx)（`Notice`）、[bear/shell.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/shell.tsx:254-275)；数据来自 `courses.list` 与会话文件。
**相关**：[对话区 · 通知条](/chat#通知条) · [标签页](#标签页) · [功能清单的「会话与标签页」一组](/FEATURES#会话与标签页) · [架构图](https://gongjiyang.github.io/xuegen/graph/)
