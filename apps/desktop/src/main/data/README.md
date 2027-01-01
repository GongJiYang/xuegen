# main/data — 知识库数据通道

负责：把渲染进程的数据请求（`shared/data-protocol.ts` 的 `DataRequest`）转成对 skill 脚本、AnkiConnect 与技能目录的调用，返回 `DataResponse`。这里是唯一产生知识库副作用的地方。

- `handler.ts`：按请求种类路由到白名单脚本子命令；`anki.status`、`shelf.pageText` 与技能请求单独处理。
- `handler-skills.ts`：`skills.*` 请求（列表、启用/禁用、抓取、审核、丢弃）与 `SkillError` 转失败响应的处理，由 `handler.ts` 转发进来。
- `book-page.ts`：`shelf.pageText` —— 读课程页找链的书页，再按 `from`/`to` 调 `bookText` 取原书文字（一次最多 10 页）。
- `scripts.ts`：以 `ELECTRON_RUN_AS_NODE=1` 调用 `skills/<name>/*.mjs`，默认 15 秒超时（`cards.sync` 首次全量同步给 120 秒，见 `runScript(..., { timeoutMs })`），把超时/非零退出/非法 JSON 统一转成 `{ok:false}`。
- `vault.ts`：从 `$XUEGEN_HOME/wiki.json` 的 `root` 读取库根（只读）。
- `anki.ts`：只读 AnkiConnect 客户端；动作白名单（`version`/`deckNames`/`getNumCardsReviewedToday`/`findCards`），1.5 秒超时，连不上返回 `{running:false}`；禁止任何写入类 action。
- `skills.ts`：合并内置/个人/待审核技能目录，启用/禁用记在 `desktop.json` 的 `disabledSkills`；`skills.fetch` 只 `git clone` 到 `skills-pending/`（仅 https），不自动启用；启用待审核技能时用 `skills.setEnabled` 把它移动到 `~/.xuegen/skills/`。**新启用/禁用的技能要等下一次会话**（agent 重新加载 resource loader）才对学根生效；`/` 菜单里 `disabledSkills` 的过滤是即时的（每次 `list-commands` 重新计算）。
- `sources.ts`：`reading.sources` —— 列出库内 `raw/`、`clippings/` 下的 `.md`/`.pdf`（按修改时间倒序，最多 50 条），供新建课程选教材的候选原文。
- `cycle-next.ts`：`cycle.mjs accept / preview` 的 JSON 输出 → `CycleAccept` / `CyclePreview`（逐字段守卫，坏输出降级）。
- `routine.ts`：每日必做请求 → `routine/routine.mjs` 的脚本与参数（list 只读；add / rename / days / move / remove / check / uncheck 写）。
- `shelf-reading.ts`：读书重设计（12-03）的读法 / 做卡 / 代读要点与论文请求 → `bookshelf.mjs`（mode / cards / digest show|seen）与 `papers.mjs`（list / priority / cards / drop / show）的脚本与参数。
- `plan-undo.ts`：`plan-undo.mjs list / undo` 的 JSON 输出 → `PlanCommit[]` / `PlanUndoResult`（「开周期」提交也在列）。
- `history.ts`：`history.mjs list / undo` 的 JSON 输出 → `HistoryEntry[]` / `HistoryUndoResult`（「改动记录」的后端）。
- `studied.ts`：`sessions.studied` —— 从 `<home>/sessions/`（含直接子目录）的会话文件里读出当天每门课的上课时段（开课/核实标记定课程，`studiedInTranscript` / `mergeStudied` 为纯函数，`listStudied` 是薄外壳）。
- `materials.ts`：`canvas.addMaterial` / `material.choices` / `material.open` —— 把资料收进库、拆目录并加进画布（同画布同文件或同网址复用节点；网址走主进程抓取）、列出学房可选资料，以及打开原文（主进程 `shell.openPath`）。
- `material-open.ts`：`material.open` —— 只许打开库内 `raw/`、`clippings/` 下的相对路径，`realpath` 校验不逃出这两个目录，再交给系统默认程序。
- `canvases.ts`：`canvas.list` / `canvas.read` / `canvas.create` / `canvas.patch` / `canvas.trash` / `canvas.trashList` / `canvas.restore` —— 转发到 `agent/canvas-store.ts`（`wiki/canvases/<id>.canvas` 的读写、补丁合并、回收站；日期取 `todayOverride()` 同一规则）。
- `subject-actions.ts`：`subject.create` / `subject.rename` —— 新建与科目改名共用一条排队；改名把 `skills/cycle-plan/subjects.mjs rename` 的结果原样返回，备份目录用 `<XUEGEN_HOME>/backups/subjects/<时间>-<编号>/`，脚本成功后把这一科主画布（`pickSubjectHomeCanvas`）标题用 `canvas.patch` 带 `quiet` 改成新名、原画布拷进同一备份目录并补进 `manifest.json`；画布没有或坏了不算失败，结果里的 `canvas` 带原因。撤销走 `restore`（返回的 `before`）。
- `sidebar.ts`：`sidebar.read` / `sidebar.update`（`seed`、`insert`、领域和置顶的各种操作、`trashItem` / `restoreItem` 科目回收站、`replace`）—— 转发到 `agent/sidebar-store.ts`，读写 `wiki/canvases/sidebar.json`；`trashItem` / `restoreItem` 只在 `sidebar.json` 的 `trashed` 里记一笔（键留在原位，恢复回原位），不搬也不改库里的其他文件；系统错误用画布那套大白话。
- `session-trash.ts`：`sessions.trash` / `sessions.trashList` / `sessions.restore` —— 会话回收站：会话文件移进 `<会话目录>/.trash/`，旁边写一份 `{ trashedAt, from }` 记录；可列出、可恢复（同名时加 `-restored`），`purgeTrash` 删 30 天前的（`main/index.ts` 启动时跑一次）。`listSessions` / `listOtherSessions` 不列回收站。

不负责：模型调用、界面渲染、课程与阅读状态的解析逻辑（那些在 skill 脚本里）。

- cycle.day / cycle.month / cycle.overview → skills/cycle-plan/cycle.mjs（day / month / overview，只读）
- cycle.accept / cycle.preview → skills/cycle-plan/cycle.mjs（accept / preview，只读；输出经 `cycle-next.ts` 转协议类型）
- subjects.list → skills/cycle-plan/subjects.mjs（list，只读）
- subject.create / subject.rename → subject-actions.ts（新建与改名；改名调 `skills/cycle-plan/subjects.mjs rename` 并处理主画布与备份）
- course.afterDone → skills/course/course-after.mjs done 勾课程页 `## 课后读` 的一行（走计划暂存事务机，课程页只读锁；jj 提交就是记录，不再写书页）
- terms.list → skills/course/course-terms.mjs list（只读）
- domain.subjects → skills/domain/domain.mjs subjects（只读）：各科目概念页数、词数、有无领域小结
- domain.glossary → skills/domain/domain.mjs glossary（只读）：一个科目的词表（按存库课次分组 + 领域小结）
- subject.outline → skills/domain/domain.mjs outline（只读）：科目页的课程、每门课的排期课次、书页目录与概念页码
- lectures.list → skills/course/lectures.mjs list（只读）：科目每门课的上课原文（`lectures/raw/`，配当天课次与主题）与已整理讲义；正文用 wiki.read
- plan.undoable → skills/course/plan-undo.mjs list（只读）：`--since` 是这一轮回答开始的时间，返回可撤销的「计划/顺延/开周期」提交
- plan.undo → skills/course/plan-undo.mjs undo（写）：`--workspace` 取 `agent/environment.ts` 的 `resolveWorkspace()`；脚本输出经 `plan-undo.ts` 转成协议类型
- history.list → skills/course/history.mjs list（只读）：`--days` 1–90，返回库内 jj 改动条目（verb/slug/added/可否撤销）
- history.undo → skills/course/history.mjs undo（写）：`--ids` 撤一批条目；`--workspace` 同 plan.undo；脚本输出经 `history.ts` 转成协议类型
- wiki.read → wiki-page.ts（只读，限 wiki/ 内的 .md）
- canvas.list / canvas.read / canvas.trashList → canvases.ts（只读：画布列表、单张画布、回收站列表）
- canvas.create / canvas.patch / canvas.trash / canvas.restore → canvases.ts（写：新建、补丁合并、移进回收站、恢复）
- shelf.pageText → book-page.ts（只读：课程页链的书页按页取 PDF 文字，最多 10 页）
- shelf.today / shelf.list → skills/reading/bookshelf.mjs（today / list，只读）
- shelf.overview → skills/reading/shelf-overview.mjs overview（只读）：一本书的整本进度表（分段 × 主课课次 / 课后读 / 自读块 / 不读去向）（书房界面 12-06 已删，数据留给科目页）
- shelf.week → skills/reading/bookshelf.mjs week（只读）：周一到周日每天在读书目的页数合计，超每日上限标出
- shelf.drafts → skills/reading/bookshelf.mjs draft list（只读）：`wiki/shelf/.drafts/` 加书草稿的体检与可选排法
- shelf.draftAccept → skills/reading/bookshelf.mjs draft accept（写）：按 `--option` 把草稿搬进书房并重写 index.md
- shelf.draftDrop → skills/reading/bookshelf.mjs draft drop（写）：删草稿，不重画 index.md
- shelf.done → skills/reading/bookshelf.mjs done（写书页 position/读书记录，读完自动开下一本并重写 index.md）
- shelf.extract → skills/reading/bookshelf.mjs extract（在 `## 摘录` 记一句 `#待做卡`）
- shelf.card → skills/reading/bookshelf.mjs card（把摘录的 `#待做卡` 标成 `#卡/<日期>`）
- shelf.mode / shelf.cards → skills/reading/bookshelf.mjs mode / cards（写）：改读法、做卡开关
- shelf.digestShow / shelf.digestSeen → skills/reading/bookshelf.mjs digest show / seen：回读一段代读要点（只读）/ 记「已看」
- papers.list / papers.priority / papers.cards / papers.drop / papers.show → skills/reading/papers.mjs：论文待读清单（list 只读，priority / cards / drop 写）、单篇连同 `## 要点` 回读（show 只读）
- cards.sync → skills/wiki-save/anki-sync.mjs push（未同步卡片直连 AnkiConnect 写入并回填 `<!--ID:-->`；`dryRun` 只扫描不连接不写）
