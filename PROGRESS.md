# PROGRESS（更新于 2026-12-01 早，已装 0.19.1；desktop 最新 e712c30：#47 #50 #52 #53 #55 #56 已合并）

## ▶ 下一步（新会话直接从这里开始）
**发版点（用户 11-30 定）**：书房排书重设计做完 → 真机走一遍 → 发 v0.20.0（`docs/desktop/RELEASE.md`；用户说「发版」才发；`ci-green.mjs` 不绿不发）。
设计稿 `docs/desktop/mockups/shelf-pacing-1130.html`（11-30 批准），任务单都在 `docs/desktop/batch-shelf-pacing-*.md`（gitignored）。
- **12-01 已做完（未提交，工作区里）**：B6a、B6b、B6c、B7；真机走一遍（真模型，测试根 `/tmp/xg-pace`）：加书 → 卡 → 照这样排 → 进书房、小柱更新 → 改读法（导读、周一三）全通。返修 B6d（分段表不折行，DeepSeek 卡住、Claude 停进程复验）、B8（动态卡摘要取最后一句、小柱颜色按开读先后、改读法别猜日子、分段表写短）都已验收。
- **#57 → PR #58 已合并**（12-01，本地已快进）：Claude 在 `/tmp/xg-pace` 复验过（照这样排后科目页 ◌ → ○ 已排期，已登记没排里消失）。
4. 发版：**用户 12-01 定领域合并做完就直接发 v0.20.0**（含提交）→ 全检 + 发版。
4b. **术语并进领域**（设计稿 `docs/desktop/mockups/domain-merge-1201.html`，12-01 批；③ 领域小结：要，收课时顺手写）：
   - #59 → PR #60（Devin）：`domain.mjs subjects` 带 `latest`；已合并（本地已快进并与 B1 的测试改动合好，tsc + 38 条测试过）。
   - #61 → PR #62 已合并：收课校验允许改「## 领域小结」（≤ 20 行）+ course 技能第 8 步写小结。
   - 领域 B1（DeepSeek，未提交）：打开领域不发话，第一问带标记、显示原话。真机验过：打开不发话 ✓、气泡原话 ✓；**出过一次问错科目**（在离散数学里问，标记成了 programming-paradigms，复现两次都正常，原因未查明）。
   - 12-01 讨论定：概念页够用（今日要点框不另存）；不补写旧小结；「新 N」标 7 天内；问答范围放宽（原书页、跨科目、库外可答但开头标明，不翻会话）→ #63（Devin，技能文字）。
   - B2（DeepSeek，单 `docs/desktop/batch-domain-merge-b2-bear.md`）在做：去术语块、新 N、词下一行定义、最新组标新、标签页「领域 · X」、问错科目的竞态测试：去掉总控术语块、领域按钮「新 N」、标签页显示「领域 · X」（现在新开的显示「自由提问」）、领域会话聊天栏空提示、词下一行定义、最新一组标「新」。
5. **发版后（用户 12-01 定的优先级）**：① understand-anything（插件在 `~/.claude/plugins/cache/understand-anything/understand-anything/2.9.7`）给项目建知识图谱 + 写项目 GitHub wiki（覆盖所有功能），**都交 DeepSeek**；② 「适配任何计划」：需新界面，Claude 设计（先问用户范围，之前没找到记录）。再往后才是原来的：#41（`cycle.mjs --today` 内存顺延投影；单 `docs/platform/batch-rest-2-cycle-project.md`）→ 给 #35 贴回 agent-ready → #38。

## 11-30 做完的（书房）
- 书房进度表界面（PR #45）：三行对照 + 方框按书切换 + 逐节表。
- 排书重设计：B1 脚本 `pace: segments` / `days` / `week` / `check`（#47）；B2 草稿 `draft list|check|accept|drop`（#50，Devin 服务断连一次，原 #48 重开为 #49）；B2b 每种排法带 `rows`（#55）；B3 桌面数据 `shelf.week / shelf.drafts / shelf.draftAccept / shelf.draftDrop`（#53）；B4 前半 reading 技能新规矩（#52）；B5 书房块「这周每天读多少页」7 根小柱（#56，颜色 `--series-1..4`）。
- 真实库现状：周二 43 页、周四 37 页超过 30 页（数据结构导读一节 28–34 页；用户定导读不受 20 页限，不改）。
- 待以后：超上限的橙色数字和数据结构那本柱子的黄橙色有点像（小单再说）。`ROUTE-1109.md` 11-17 那 19 行误随 #45 提交了，用户说留着。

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
- 书房进度表 ✅（PR #44、#45）。排书重设计：B1–B5 ✅，剩 B6a / B6b / B7 + 真机走一遍，然后发版。

## 已完成（最近的在前）
| 批次 | 结果 | 提交 |
|---|---|---|
| 排书重设计 B1–B5 | 脚本 pace/days/week/check、草稿 draft、桌面数据、技能新规矩、每天页数小柱 | PR #47 #50 #52 #53 #55 #56（11-30 合并） |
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
  - **（11-30）Devin 服务断连**（`session/prompt error -32010 … cognition unavailable`）会连错 5 次、用完 `max_sessions: 5` 就不再派（`effort budget exhausted`）：先试 `devin -p "reply with OK only" < /dev/null` 确认恢复，再关掉旧 issue、用同一份单重开一个（DB 里的次数清不掉）。
  - **看门狗写法**：日志行是 `msg=… issue_id=…`（msg 在前），不要按「issue 号在前」匹配；用 `msg="issue dispatched|msg="worker exiting|msg="handoff transition|msg="budget|level=(WARN|ERROR)`；管道里别接 `cut`（会缓冲，事件发不出来），每级 grep 都加 `--line-buffered`；macOS `find -newermt "-20 seconds"` 不认，用 `stat -f %m` 比较最新修改时间。
  - Sortie 在 `/Users/gjy/pi-learning/factory`（不在 xuegen 里）；11-30 15:19 起在跑。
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
