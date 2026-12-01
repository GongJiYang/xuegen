# 学根全部功能清单（wiki W0 底稿）

本清单是 GitHub wiki 的功能底稿：每个用户看得见的功能一行，写明界面叫法、怎么用、代码在哪、背后是哪个数据种类 / 脚本 / 技能、对应测试、第一次出现在哪个版本。来源：`docs/desktop/SKIN-LEDGER.md`（功能台账）、`docs/desktop/FEATURE-UX-CHECKLIST.md`、`skills/*/SKILL.md`（10 个技能）、`apps/desktop/src/shared/data-protocol.ts` + `apps/desktop/src/shared/shelf-draft.ts`（全部 `kind`）、`apps/desktop/src/main/data/handler.ts`（kind → 脚本分派）、`apps/desktop/src/renderer/core/strings.ts` 与各 `core/*/strings.ts`（界面文案）、`apps/desktop/src/renderer/skins/bear/*.tsx`（Bear 皮肤组件，文件头注释）、`apps/desktop/src/agent/guard/roles.ts`（会话角色）、`CHANGELOG.md`（v0.1 起各版内容）。核对日期：2026-12-01，分支 `sortie/65`（基于 `desktop`）。

路径写法：`bear/…` = `apps/desktop/src/renderer/skins/bear/…`；`core/…` = `apps/desktop/src/renderer/core/…`；`agent/`、`main/`、`shared/` 前缀同 `apps/desktop/src/`。脚本路径相对仓库根。

## 对话区（所有会话共用）

| 功能 | 用户怎么用 | 界面代码 | 数据 / 消息 | 脚本 / 技能 | 测试 | 首次出现 |
|---|---|---|---|---|---|---|
| 对话正文（流式 Markdown、表格、代码块、wiki 链接） | 任意会话发消息，回答逐段渲染 | bear/slots.tsx、rich.tsx、content.tsx；core/content/parse-content.ts、markdown-to-hast.ts、wikilink.ts；core/chat/message-renderer.tsx | Pi 事件 → 协议消息（shared/protocol.ts） | — | core/content/parse-content.test.ts、core/chat/message-renderer.test.tsx、bear/thread.test.tsx | v0.2.0 |
| 检查理解题（我来回答 / 给点提示 / 跳过） | 讲课中学根出题，点按钮选答法 | bear/slots.tsx（Exercise 插槽）；core/chat/use-exercise-actions.ts | 提示词消息 | skills/teach | core/chat/use-exercise-actions.test.tsx | v0.2.0 |
| 钉板「今日要点 / 当前题目」 | 会话右栏固定显示要点与题目 | bear/pin-rail.tsx；core/chat/pin-board.ts | 消息内标记 | skills/teach | core/chat/pin-board.test.ts、bear/pin-rail.test.tsx | v0.2.0 |
| 学根代发指令折叠（「学根代发：…」） | 按钮触发的整段提示词折叠成一行，点开看全文 | bear/slots.tsx；core/chat/action-marker.ts | 提示词消息 | — | core/chat/action-marker.test.ts | v0.6.0 |
| 活动行（正在思考 / 查资料 / 动手 / 写 + 已用时间·步数） | 回答生成中看底部进度 | bear/answer-status.tsx；core/chat/activity.ts、use-turn-activity.ts、turns.ts | Pi 事件 | — | core/chat/activity.test.ts、bear/answer-status.test.tsx | v0.2.0 |
| 输入区（多行、发送 / 停止、Esc 停、回答中排队、停止后原话放回） | 底栏写话；回答中再发会排队；Esc 或「停止」中断 | bear/composer.tsx；core/chat/useChat.ts、retry-state.ts | 提示词 / 停止消息 | — | bear/composer.test.tsx、core/chat/useChat.test.tsx | v0.2.0（Esc·排队 v0.7.0） |
| 回答失败重试行 | 出错后点「重试」 | bear/slots.tsx；core/chat/retry-state.ts、model-error.ts | 重发消息 | — | bear/retry-line.test.tsx、core/chat/model-error.test.ts | v0.4.0 |
| 「/」菜单（开课、书房、今天、技能…） | 输入 `/` 弹出命令菜单 | bear/slash-menu.tsx；core/commands/commands.ts、use-slash.ts | 命令 → 提示词 / 面板 | 各技能 | core/commands/commands.test.ts | v0.2.0 |
| 通知条（过期会话、保存失败、课程被改等，带跳转按钮） | 会话顶部黄条，点按钮行动 | bear/slots.tsx；core/board/session-freshness.ts | — | — | core/board/session-freshness.test.ts | v0.4.0 |
| 上下文用量与自动压缩 / 60% 存档点 | 看会话底部百分比；到 60% 自动存档 | core/chat/context-usage.ts | — | — | core/chat/context-usage.test.ts | v0.2.0（存档 v0.5.0） |
| 讲课风格（默认 / 大白话 / 细讲 / 深度，只管本次会话） | 输入区旁下拉选风格；用户消息上的风格标签 | bear/composer.tsx；core/chat/style.ts、style-prefix.ts、use-session-style.ts；core/board/default-style.ts | 风格前缀注入提示词 | skills/teach | core/chat/style.test.ts、style-prefix.test.ts | v0.5.0 |
| 模型与思考强度选择 | 输入区旁切换模型 | bear/composer.tsx；core/chat/model-short-name.ts | 会话设置消息 | — | core/chat/model-short-name.test.ts | v0.2.0 |
| 课程开场卡 | 开课第一条消息显示本课信息卡 | bear/slots.tsx；core/board/course-intro.ts | courses.list | skills/course | core/board/course-intro.test.ts | v0.2.0 |
| 上课按钮（总结 / 制卡 / 收课 + 「收课 ▾」菜单 + 撤销收课） | 课程会话底栏三个动作，▾ 展开更多 | bear/slots.tsx；core/chat/lesson-actions.ts、bear/ask-close.ts | 提示词消息 | skills/course、skills/wiki-save | core/chat/lesson-actions.test.ts、bear/ask-close.test.ts | v0.6.0 |
| 回答中切走确认（换会话守卫） | 回答生成中点别的会话弹确认 | core/chat/use-switch-guard.ts | — | — | core/chat/useChat.switch-guard.test.tsx | v0.12.0 |

## 总控（面板各块）

| 功能 | 用户怎么用 | 界面代码 | 数据 / 消息 | 脚本 / 技能 | 测试 | 首次出现 |
|---|---|---|---|---|---|---|
| 总控会话与一页面板 | 左侧栏「总控」页签，上面板下对话 | bear/shell.tsx、control-panel.tsx、control-bot.tsx；core/board/panel.ts、shell-panels.ts | cycle.overview、cycle.day、subjects.list 等 | skills/cycle-plan | bear/control-panel.test.tsx、core/board/panel.test.ts | v0.12.0（总控会话 v0.2.0） |
| 今日卡（逐行事项 + 每行按钮 + 撤销） | 面板顶部卡：上课、阅读、课后读、核实逐行操作 | bear/control-card.tsx；core/board/control-card.ts、control-card-rows.ts、control-card-pending.ts | cycle.day、shelf.today、anki.status | skills/cycle-plan、skills/reading | bear/control-card.test.tsx、core/board/control-card.test.ts | v0.6.0 |
| 「让总控说说」今日简报 | 今日卡上点按钮，总控读数据讲今天 | bear/control-card.tsx；core/board/bot-state.ts | cycle.day 等 | skills/cycle-plan | core/board/bot-state.test.ts | v0.6.0 |
| 「读完这段」阅读行（10 秒撤销）+「摘几句」表单 | 今日卡阅读行点「读完这段」；「摘几句」开表单填句子 | bear/control-card.tsx | shelf.done、shelf.extract | skills/reading/bookshelf.mjs done / extract | main/data/handler.shelf.test.ts | v0.7.0 |
| 「读完了」课后读勾选（10 秒撤销） | 今日卡课后读行打勾 | bear/control-card.tsx | shelf.afterDone | skills/reading/bookshelf.mjs after done | main/data/handler.after-done.test.ts | v0.15.0（课后读并入今天 v0.13.0） |
| 阅读行「陪读 →」 | 点按钮开陪读会话 | bear/control-card.tsx；core/board/opening-action.ts | 提示词 | skills/reading | core/board/opening-action.test.ts | v0.13.0 |
| 上课行「⋯」菜单（学过了 / 挪到别的日子 / 这节讲什么） | 点 ⋯ 弹菜单，选动作 | bear/lesson-menu.tsx | 提示词 / course_plan 工具 | skills/course | bear/lesson-menu.test.tsx | v0.14.0 |
| 「之前没上的 N 节」折叠 | 今日卡折叠行点开看缺课 | bear/control-card.tsx；core/board/control-fold.ts | cycle.day | — | core/board/control-fold.test.ts | v0.14.0 |
| 周核实行（开始 → / 进行中 / 已收课） | 今日卡核实行跳会话 | bear/control-card.tsx | cycle.day | skills/course | bear/control-card.test.tsx | v0.13.0（周核实 v0.2.1） |
| 「今天学过」一行 | 今日卡底部列出今天已上的课，可在设置关 | bear/studied-row.tsx；core/board/studied.ts | sessions.studied | skills/course/course-state.mjs | bear/studied-row.test.tsx、main/data/studied.test.ts | v0.15.0 |
| 「开课前回想一下」 | 今日卡回想块，抽旧词问记不记得 | bear/recall-block.tsx；core/board/recall.ts | terms.list、wiki.read | skills/domain | bear/recall-block.test.tsx、core/board/recall.test.ts | v0.16.0 |
| 「更早的对话」折叠 | 总控对话底部点开看历史 | bear/control-bot.tsx；core/board/control-fold.ts | sessions.list | — | core/board/control-fold.test.ts | v0.6.0 |
| 动态卡 feed + 「看回答」阅读层 | 面板中段卡片流，点开整页阅读层看回答 | bear/control-feed.tsx、reader.tsx；core/board/activity-feed.ts | wiki.read | skills/wiki-save | bear/control-feed.test.tsx、bear/reader.test.tsx | v0.13.0 |
| 排期改动标记 + 「学根刚改了 N 处」横幅 +「撤销这次改动」 | 黄点标记改动；横幅里一键撤销 | bear/changes-banner.tsx；core/board/plan-diff.ts | plan.undoable、plan.undo | skills/course/plan-undo.mjs | core/board/plan-diff.test.ts、main/data/plan-undo.test.ts | v0.13.0 |
| 领域行（科目 chip → 领域页）+ 新词徽标 | 面板领域横条，点 chip 进领域页 | bear/domain-strip.tsx；core/board/domain.ts、terms.ts | domain.subjects、terms.list | skills/domain/domain.mjs | bear/domain-strip.test.tsx、core/board/terms.test.ts | v0.14.0（术语块 v0.13.0） |
| 「开下一周期」横幅 + 五步向导 | 周期末出现，点进向导逐步确认 | bear/next-cycle.tsx；core/board/next-cycle.ts、use-next-cycle.ts | cycle.preview、cycle.accept | skills/cycle-plan/cycle-open.mjs、cycle-next.mjs；cycle_open 工具 | bear/next-cycle.test.tsx、main/data/cycle-next.test.ts | v0.13.0 |
| 书房块（在读 / 排队 / 已登记没排 + 加一本书 + 打开书房） | 面板书房块，直接管书 | bear/control-shelf.tsx；core/board/shelf-view.ts | shelf.list | skills/reading/bookshelf.mjs | bear/control-shelf.test.tsx、core/board/shelf-view.test.ts | v0.13.0 |
| 加一本书（表单 → 分段草稿卡：选一种 / 丢弃） | 块里「加一本书」填书名；草稿卡上选读法或丢弃 | bear/control-shelf.tsx、draft-card.tsx；core/shelf-draft/ | shelf.drafts、shelf.draftAccept、shelf.draftDrop | skills/reading/bookshelf.mjs draft list / check / accept / drop | bear/draft-card.test.tsx、core/shelf-draft/view.test.ts、main/data/shelf-pacing.test.ts | v0.20.0 |
| 「这周每天读多少页」七小柱 | 书房块 / 书房页底部看排程 | bear/shelf-week.tsx；core/shelf-week/ | shelf.week | skills/reading/bookshelf.mjs week | bear/shelf-week.test.tsx、core/shelf-week/view.test.ts | v0.20.0 |
| 卡片块（总卡数 / 待同步） | 面板小块看卡片概况 | bear/control-panel-blocks.tsx | cards.stats | skills/wiki-save/flashcards.mjs stats | bear/control-panel.test.tsx | v0.12.0 |
| 状态行（课 / 读 / 卡 / Anki / 核实 一行） | 面板顶部一行总览 | bear/control-panel-blocks.tsx | cycle.day、shelf.today、cards.stats | — | bear/control-panel.test.tsx | v0.12.0（v3 版 v0.14.0） |
| 本周 / 本月块（计划本内嵌） | 面板中看周格、月格 | bear/planbook.tsx；core/board/planbook.ts、planbook-items.ts | cycle.month、cycle.day | skills/cycle-plan/cycle.mjs | bear/planbook.test.tsx、core/board/planbook.test.ts | v0.12.0 |
| 总进度块（科目分组 + 周期进度） | 面板底部看全部课程进度 | bear/progress-panel.tsx、progress-groups.tsx、plan-progress.tsx；core/board/progress-groups.ts | cycle.overview、subjects.list | skills/cycle-plan/subjects.mjs、cycle.mjs overview | bear/progress-panel.test.tsx、core/board/progress-groups.test.ts | v0.2.0 |

## 今天 / 本周 / 月（计划本）

| 功能 | 用户怎么用 | 界面代码 | 数据 / 消息 | 脚本 / 技能 | 测试 | 首次出现 |
|---|---|---|---|---|---|---|
| 今天面板（接着上次、今天计划、明天、到期阅读、待同步卡片） | 左侧栏「今天」整页看当天 | bear/today-panel.tsx、cycle-today.tsx；core/board/cycle-today.ts、reading-due.ts、core/today.ts | cycle.day、reading.today、reading.stats、cards.stats | skills/cycle-plan/cycle.mjs day、skills/reading/reading-queue.mjs | bear/today-panel.test.tsx、core/board/cycle-today.test.ts、core/today.test.ts | v0.2.0 |
| 计划本 日 / 周 / 月 三视图（点格子看当天、回到今天、打印） | 总控面板或整页切换三种粒度 | bear/planbook.tsx；core/board/planbook.ts、planbook-nav.ts、planbook-range.ts | cycle.day、cycle.month | skills/cycle-plan/cycle.mjs | bear/planbook.test.tsx、core/board/planbook-nav.test.ts | v0.13.0（面板内嵌 v0.12.0） |
| 「本周目标 / 本周复盘」位 | 周视图上下两个槽位，写进周期页 | bear/planbook.tsx；core/strings.ts | cycle.month | skills/cycle-plan | core/strings.planbook.test.ts | v0.13.0 |
| 排期改动黄点标记（计划本内） | 格子上黄点标出被改过的安排 | bear/planbook.tsx、changes-banner.tsx；core/board/plan-diff.ts | plan.undoable | skills/course/plan-undo.mjs | core/board/plan-diff.test.ts | v0.13.0 |
| 总进度页（科目分组 + 周期进度 + 「＋开一门课」表单） | 左侧栏「总进度」，底部开新课 | bear/progress-panel.tsx、plan-top.tsx、plan-progress.tsx；core/board/open-courses.ts | cycle.overview、subjects.list、courses.list | skills/cycle-plan/subjects.mjs、skills/course | bear/progress-panel.test.tsx、core/board/open-courses.test.ts | v0.2.0 |

## 课程会话（开课、上课、收课）

| 功能 | 用户怎么用 | 界面代码 | 数据 / 消息 | 脚本 / 技能 | 测试 | 首次出现 |
|---|---|---|---|---|---|---|
| 开课（「开课 →」「接着上次」「开今天的课」） | 今日卡 / 今天 / 总进度点按钮，或直接说 | core/board/opening-action.ts、course-claim.ts、use-course-sessions.ts | courses.list、cycle.day | skills/course、skills/cycle-plan | core/board/opening-action.test.ts、core/board/course-claim.test.ts、use-course-sessions.test.tsx | v0.2.0 |
| 讲课（诊断、计划、推导、检验 + 检查理解题 + 字符图） | 课程会话里跟学根学 | bear/slots.tsx | — | skills/teach、skills/diagram（diagram-check.mjs） | core/chat/use-exercise-actions.test.tsx、skills/diagram/diagram-check.test.mjs | v0.2.0 |
| 收课（stage → check → commit 原子事务、截图、概念页、领域小结） | 点「收课」或说「今天学到这里」 | core/chat/lesson-actions.ts；agent/tools/course-close-tool.ts | course_close 工具 | skills/course/course-close.mjs（stage/add/check/commit/snapshot/after-read/archive）、skills/wiki-save | agent/tools/course-close-tool.test.ts、skills/course/course-close.test.mjs | v0.8.0 |
| 撤销收课 | 收课后点「撤销收课」或对学根说 | core/chat/lesson-actions.ts | course_close 工具 | skills/course/course-close.mjs undo / abort / recover | skills/course/course-close.test.mjs | v0.11.0（按钮 v0.6.0） |
| 改计划 / 顺延（「挪到别的日子」「往后排」） | 上课行 ⋯ 菜单或对总控 / 课程会话说 | bear/lesson-menu.tsx；agent/tools/course-plan-tool.ts | course_plan 工具 | skills/course/course-close.mjs plan / shift、course-schedule.mjs | agent/tools/course-plan-tool.test.ts、skills/course/course-schedule.test.mjs | v0.2.0（顺延 v0.8.0） |
| 停用 / 恢复课程 | 课程⋯菜单「停用这门课」；设置里恢复 | bear/course-stop.tsx；core/course-stop/ | course.stop、course.resume | skills/course/course-stop.mjs | bear/course-stop.test.tsx、core/course-stop/view.test.ts | v0.19.0 |
| 讲解偏好（「以后讲 X 都…」自动记录，设置里看 / 删） | 对学根说一句即记下；技能与设置里管理 | bear/prefs-block.tsx；core/prefs/ | prefs.list、prefs.remove | skills/course/subject-prefs.mjs | core/prefs/prefs-view.test.ts、skills/course/subject-prefs.test.mjs | v0.19.0（记录功能 v0.11.0） |
| 周核实（周五收课核本周） | 周五今日卡核实行 → 开核实会话 | bear/control-card.tsx | cycle.day | skills/course | bear/control-card.test.tsx | v0.2.1 |
| 排课（「排课 · 科目」表单，把资料排进周期课表） | 总进度页资料行点「排课」，确认排法 | bear/progress-panel.tsx、plan-progress.tsx；core/board/plan-view.ts、course-prompts.ts | subjects.list、cycle.day | skills/course/course-schedule.mjs、skills/cycle-plan | bear/plan-progress.test.tsx、skills/course/course-schedule.full.test.mjs | v0.2.1 |

## 书房

| 功能 | 用户怎么用 | 界面代码 | 数据 / 消息 | 脚本 / 技能 | 测试 | 首次出现 |
|---|---|---|---|---|---|---|
| 书房页（在读进度、下一段、核心页已读、摘录与做卡） | 左侧栏「书房」整页 | bear/reading-panel.tsx、reading-row.tsx；core/board/shelf-view.ts | shelf.list | skills/reading/bookshelf.mjs list | bear/reading-panel.test.tsx、core/board/shelf-view.test.ts | v0.7.0 |
| 「打开书房 →」对话框（计划内 / 导读 / 排队 / 计划外） | 总控书房块点按钮 | bear/control-shelf.tsx | shelf.list | skills/reading/bookshelf.mjs | bear/control-shelf.test.tsx | v0.15.0 |
| 加一本书 + 草稿卡 | 书房块「加一本书」；草稿卡选读法或丢弃 | bear/control-shelf.tsx、draft-card.tsx；core/shelf-draft/ | shelf.drafts、shelf.draftAccept、shelf.draftDrop | skills/reading/bookshelf.mjs add / draft | bear/draft-card.test.tsx、core/shelf-draft/view.test.ts | v0.20.0 |
| 整本进度表（主课讲 / 课后读 / 自读 / 导读 三行对照 + 逐节表） | 书房页看整本书三轨进度 | bear/shelf-overview.tsx；core/shelf-overview/ | shelf.overview | skills/reading/shelf-overview.mjs | bear/shelf-overview.test.tsx、core/shelf-overview/view.test.ts | v0.20.0 |
| 「这周每天读多少页」 | 书房页底部七柱图 | bear/shelf-week.tsx；core/shelf-week/ | shelf.week | skills/reading/bookshelf.mjs week | bear/shelf-week.test.tsx | v0.20.0 |
| 暂停 / 恢复 / 设目标日期 / 改读法 | 书房块⋯菜单或对总控说 | bear/control-shelf.tsx | 提示词 | skills/reading/bookshelf.mjs pause / resume / target | skills/reading/bookshelf.test.mjs | v0.12.0（改读法菜单 v0.20.0） |
| 导读（一本书的导读课，slot=guided） | 导读会话里按导读节奏学 | bear/reading-panel.tsx | shelf.today | skills/reading/shelf-guided.mjs | skills/reading/shelf-guided.test.mjs | v0.15.0 |
| 课后读（书页 ## 课后读 行 + 今日卡勾） | 收课后生成的课后读段落，读完打勾 | bear/control-card.tsx | shelf.afterDone | skills/reading/shelf-after.mjs、bookshelf.mjs after | main/data/handler.after-done.test.ts、skills/reading/shelf-after.test.mjs | v0.15.0（讲后读 v0.3.0） |
| 摘几句 → 做成卡 | 摘句存进摘录页；「把 N 句做成卡」发总控起草 | bear/control-card.tsx、control-shelf.tsx | shelf.extract（shelf.card 未接界面，见末节） | skills/reading/bookshelf.mjs extract / card、skills/wiki-save/flashcards.mjs add | skills/reading/bookshelf.test.mjs | v0.7.0 |
| 阅读队列（文章 / 论文渐进阅读：加入阅读、今天读什么、复盘） | 说「把这篇加入阅读」；今天面板看到期项 | bear/today-panel.tsx；core/board/reading-due.ts、use-reading.ts | reading.add、reading.queue、reading.sources、reading.today、reading.stats、reading.review | skills/reading/reading-queue.mjs | main/data/sources.test.ts、core/board/use-reading.test.ts、skills/reading/reading-queue.test.mjs | v0.2.0 |

## 领域

| 功能 | 用户怎么用 | 界面代码 | 数据 / 消息 | 脚本 / 技能 | 测试 | 首次出现 |
|---|---|---|---|---|---|---|
| 领域页（词表、领域小结、概念页中栏） | 总控领域行点科目 chip 进页 | bear/domain-panel.tsx、domain-strip.tsx；core/board/domain.ts、domain-slot.tsx | domain.subjects、domain.glossary、wiki.read；页签 kind `page` / `term` | skills/domain/domain.mjs | bear/domain-panel.test.tsx、core/board/domain.test.ts | v0.14.0 |
| 领域问答会话（只读 domain 角色，开页即可聊） | 领域页右栏直接问「X 是什么来着」 | core/board/domain-slot.tsx、use-domain-session.ts | 会话消息 | skills/domain；agent/guard/roles.ts（domain 只读） | core/board/use-domain-session.test.tsx | v0.14.0（免点发送 v0.20.0） |
| 术语 / 回想（新词进领域「新 N」，开课前回想） | 领域行新词徽标、今日卡回想块 | bear/domain-strip.tsx、recall-block.tsx；core/board/terms.ts、recall.ts | terms.list、wiki.read | skills/course/course-terms.mjs、skills/domain | core/board/terms.test.ts、core/board/recall.test.ts | v0.13.0（并入领域 v0.20.0） |

## Anki 与卡片

| 功能 | 用户怎么用 | 界面代码 | 数据 / 消息 | 脚本 / 技能 | 测试 | 首次出现 |
|---|---|---|---|---|---|---|
| 卡片面板（总卡数 / 待同步 / 牌组 / Anki 状态 / 今日已复习） | 左侧栏「卡片」整页 | bear/cards-panel.tsx；core/board/use-cards.ts | cards.stats、anki.status | skills/wiki-save/flashcards.mjs stats、main/data/anki.ts（AnkiConnect） | bear/cards-panel.test.tsx、main/data/anki.test.ts | v0.2.0 |
| 新卡片（正面 / 背面 / 牌组 弹框） | 总控卡片块或卡片面板「新卡片」 | bear/cards-panel.tsx、control-panel-blocks.tsx | cards.add | skills/wiki-save/flashcards.mjs add | main/data/handler.test.ts、skills/wiki-save/flashcards.test.mjs | v0.12.0 |
| 同步到 Anki（收课 / 制卡顺带 push） | 收课或制卡流程自动把待同步卡推给 AnkiConnect | —（无独立按钮） | cards.sync（通道存在，渲染层未调用，见末节） | skills/wiki-save/anki-sync.mjs push | main/data/handler.cards-sync.test.ts、skills/wiki-save/anki-sync.test.mjs | v0.8.0 |
| 制卡（「制卡」按钮 / 摘录做成卡） | 上课按钮「制卡」或书房「把 N 句做成卡」 | core/chat/lesson-actions.ts、bear/control-shelf.tsx | 提示词 | skills/wiki-save、skills/reading | core/chat/lesson-actions.test.ts | v0.6.0 |

## 日历

| 功能 | 用户怎么用 | 界面代码 | 数据 / 消息 | 脚本 / 技能 | 测试 | 首次出现 |
|---|---|---|---|---|---|---|
| 日历面板（月格、点日看详情、「这天的会话」） | 左侧栏「日历」，点某天看记录 | bear/calendar-panel.tsx；core/board/use-calendar.ts、calendar-log.ts | calendar.month、sessions.list | skills/calendar/calendar.mjs month / get | bear/calendar-panel.test.tsx、core/board/use-calendar.test.ts | v0.2.0（「这天的会话」v0.6.0） |
| 写 / 改某天笔记（双击日格；或对学根说「11 月 5 日记一下…」） | 日格双击编辑 | bear/day-editor.tsx；agent/tools/calendar-write-tool.ts | calendar.write；calendar_write 工具 | skills/calendar/calendar.mjs write | bear/calendar-panel.test.tsx、agent/tools/calendar-write-tool.test.ts | v0.2.0（calendar_write 工具 v0.8.0） |

## 技能与设置

| 功能 | 用户怎么用 | 界面代码 | 数据 / 消息 | 脚本 / 技能 | 测试 | 首次出现 |
|---|---|---|---|---|---|---|
| 技能面板（开关、一句话说明、安装、审核、丢弃） | 左侧栏「技能」管理 10 个技能 | bear/skills-panel.tsx；core/board/use-skills-panel.ts、skills-description.ts | skills.list、skills.setEnabled、skills.fetch、skills.review、skills.discard | main/data/skills.ts；各 skills/*/SKILL.md | bear/skills-panel.test.tsx、main/data/skills.test.ts | v0.2.0 |
| 讲解偏好块（查看 / 删除） | 技能与设置里看每条偏好，可删 | bear/prefs-block.tsx；core/prefs/ | prefs.list、prefs.remove | skills/course/subject-prefs.mjs | core/prefs/prefs-view.test.ts | v0.19.0 |
| 库检查（跑检查 + 上次时间 + 问题列表） | 技能与设置里点「检查」 | bear/check-block.tsx；core/check/ | check.run、check.last | skills/wiki-save/vault-lint.mjs、skills/course/course-state.mjs verify | main/data/check.test.ts、core/check/check-view.test.ts | v0.18.0 |
| 外观 / 字体 / 字号 / 专注模式 | 菜单里切换皮肤、字号、专注 | bear/menu.tsx；core/settings/ | 本地设置 | — | core/settings/use-settings.test.ts | v0.2.0 |
| 「今天学过」开关 | 设置里关掉今日卡那行 | bear/menu.tsx；core/settings/ | sessions.studied | — | core/settings/use-settings.test.ts | v0.15.0 |
| 检查更新行（关于块） | 设置里手动点「检查更新」 | core/update/about.ts、use-about.ts | update.check | main/update.ts | core/update/about.test.ts | v0.16.0 |

## 会话与标签页

| 功能 | 用户怎么用 | 界面代码 | 数据 / 消息 | 脚本 / 技能 | 测试 | 首次出现 |
|---|---|---|---|---|---|---|
| 标签页（总控 + 今天开过的课 + ＋新会话；⌃Tab / ⌘0） | 顶部页签切换会话 | bear/session-tabs.tsx、use-tab-shortcuts.ts；core/board/session-tabs.ts | sessions.list | — | core/board/session-tabs.test.ts | v0.13.0 |
| 会话列表（按天分组弹层） | 总控 ▾ / ⋯ 点开看全部会话 | bear/sessions-popover.tsx；core/board/session-list.ts、use-session-list.ts | sessions.list | main/data/sessions.ts | bear/sessions-popover.test.tsx | v0.6.0 |
| 其他位置的会话（别的窗口 / 日子的会话提示） | 会话列表里显示在别处开着的会话 | bear/sessions-popover.tsx；core/other-sessions/ | sessions.others | main/data/sessions.ts | core/other-sessions/view.test.ts、main/data/sessions.test.ts | v0.19.0 |
| 自由会话（＋新会话，free 角色） | ＋页签开不限主题的会话 | bear/session-tabs.tsx | 会话消息 | agent/guard/roles.ts（free 角色） | agent/guard/roles.test.ts | v0.2.0 |
| 旧会话提示（「这是 X 的会话 → 开今天的课」） | 打开旧会话出现黄条按钮 | bear/slots.tsx；core/board/session-freshness.ts | — | — | core/board/session-freshness.test.ts | v0.4.0 |

## 更新与安装

| 功能 | 用户怎么用 | 界面代码 | 数据 / 消息 | 脚本 / 技能 | 测试 | 首次出现 |
|---|---|---|---|---|---|---|
| 更新条（看看改了什么 / 稍后 / 更新并重启 / 立即重启） | 顶部蓝条操作更新 | bear/update-bar.tsx；core/update/use-update.ts | update.check、update.download、update.install | main/update.ts | bear/update-bar.test.tsx、shared/update.test.ts | v0.2.0 |
| 打包发布（npm run dist、CI 绿才发版） | 开发者跑发布流程 | — | — | scripts/ci-green.mjs、docs/desktop/RELEASE.md | — | v0.2.0 |

## 库与命令行脚本（无界面）

| 功能 | 用户怎么用 | 界面代码 | 数据 / 消息 | 脚本 / 技能 | 测试 | 首次出现 |
|---|---|---|---|---|---|---|
| `xuegen` CLI（开始 / -c / -r / -p / mcp / login / --version） | 终端敲 `xuegen` | — | — | bin/xuegen.mjs | — | 0.1.0 |
| 数据根接线（指向 Wiki 库） | 一次性配置 | — | — | bin/xuegen-data-root.mjs | scripts/xuegen-data-root.test.mjs | v0.8.0 |
| 课程状态文件（wiki/courses/*.md 只读锁、list、verify） | 界面只读展示；脚本维护 | — | courses.list、check.run | skills/course/course-state.mjs | skills/course/course-state.full.test.mjs | 0.1.0 |
| 课程看板渲染（wiki/_generated/courses.md/.html） | 收课自动刷新；也可说「看下看板」 | — | — | skills/course/render-board.mjs、render-snapshot.mjs；skills/course-board | skills/course/render-board.test.mjs | v0.2.0 |
| 库 lint 与改名（结构检查、新旧布局都认） | 设置里「库检查」；命令行也可跑 | bear/check-block.tsx | check.run、check.last | skills/wiki-save/vault-lint.mjs、rename-vault.mjs | skills/wiki-save/vault-lint.test.mjs、rename-vault.test.mjs | v0.8.0 |
| 库的改动记录（谁改了什么，可撤销） | 暂无界面入口（见末节） | — | history.list、history.undo | skills/course/history.mjs | main/data/history.test.ts、skills/course/history.test.mjs | v0.19.1 |
| 领域数据（词表、领域小结、概念页列表） | 领域页展示 | bear/domain-panel.tsx | domain.subjects、domain.glossary | skills/domain/domain.mjs | skills/domain/domain.test.mjs | v0.14.0 |
| 文章知识架构（学习内容抽象成文章骨架） | 对学根说「整理成文章架构」 | — | — | skills/article | — | — |
| 会话角色与写权限守卫（control / course / domain / free + 沙盒 + 审计） | 无界面：不同角色能写的范围不同 | — | 工具调用拦截 | agent/guard/roles.ts、session-role.ts、bash.ts、agent/sandbox/ | agent/guard/roles.test.ts、agent/sandbox/runner.test.ts | v0.8.0 |
| Agent 工具（course_close / course_plan / calendar_write / cycle_open） | 会话内学根调用，受限角色 | — | 工具消息 | agent/tools/course-close-tool.ts、course-plan-tool.ts、calendar-write-tool.ts、cycle-open-tool.ts | agent/tools/course-close-tool.test.ts | v0.8.0 |
| 数据通道本体（kind → 脚本分派、运行时校验） | 渲染层统一经它取数 | — | 全部 kind | main/data/handler.ts、shared/data-protocol.ts | main/data/handler.test.ts、shared/data-protocol.test.ts | v0.2.0 |

## 没归进任何功能的

data-protocol 里有、但渲染层没有任何调用的 `kind`；以及脚本里有、但没有界面入口的命令。

**数据种类（kind）：**

| kind | 现状 |
|---|---|
| `cards.sync` | 通道存在且 main 端有实现（`main/data/handler.ts` → `skills/wiki-save/anki-sync.mjs push`，有 `main/data/handler.cards-sync.test.ts`），但渲染层无一处调用——同步实际由收课 / 制卡提示词驱动学根跑脚本完成。疑似死通道或漏接按钮。 |
| `history.list` | v0.19.1 引入，CHANGELOG 注明「backend only, no UI」。`main/data/history.ts` + `skills/course/history.mjs` 已实现，无渲染层调用。 |
| `history.undo` | 同上，撤销库改动的通道无界面。 |
| `shelf.card` | 通道与脚本（`bookshelf.mjs card`）都在，但「把 N 句做成卡」按钮是发提示词给总控跑脚本，不直接调此 kind。 |

**脚本 / 技能命令（无界面入口，只能对学根说或手跑）：**

| 命令 | 说明 |
|---|---|
| `skills/course/history.mjs list / undo` | 对应上面两个 history kind，后端就绪无 UI。 |
| `skills/wiki-save/rename-vault.mjs` | 一次性改名工具（旧库布局 → 新布局），无界面入口。 |
| `skills/reading/bookshelf.mjs index / plan / check / target` | 重建索引、排程、校验、设目标日期：只对学根说才触发，无按钮。 |
| `skills/course/course-close.mjs after-read / archive / recover / schedule / snapshot` | 收课事务内部的子命令，由 `course_close` 工具串起，无单独入口。 |
| `skills/wiki-save/flashcards.mjs stats` | 被 `cards.stats` kind 包了一层进界面；脚本本身无独立命令行入口需求。 |
| `scripts/ci-green.mjs`、`scripts/lint-wording.mjs`、`scripts/lint-skills.mjs`、`scripts/feature-steps.mjs` | 开发 / 发版守卫脚本，不属于产品功能。 |
