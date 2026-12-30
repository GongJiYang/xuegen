# 收课/计划事务（course-close.mjs）

写库不直接改：先在 `<工作区>/.close/<slug>-<YYYYMMDD-HHMMSS>/` 暂存镜像里改，校验通过后一次原子提交。暂存分两种（`manifest.kind`）：`close`（默认，课程会话收课，旧 manifest 没有 kind 一律算它）与 `plan`（总控 `course_plan` 建课/改计划）。两个工具是两道按角色开的门，后面是同一台事务机。

## 命令

```sh
node course-close.mjs stage   <库> <slug> --workspace <工作区> [--kind plan] [--new --subject <科目id>] [--record YYYY-MM-DD-NN] [--today YYYY-MM-DD] [--json]
node course-close.mjs archive <暂存目录> [--keep N] [--json]
node course-close.mjs add     <暂存目录> <库内相对路径> [--json]
node course-close.mjs check   <暂存目录> [--json]
node course-close.mjs commit  <暂存目录> [--label 收课|存档点|偏好] [--json]
node course-close.mjs abort   <暂存目录>
node course-close.mjs schedule <暂存目录> --lessons <课次清单> [--start --end --rest --days --extra --reviews] [--json]
node course-close.mjs brief   <库> <slug> --workspace <工作区> [--today YYYY-MM-DD] [--lesson <id>] [--json]
node course-close.mjs shift   <库> <slug> --workspace <工作区> [--today YYYY-MM-DD] [--end YYYY-MM-DD] [--json]
node course-close.mjs end     <库> <slug> --workspace <工作区> [--today YYYY-MM-DD] [--time HH:MM] [--lesson <id>] [--json]
node course-close.mjs finish  <库> <slug> --workspace <工作区> --lesson <课次> [--unanswered] [--left <没讲的小节>] [--today YYYY-MM-DD] [--time HH:MM] [--json]
node course-close.mjs feedback <库> <slug> --workspace <工作区> --record <YYYY-MM-DD-NN> --amount <偏少|刚好|偏多> --level <轻松|正好|吃力> [--json]
node course-close.mjs unfinish <库> <slug> --workspace <工作区> --record <YYYY-MM-DD-NN> [--json]
node course-close.mjs undo    <库> <slug> --workspace <工作区> [--json]
node course-close.mjs recover <库> --workspace <工作区> [--json]
node course-close.mjs snapshot <暂存目录> <报告相对路径> <PNG相对路径> [--json]
```

- `compare-finish`：只读比较旧的「下课」和新的「学完了」写库结果，`node compare-finish.mjs <点之前的库> <走旧的以后的库> <走新的以后的库> --slug <slug> --lesson <课次> [--other-content] [--json]`，逐项比，只有列在清单里的有意不同算通过；两边讲的内容本来就不一样时加 `--other-content`（知识点页、索引和日志、AI 写的节放宽比法）。
- `stage`：收课暂存（`--json`）另返回 `brief`：今天这节 `lesson`、下一节 `next`、本周 `week`、周期第几周 `cycleWeek`、新记录标题 `recordId`、`records.archiveAfterThis`（这次收完要不要归档）、课后读候选 `afterRead.sections`（主课才有；这节各小节页码范围，收课只写今天讲到的页、日期今天）、概念目录 `concepts`（已有哪些页）。收课直接用它，不再自己翻课程页、周期页或别的课去推算；`brief` 为 null（`briefError`）时才自己读。可选 `--today`。建暂存目录，按库内相对路径写时复制课程页、`wiki/index.md`、`wiki/log.md`、当月 records（存在才复制）；写 `manifest.json` 记基线 sha256。同一门课有未提交暂存时拒绝（slug 前缀相同的别门课不算）。`--kind plan` 开计划暂存：复制范围同上，外加科目页 `wiki/subjects/<科目>.md`（存在才复制）。`--new`（只能和 `--kind plan` 一起用）开新建课程暂存：课程页必须不存在（存在报「这门课已存在」），暂存里不放课程页，只复制 `index.md`、`log.md` 与科目页；`--subject` 必填（小写字母/数字/连字符）。`--record <YYYY-MM-DD-NN>`（只能和 `--kind close` 一起用）补写画布上「学完了」写下的那条「小结待写」骨架：在课程页或已归档的 records 里找到这条（找不到、或标题已经不是「小结待写」就报错，暂存不留下；找到归档里的会把那份 records 一起复制进暂存），把编号记进 `manifest.record`。此时 `brief.lesson` 是这条记录自己讲的那节，清单与课后读候选按它取，`brief.next` 是学完它以后的下一节，`brief.recordId` 就是这条记录的编号，`records.archiveAfterThis` 按不新增记录算，另给 `brief.record: { id, heading, done, unanswered, left }` 说明这条现在写着什么。
- 画布上点「学完了」以后的后台补写（`stage --record`）照 `references/canvas-finish.md` 做。
- `add`：把库里已存在的页（如要补的概念页）复制进暂存并记基线。改已有页之前必须先 add。
- `check`：只校验不写库；`--json` 输出 `{ ok, problems, changes, warnings }`，未通过 exit 1。收课记录要写三句（学到哪、还差什么、下次从哪开始），缺句、超 40 字、开头不对或写了「完成：」又写「没讲完」都会报错。带 `manifest.record` 的暂存多查一条 `finish-record`：和基线比不能多出别的新记录，这条必须已经改成 `（收课：…）`、不再是「小结待写」。提醒不是校验（收课暂存才有）：课程页超过 200 行（`## 课后读` 不算）只提醒、不拦，照常提交；旧记录归档过就不用再处理，不要为了凑行数删内容。
- `commit`：再校验 → 写提交日志 → 逐文件「临时文件 → fsync → rename」→ 上锁 → `jj commit`（库在 jj 下时，只提交本次写入的文件）。提交前自动重画课程看板（Markdown + 网页）并一起提交；看板失败只报告，不影响收课。存档点用 `--label 存档点`，jj 记「存档点 <slug> <日期>」，`undo` 不会撤它；只记讲解偏好用 `--label 偏好`（收课暂存可 `add` 本科目页，但只许改 `## 讲解偏好` 一节、不超过 15 行），jj 记「偏好 <slug> <日期>」，`undo` 也不撤它；不填 `--label` 就是「收课」。计划暂存的 commit 一律记「计划 <slug> <日期>」，不接受 `--label`。
- `abort`：删整个暂存目录，库不动；已提交的暂存不能 abort。
- `schedule`：只允许 `kind: plan` 的暂存。在暂存里的课程页副本上跑 `course-schedule.mjs plan … --write`（沙盒外 Node 子进程），`--lessons` 给相对路径时按暂存目录解析。脚本报错（如课次多于上课日，给出建议截止日期）原样返回，暂存不动。排期完照常 `check` / `commit`。
- `undo`：jj 把最近一次「收课 <slug>」提交改过的文件恢复到提交前，再提交「撤销收课」；那次新建的归档文件 `records/YYYY-MM.md` 会一起撤掉（记录已回到课程页，不留重复）；那次新建的页面（卡片页、概念页）保留不删，在输出里列出，问用户后再删。
- `archive`：收课暂存里 Learning Record 超过 2 条（`--keep`）时，把更早的整条原样挪进 `wiki/courses/<slug>/records/YYYY-MM.md`（按记录日期的月份；暂存里没有就从库里复制进来或新建），并在节首写好「- 归档：…· 完成：…」行（完成 id 由脚本从归档全文汇总、去重）。记录里的「完成：」行只写在行首、单独一行。不要手写脚本搬记录、不要手改归档行。
- `brief`：开课取信息，只读（不建暂存、不提交、不改任何文件）。`--json` 返回 `{ brief, briefError? }`，与 `shift` 返回的 brief 同形；`--lesson <id>` 点名那节作为 `brief.lesson`，讲课清单与课后读候选按它取；编号不存在报错并列出还没学的编号，已学过的也允许（`brief.lesson.done: true`）。
- `shift`：只在用户明确说要把没学的往后推时用。stage 课程页 → 在暂存副本上跑顺延（算法同 `course-schedule.mjs shift`，`--end` 不给就用排期标记里的 `end=`）→ 校验 → 提交，jj 记「顺延 <slug> <日期>」。没有要顺延的就删掉暂存、什么都不提交。校验不过也删掉暂存再报错。
- `end`：写一条下课记录骨架，课次取 `defaultLesson`；写骨架后按收课归档规则把 `Learning Record` 只留最近 2 条（更早的整条原样挪进 `records/YYYY-MM.md` 并写归档行），再照常校验提交；`--lesson <id>` 点名写哪节，编号不存在报错、什么都不写。
- `finish`：画布上点「学完了」时写一条记录骨架并打勾：标题 `（下课：<课次> · 小结待写）`，写 `完成：<课次>`；带 `--unanswered` 加 `- 作答：没有，还没验证`；带 `--left <没讲的小节>` 则不写 `完成：`，改写 `- 只学了一半：还没讲完 …` 只算学了一半（`--left` 为空或含换行报错）。`--lesson` 必填，编号不在排期表照 `end` 报错，什么都不写。写骨架后同 `end` 归档、校验、提交（jj 记「下课」）；同课已有未提交暂存时不挡 `finish`，也不碰那份暂存（它之后提交会报 `conflict`）。课程页已有同一课次、仍是「小结待写」且带这一课次 `完成：` 的记录时不重复写，返回 `existing: true`（学了一半的骨架不算）。`--json` 返回 `{ ok, slug, record, heading, lesson, done, next, existing, undoable }`。后台补写记录时 `完成：…`、`- 作答：没有，还没验证`、`- 只学了一半：…` 三种行都要原样留着。
- `feedback`：把收起来的卡上选的「今天的量」「难度」直接写进这条学习记录：在课程页或归档里找到 `--record` 那条（找不到报「这条学习记录不在了」，还是「小结待写」报「学习记录还没写好」），写一行 `- 反馈：量 <偏多等> · 难度 <吃力等>`，已有这一行就换掉，没有就加在正文最后、结尾截图（`![[…]]`）之前，别的字不动；内容没变不提交、返回 `changed: false`。`--amount` 只能是偏少、刚好、偏多，`--level` 只能是轻松、正好、吃力。照 `finish` 的办法不挡也不碰同课未提交暂存；提交记「收课」，`unfinish` 会把它一起退掉。`--json` 返回 `{ ok, slug, record, amount, level, changed, undoable }`。
- `unfinish`：按 `--record` 那条记录一次退掉点「学完了」和后台补写的几笔提交（「下课」「收课」里改过这条记录、直到新建它的那一笔），新建的知识点页、截图、讲课原文一并删掉，改过的课程页、归档、`log.md`、`index.md`、领域小结等恢复原样；补写新建的 `flashcards/` 卡片页留着并在 `keptCards` 列出（Anki 里可能已有）。新建那笔不是点「学完了」写的（没有 `完成：`、`- 作答：没有，还没验证`、`- 只学了一半：` 之一）就拒绝，提示用 `undo`；记录不在报「这条记录不在了，可能已经撤销过」；这之后这几笔以外的提交或未提交改动碰过这些文件就拒绝、什么都不动。撤销后重新上锁、重画看板，提交「撤销收课 <slug> <记录日期>」。不删同课未提交暂存（调用方先停掉，之后提交它会报 `conflict`）。`--json` 返回 `{ ok, slug, record, restored, removed, keptCards, jj, board }`。
- `snapshot`：收课第 7 步截图。报告 JSON（`render-snapshot` 的输入）先写进暂存目录，文件名用点开头（如 `.snapshot.json`，点开头文件不进收课清单）；`<PNG相对路径>` 必须是 `wiki/courses/<slug>/snapshots/*.png`。在沙盒外跑 `render-snapshot.mjs`（bash 沙盒里起不了 Chrome），成功输出 `{ snapshot: <PNG相对路径> }`；失败退出非 0、中文报原因，暂存里不留半张图。截图之后照常 `check` / `commit`，PNG 作为新文件随提交进库。
- `recover`：发现残留提交日志就补完；每个命令开头都自动跑一次，可重复跑（已 rename 的跳过）。

## 暂存目录

```
<工作区>/.close/<slug>-<时间戳>/
├── manifest.json            # version、kind（close|plan）、vault、slug、subject、base{路径:sha256}；补写骨架时有 record
├── committed                # 提交成功后写入的空标记
└── wiki/…                   # 按库内相对路径的镜像文件（chmod 0644 可改）
```

镜像里出现符号链接一律拒绝（不跟随），报 `kind: "owner"`。

## 校验规则（check 与 commit 都跑）

1. 归属：路径须是 `wiki/courses/<slug>.md`、`wiki/courses/<slug>/**`、`wiki/index.md`、`wiki/log.md`，或本科目概念/卡片目录（`wiki/knowledge/{concepts,flashcards}/<科目>/`）。计划暂存（`kind: plan`）的归属只有 `wiki/courses/<slug>.md`、`wiki/courses/<slug>/`、`wiki/index.md`、`wiki/log.md`、`wiki/subjects/<科目>.md`——总控不写知识页。带 `..`、绝对路径、大小写变体的写法一律不算本课。
2. 课程页：`course-parse` 能解析且有标记；「完成：」课次都在排期表。
3. 只追加：`log.md` 以基线全文开头；`index.md` 不能删条目和标题，条目后面的说明可以改（日期、课次数写错了就改对）。
4. 冲突：基线文件在库里的 sha256 未变；新文件在库里仍不存在。
5. 概念页：新增的 `concepts/` 下 .md 有 frontmatter 且含 `sources:`。

## 上锁范围

课程页与 `wiki/courses/<slug>/**` 下所有文件 0444，`<slug>/` 及子目录 0555；`wiki/courses/` 本身、别的课、概念页、`index.md`、`log.md` 保持 0644。

## 失败与恢复

- 提交中断（写临时文件后、rename 前后崩溃）：`<工作区>/.close/journal.json` 留下日志，下次运行任何 course-close 命令自动补完，并在 stderr 打「已补完上次中断的收课」。
- `jj commit` 失败：文件已原子落盘，不回滚，结果里记 `jj: "failed: …"`。
- `undo` 的安全闸：这次收课之后同一批文件又被改过（提交或工作副本）就拒绝，什么都不动；先处理那次改动再撤销。
- 对结果不满意：`undo` 走 jj 恢复，库不在 jj 下时不可用。

## 事务机与看板

课程页与概念页的写入由同一台事务机做（课程会话经 `course_close`，总控经 `course_plan`）：校验、冲突检查、原子提交、上锁、jj 记一笔，都在工具里；会话的权限清单不让模型绕过它直接写。这仍不是学习能力认证。AI 与用户同一系统账号，用户解锁后仍能手工改，看板校验只能发现并报告不一致。进度界面有两个派生视图：`wiki/_generated/courses.md`（Obsidian 内看）与 `wiki/_generated/courses.html`（浏览器里看的只读页面）。两者都从同一份 Markdown 生成，不另存状态，也不提供人工修改入口；网页看板的段落顺序即标准计划输出（`PLAN-STANDARD.md`）。
