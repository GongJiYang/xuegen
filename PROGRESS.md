# PROGRESS（更新于 2026-11-30，已装 0.19.1；desktop 最新 68fb74b：PR #45 书房进度表界面 11-30 合并）

## ▶ 下一步（新会话直接从这里开始）
11-28 用户定：**书房优先**。PR #42（#40 跨月课后读）、PR #44（#43 `shelf.overview`）11-30 已合并，issue 已关。顺序：
1. ✅ 书房进度表界面（PR #45，11-30 合并；设计稿 `mockups/shelf-overview-1130.html` 方案 B）。`/tmp/xg-shelf` 已删。
2. 书房**排书重设计**（11-16 定：每天总量上限、AI 按目录排节奏、任何书可陪读、PDF 默认复制进 `raw/books/`、加书预览大白话 + 显示每天总量、旧加书表单「建一门带读课」要改）：11-30 出稿 `mockups/shelf-pacing-1130.html`，**11-30 用户批准**（一段 ≤ 20 页、每天合计 ≤ 30 页；课后读不算；导读不受 20 页限；不加默认陪读开关；计划内 / 计划外改成排队列表）。分 7 批，见 `docs/desktop/batch-shelf-pacing-0-plan.md`：B1–B3 Devin（脚本、草稿、数据），B4 Claude（技能与提示），B5–B7 DeepSeek（界面）。下一步写 B1 单。
3. 之后 #41（`cycle.mjs --today` 内存顺延投影；单 `docs/platform/batch-rest-2-cycle-project.md`，issue 已开，没贴 agent-ready）→ 给 #35 贴回 agent-ready → #38。

## 11-27～11-28 休息后复学（用户 11-19～11-26 休息一周）
- 审核结论：没学的课开课时整体顺延，不砍课；书房 / 导读没读自动往后挪；Anki 只一行到期数。查出 2 个问题 → #40（跨月丢课后读）、#41（开课前进度 / 周表 / 月表按旧日期）。
- 用户定（已存记忆 `xuegen-afterread-accumulate`）：**没读的课后读一直累计在今日卡上**，不过期、不自动清；开课回忆题**不因间隔长而加长**（用户自己做 Anki）。
- 用户 11-28 13:00–13:01 在总控做了「顺延」两门课：离散 D5 → 11-30（先补 11-18 跳过的「全称肯定前件式推理」题和「仍待验证」），CTM D4 → 12-01；C1 实际结束约 2027-01-05，后面周期整体后移约 12 天。
- 批准的复学安排：11-27 清 Anki 20 张；11-28 读 Epp §3.3–3.4、CTM §3.1–3.4 课后读；11-30 开离散；12-01 开 CTM。截至 11-28 Anki 仍没有新复习记录（最后 11-14），8 条课后读都没勾。
- 书房设计稿其实早有：`batch6-shelf.html`（11-15 已批），①–⑤ 已随 v0.15.0 做完，④ 第 7、8 条进度表没做——旧 PROGRESS / ROUTE 写成「未出稿」是错的，11-28 已改正。

## 当前位置
P4 · 设计稿 2/3 已批 + 书房：
- 历史与撤销（`history-1118.html`）：后端 ✅（PR #34）；界面 core #35 排队（agent-ready 暂时摘掉）；Bear 弹框等 #35 合并后写。
- 「第 n/8 步」（`steps-1118.html`）：纯函数 ✅（PR #36）；接 Bear #38 排队。
- 书房进度表：数据 ✅（PR #44）；界面 ✅（PR #45）。排书重设计未出稿。

## 已完成（最近的在前）
| 批次 | 结果 | 提交 |
|---|---|---|
| 书房进度表界面 | 按书切换（方框）、三行对照（主课讲 / 课后读 / 自读）、逐节表、这本不读；DeepSeek B1–B3 + 返修 r1/r2 | PR #45（11-30 合并） |
| #43 书房进度表数据 | `skills/reading/shelf-overview.mjs overview` + 数据种类 `shelf.overview`（类型 `shared/shelf-overview.ts`）；返修一轮；Claude 真实库复验 | PR #44（11-30 合并） |
| #40 跨月课后读 | 今日卡从 `shelf.list` 补上本月以前没勾的课后读，同课合一行 | PR #42（11-30 合并） |
| v0.19.1 | 滚轮修复、P3 小修、改动记录后端、`core/flow`；全检 + CI 绿；release + notes | 78154d1 |
| P4 纯函数 | `core/flow/`（返修一轮） | 4ee4c8d |
| P4 后端 | 改动记录 `history.mjs`（返修一轮） | 5d621a1 |
| P3 | 状态行键盘真机验过（PR #31） | ceec5f7 |
| v0.19.0 | 讲解偏好、停用 / 恢复、其他位置的会话 | 2fee369 |

## 排队（按顺序；一次派一张）
0. 见上「▶ 下一步」。
1. #35 改动记录 core → #38「第 n/8 步」接 Bear → 写并派改动记录 Bear 弹框。每张 Claude 真机验收（`/tmp/xg-hover/cdp.mjs <port> click|type|key|text|shot`；`wheel.mjs`；`proof -- overflow`）。
2. 阶段 6 剩余：随时能做——深色开关、讲解风格醒目、盯板、`/帮助` 手册、弹框原则、504 提示（等截图）；要用户定——骨架书、英文术语卡；等阶段 5——收课后锁会话、回到那天看学到的、书房会话。P5：4b 多进程、4e 领域按日期总结。见 `docs/platform/ROUTE-1109.md`。
3. 小记：课程会话开头模型会说一句英文，以后可在 course 技能里要求全程中文。

## 关键决策
- 分工：后端新功能 Devin（`agent:devin`）；界面 / 测试 / 返修 DeepSeek；Claude 写极细任务单、设计稿、真机验收。界面先出稿给用户批。
- 工厂：issue 带 `agent-ready` + `todo` 才派；返修在 PR 写意见 + 贴 `sortie:fix`（返修前把 issue 的 `agent:devin` 换成 `agent:deepseek`）；Claude 写验收评论转 Ready，用户合并，Claude 关 issue。配置 / 日志 `factory/`；启动 `cd factory && GITHUB_TOKEN=$(gh auth token) nohup sortie WORKFLOW.md >> sortie.log 2>&1 &`（11-28 12:54 起在跑）。
- **工厂踩坑（11-28）**：
  - 贴 / 摘 `agent-ready` 后 GitHub 搜索索引要约 1 分钟才更新，先 `sortie --dry-run` 确认候选再启动。
  - `after_run` 钩子可能推了分支却没建 PR（#43）：手动 `gh pr create --draft --base desktop --head sortie/<n>`；**这种手建 PR 上的 `sortie:fix` Sortie 不接**（#44 等了 4 小时）→ 直接 `pi` 派 DeepSeek，在 `factory/workspaces/<n>` 里跑，任务单末尾写清提交、推送、`gh pr comment`。
  - DeepSeek（`pi -p`）可能改完文件后卡住不退出：看门狗按「文件 / 输出 15 分钟没变化」判断，不按 sortie.log（`CI passing` 一类例行行会不停刷新）；卡住就核对改动、复跑检查，能用就停进程、代为提交推送并在 PR 上写明。
  - 看门狗只匹配 `msg="worker exiting"`、`msg="handoff transition`、`level=ERROR`、`msg="budget` 等，别匹配裸词 `budget` / `needs-human`（例行行里有 `budget_exhausted=0`、`status=needs-human-review`，会误报）。
  - 机器负载高时根 `npm test` 要 10 分钟以上，放后台跑。
- max-lines 到顶的文件（`core/strings.ts`、`contract.ts` 568、`App.tsx`、`data-protocol.ts` 543、`handler.ts` 311、`slots.tsx` 391）：新文案放 `core/<模块>/strings.ts`；新类型放 `shared/<模块>.ts`；腾行只许降 baseline（data-protocol 可把两条映射合一行，照 `history.list`）。
- 发版：用户说「发版」；`docs/desktop/RELEASE.md`；`ci-green.mjs` 不绿不发；只 `git add` CHANGELOG 与版本号。
- 测试：`proof -- fixture|start|shot|contrast|eval|overflow|stop`；真模型用 `/tmp/accrel`；真实库要测就 `cp -cR ~/xuegen-data/vault /tmp/vault-xxx`（用完 `chmod -R u+w` 再删，课程页是只读的）；命令前加 `env -u NODE_OPTIONS`。

## 待用户处理（阻塞项）
- 定：Epp 自读要不要暂停（0/81 段，Claude 建议暂停到主课追上）。
- 知悉：真实库工作副本有未提交的卡片页：离散 D5 `420/430/440-*.md`（11-18 23:18）、`programming-paradigms/130-ctm-declarative-iterative-recursive.md`，以及 `wiki/index.md`、`wiki/log.md` 的改动；没动，等 11-30 开离散时一起处理。
- 定：新设计稿 `history-1118.html` / `steps-1118.html` 要不要提交进仓库（现只在本地；仓库公开）。
- 定：重试失败后，前一次失败下面的「重试 · 详情」要不要收起。
- 真实库卡片 `110-predicates-quantifiers` 与概念页 `410-…` 不同名，改名要动上锁课程页，待同意。

## 不要碰
- 真实 `~/.xuegen`、库 `~/xuegen-data/vault`（jj，私有远端 `GongJiYang/xuegen-vault`）、会话、主 Anki 收藏集：改动须用户同意并先备份；Anki 只走 AnkiConnect。替换已安装学根前请用户自己退出。
- 旧进度全文：`docs/archive/platform/PROGRESS-to-1117.md`。
