# 每种会话第一轮：模型拿到什么、实际做了什么（只读审计，2026-12-05）

审计口径：读 `AGENTS.md`、`docs/wiki/principles.md`（引用写编号）、`apps/desktop/src/agent/*`、`apps/desktop/src/renderer/core/**`、`skills/*/SKILL.md`、Pi 1.2.0 的 `dist/core/agent-session.js`、`dist/core/system-prompt.js`；真实会话 `/tmp/accrel/home/sessions/--tmp-accrel-workspace--/*.jsonl`（共 4 个，其中 3 个不同种类）、真实库副本 `/tmp/accrel/vault`、`/tmp/accrel/home/guard.log`。行号均指当前工作区文件。

---

## 一、每种会话开头拿到的东西

### 0. 三层里最底层的两条（所有会话共用，先记住这两条才好读表）

| 层 | 内容 | 证据 |
|---|---|---|
| Pi 的系统提示 preamble | 每轮都是 **英文**：`You are an expert coding assistant operating inside pi, a coding agent harness…`，外加英文 `<docs>`（pi 文档路径）与 `<rules>`（让模型读 pi 文档、`grep`/`sed`） | 真实会话 `2026-12-05T10-29-26…jsonl:3`（`sections.preamble`/`docs`/`rules`）；来自 `node_modules/@earendil-works/pi-coding-agent/dist/core/system-prompt.js:83`，`customPrompt` 未使用 |
| 学根 addendum | `instructions.md` 全文（3.9 KB，20 行）拼在 preamble 之后 | `apps/desktop/src/agent/session.ts:166`（`appendSystemPrompt: [readInstructions(home)]`）；会话 `:3`（`sections.addendum`） |
| 会话角色 | **角色不注入任何文字**：`role` 只在 guard/sandbox 里用（放权），系统提示、技能、提示词三层都不看角色 | `session.ts:120-128`（`role` 只喂 guard）、`session.ts:228-233`、`agent/index.ts:57-68`；`session.ts:165` 的 `skillPaths(home, readDisabledSkills(home))` 与角色无关 |

### 1. 表：会话种类 | 系统提示要点 | 加载的技能 | 第一句话 | 技能第一步

| 会话种类 | 系统提示（三层）要点 | 加载的技能 | 第一句话原文模板（文件:行） | 第一句话让模型走的第一步 |
|---|---|---|---|---|
| 总控 · 换天「昨天的交接」 | pi 英文 preamble + `instructions.md` 全文 + 10 条技能描述 | **全部 10 个**（article/calendar/course/course-board/cycle-plan/diagram/domain/reading/teach/wiki-save；不按角色过滤，只有 `desktop.json` 的 `disabledSkills` 会减） | `strings.ts:284` `handoffPrompt`：`（这是脚本整理的昨天交接，不是提问。读完记住，只回「收到」，不要展开。）\n\n<三段交接>` + `⟦xuegen:handoff⟧` | **不点名任何技能**（没有 `/skill:`）；交接正文由 `use-handoff.ts:19-38` 拼（`history.list` + `prefs.list` + 卡片未完成行）。模型只回「收到」，`cycle-plan` 正文根本没进上下文 |
| 总控 · 「让总控说说」简报 | 同上 | 同上 | `strings.ts:283`：`/skill:cycle-plan 给出今天的简报（按每日简报格式），只安排、不讲课。` + `⟦xuegen:brief⟧` | `skills/cycle-plan/SKILL.md:82-89` 每日简报：1 跑 `cycle.mjs day --json`，2 按「返回格式」出简报（含 Anki 一行、课后读、导读 `bookshelf.mjs today`） |
| 课程 · 开课（今日卡「开课 →」/进度面板） | 同上 | 同上 | `today.ts:161-165` `studyPrompt`：`开始今天的 <课程>，下次起点：<Next Session>（课程文件：<绝对路径>；库根：<绝对路径>。下次起点以此为准，不必先找库、列目录或读看板）` + `⟦xuegen:open\|slug\|title⟧` | 无 `/skill:` → 由模型自己选技能。`skills/course/SKILL.md:132-144` 开课顺序：1 确认会话 2 **整页读课程页** + `wiki/profile.md` + 本科目页「讲解偏好」 3 `course_close shift` 4 `cycle.mjs day` 5 回忆题 6 定核心页 7 今日要点 8 按 `teach` 讲 |
| 课程 · 继续（「接着上次」） | 同上 | 同上 | `today.ts:152-157` `resumePrompt`：`继续 <课程>，从下次起点开始：<Next Session>（课程文件：…；库根：…）` + `⟦xuegen:resume\|…⟧` | 同上（同一条开课顺序） |
| 课程 · 周核实 | 同上 | 同上 | `strings.ts:273-274` `verifyPrompt`：`做本周周核实：按收课流程逐项提问，核对后再打勾（课程文件：wiki/courses/<slug>.md）` + `⟦xuegen:verify\|…⟧`；入口 `use-shell-panels.ts:42-47`、`use-control-planbook.ts:107` | 无 `/skill:`；`course/SKILL.md:192-194` → 读 `references/weekly-check.md`（8 行），第一步「确认主课、重新读课程页」，出 2–3 道无提示题（要 `teach` 的「检查理解」框） |
| 课程 · 改计划 | 同上 | 同上 | `course-prompts.ts:139-145` `editPlanPrompt`：`/skill:course 修改「<课程>」的学习计划：<用户输入>。改完后告诉我新的本周安排，并刷新课程看板。（课程文件…）` + `⟦xuegen:plan\|…⟧`；**发在课程会话里**（`use-course-sessions.ts:361-366`，`command=true` 所以不加风格前缀） | `course/SKILL.md:183-191` 改计划：1 **确认在总控**（课程会话里提出时请用户回总控）2 重读计划表 3 保留旧计划 4 `course_plan stage→…→commit` |
| 课程 · 建课 | 同上 | 同上 | `course-prompts.ts:105-136` `newCourseBody`；旧路径那句：`每节时长由你按资料难度和篇幅估，写在每个课次里…用 course-schedule.mjs 排出…（--start … --end … --rest …，含间隔复习）` + `⟦xuegen:new-course\|…⟧`；**开在 `{kind:"control"}` 会话**（`use-course-sessions.ts:348-356`） | `course/SKILL.md:145-157`「学习周期里的课」或 `:158-181`「逐日排期」：先 `course_plan stage` 再在暂存副本里写，**不许 bash `--write`**（`:180`） |
| 领域 | 同上 | 同上（另有 `domain` 角色只影响 guard） | `strings.ts:571-572` `domain.askPrefix` = `/skill:domain 在「<科目>」领域（<id>）里回答我下面这个问题：\n\n` + 用户原话 + `⟦xuegen:domain\|subject\|title⟧`（`board/domain.ts:69-78`） | `skills/domain/SKILL.md:10-13` 入口：**先读 `../wiki-save/SKILL.md` 的「入口与配置」**、`wiki.json` 定位库根；`:17-21` 再按概念页→科目页→课程页 Learning Record 找 |
| 陪读（今日卡「陪读 →」，课后读 / 自读 / 论文） | 同上（会话用 `{kind:"free"}`，`use-control-planbook.ts:115`） | 同上 | `strings.ts:340-347`：`/skill:reading 陪读《<书>》（书房 <slug>）<段名> pp.a–b，按 reading 技能「陪读」一节做。` / `…陪读「<范围>」（课程 <slug> 的课后读）…` + `⟦xuegen:accompany⟧` | `skills/reading/SKILL.md:64-72` 陪读：1 `cat "$XUEGEN_HOME/wiki.json"` + 书页 frontmatter（**一步找到原文，不要搜**）2 先给地图 3 陪着读 4 不考不记 |
| 代读 ·「写今天的要点」 | 同上 | 同上 | `control-prompts.ts:172-177`：`/skill:reading 给《<short>》（<slug>）写今天的要点：按 reading 技能「代读：写今天的要点」一节做，先跑 digest next 取今天这段，读原文后写要点四栏并 digest save 进书页；对话里只回一两句，不贴全文。` + `⟦xuegen:ask\|slug\|…⟧`（另有重复实现 `shelf-reading/prompts.ts:38-43`，措辞不同） | `reading/SKILL.md:38-43` 代读：1 `bookshelf.mjs digest next` 2 按页读原文（≤10 页）3 写四栏到临时文件 + `digest save` 4 只回一两句 |
| 加论文 / 找论文 | 同上 | 同上 | `shelf-reading/prompts.ts:52-68` 追加到上面的 `strings.ts:759` 一句，`slot: guided` 仍写 `slot: free` | `reading/SKILL.md:55-62` 论文：**
收进来** = `curl -L -o <库根>/raw/papers/<slug>.pdf` → `papers.mjs add`；**找论文** = 「用 arXiv 工具搜」 |
| 自由会话 | 同上 | 同上 | 无界面模板（用户自己打字）；只有 `[风格：X]` 前缀（`style-prefix.ts:24-40`） | `instructions.md:5`「每个新的学习主题开始时，先阅读当前提供的 `teach` skill」→ `teach/SKILL.md:20` 诊断 1–3 个前置问题 |

---

## 二、真实会话第一轮做了什么（4 / 6 种，4 个文件）

> `guard.log` 里只有 12-04 与 12-05 各一个会话；`/tmp/accrel/home/sessions` 一共只有 4 个转录，其中 2 个是 12-05 开课、1 个是 12-05 交接、1 个是 12-04 总控（多个话题同一会话）。**领域、自由会话没有转录 → 未核实**。

| # | 会话 / 第一轮 | 第一条助手回答的工具顺序 | 观察 |
|---|---|---|---|
| A | `2026-12-04T07-16-51…jsonl:4-43`，代读「写今天的要点」（Models，role=control，模型 MiniMax-M4） | ①bash `cat $XUEGEN_HOME/wiki.json`　②bash `ls <技能目录>`（没人让它做）　③`bookshelf.mjs digest next`　④`shelve page 1-60`　⑤`ls/unzip epub`　⑥`unzip toc.ncx`　⑦⑧读同一章 HTML 两次　⑨书页 60-200　⑩`bookshelf list`　⑪`cat wiki/courses.md`（**这个文件不存在**，真看板是 `wiki/_generated/courses.md`）　⑫`ls concepts/ sources/`　⑬`bookshelf today`　⑭写 `/tmp/intro.html` → **被沙盒拦**（`line 29`）　⑮重来得对　⑯`grep digest` 源码　⑰`sed` 源码　⑱`write` 要点文件　⑲`digest save` → **jj 锁报错**「Failed to take lock for Git import/export…Operation not permitted」（`line 39`）　⑳㉑核对 position/`digest show` ｜共 **22 次工具调用** | **第一句英文**：`I'll start by getting the library root and the next segment for this book.`（`:5`）；`:36` 又一句 `Now I'll write the digest file.`；最终回答（`:43`）才中文。技能没走 `/skill:`（会话是 control + 刷新提示），**自己读了一次 SKILL.md**；同一章 HTML 读了两遍；读了不存在的 `wiki/courses.md` |
| B | 同文件 `:44-61`，同一会话第二轮「收一篇论文」（加论文） | ①收到 `<skill name="reading"…>` 整段（这次展开了）②`papers.mjs list` 等 6 次 bash ③`curl` → **`CONNECT tunnel failed, response 403`**（`:49`）④`find ~/Downloads ~/Desktop ~/Documents` ⑤多个域名探测全 000 ⑥结论：外网被拦，请用户给 PDF | 展开成功是因为这一轮**没有刷新提示**；第一句中文（`这篇没收进来…`） |
| C | 同文件 `:62-99`，第三、四轮（同一「加论文」重发） | ③轮：`[技能可能已更新…] /skill:reading …` → **没有展开成 `<skill>` 块**（`line 62`），模型自己 `read <技能>/SKILL.md`（`:63`）；④轮同样（`:95-96`），这次只读 40 行 | **刷新提示把 `/skill:` 顶到第二段，Pi 就不展开**（见问题 1）；技能已更新后 `cp` 进 `raw/papers/` 仍 `Operation not permitted`（`:71`），模型为排障 **4 次读本仓库源码**（`roles.ts`、`runner.ts`、`sandbox/config.ts`、`vault-paths.ts`，`:76-86`），并跑了 `env \| grep -i -E "xuegen\|PI_\|role"`，输出**把 `DEEPSEEK_API_KEY`、`OLLAMA_API_KEY` 全文打进上下文**（`:83`） |
| D | `2026-12-05T10-09-24…jsonl:4-5`，总控换天交接 | 无任何工具调用，直接 `收到`（`:5`） | 交接条把 **「Anki · 今天 42 张」写进「还欠着」**；`cycle-plan` 未加载，模型不需要它 |
| E | `2026-12-05T10-29-26…jsonl:4-8`，开课（离散数学，role=course:discrete-math-epp） | ①`read course/SKILL.md offset 1 limit 200`（31.8 KB）②`read 课程页 limit 150`（19.6 KB）→ 第三轮**被用户中止**（`:8` `stopReason: aborted`） | 没有读 `teach`；没有 `/skill:`；第一句中文（`我先阅读 course skill 和当前课程页。`） |
| F | `2026-12-05T10-33-41…jsonl:4-5`，开课（CTM） | ①`read course/SKILL.md offset 0 limit 400`（整 40.5 KB）→ **被中止** | 同上；两门课第一轮都在读同一份 40 KB 技能，课程页还没读 |

`guard.log` 交叉核对：`read /tmp/accrel/home/app/skills/course/SKILL.md` 与 `read …/wiki/courses/discrete-math-epp.md` 均 allow，role 记为 `course:discrete-math-epp` → 说明**角色只落在 guard，不落在提示里**。

---

## 三、问题清单

### 高

**1. 刷新提示 / 一次性提示拼在 `/skill:` 前面，技能就不展开了（真实发生 2 次）**
证据：`useChat.ts:172-179`（`const body = note ? \`${note} ${trimmed}\` : trimmed` 后整段交给 Pi）、`:186-193`（`sendCommand` 同样前置）；Pi 只在**整条消息第一个 token** 是 `/skill:` 时展开（`node_modules/…/dist/core/agent-session.js:1698-1706`）；真实会话 `2026-12-04…jsonl:62` 与 `:95` 的原文以 `[技能可能已更新…] /skill:reading` 开头，紧接着（`:63`、`:96`）模型自己 `read` 了 SKILL.md。总控「让总控说说」和建课/改计划都走 `sendCommand`，第一次点击碰上刷新提示或「撤销」提示（`strings.ts:115`、`:117`）就会退化成「模型自己去找技能」。
修：note 不进 prompt 文本（作为独立字段/独立一条消息发），或让 Pi 展开后再插 note；`sendCommand` 在带 note 时禁止技能命令。

**2. 角色不注入任何提示，技能也不按角色过滤：每种会话开头都拿到全部 10 个技能**
证据：`session.ts:165`（`skillPaths(home, readDisabledSkills(home))`，与 role 无关）、`session.ts:120-128`/`:228-233`（role 只给 guard）；真实会话两个 12-05 课程会话的 `sections.skills` 都列出 10 条（`10-29-26…jsonl:3`）。课程会话带着 `article`/`calendar`/`diagram`/`domain`/`wiki-save` 的描述，总控会话带着 `teach`/`reading` 的描述——正是「每个会话第一次的 skill 有点乱」的直接原因。违反准则 19（技能分常驻/按需）、9（按角色放权应包含上下文）。
修：`SessionRole` → 技能白名单（course: course+teach+diagram；control: cycle-plan+course+course-board；domain: domain；free/陪读: teach+reading），在 `skillPaths()` 里就按角色裁剪。

**3. 第一句话与技能规定相反：改计划、建课**
证据：`use-course-sessions.ts:361-366` 把 `/skill:course 修改…` 发进**课程会话**，而 `course/SKILL.md:186` 写「**只在总控会话里做**；课程会话里提出时，请用户回总控」→ 模型只能顶回去或违规。`course-prompts.ts:132-133`（建课旧路径）让模型「按资料难度和篇幅估时长」（`course/SKILL.md:57` 明令**不估时长**）、用 `course-schedule.mjs --start/--end/--rest …含间隔复习` 写盘（`course/SKILL.md:180` 与沙盒都禁止：bash 带 `--write` 会被拦）。
修：改计划改走总控（或课程会话里由界面先切总控）；建课提示删掉估时长与 bash 排期，改成「按 course 技能：`course_plan stage` → 暂存里写课程页/课次 → `schedule` → `check` → `commit`」。

**4. `instructions.md` 还按 11-08 的机制写，跟现在的锁与看板对不上**
证据：`instructions.md:15`「`wiki/courses/<课程>.md` … 写入前解锁、写入后重新上锁」「刷新 `wiki/courses.md` 看板并重新渲染 `wiki/courses.html`」；实际：课程页只经 `course_close`/`course_plan`（`course/SKILL.md:22-36`，且明说「不 unlock、不 lock」），看板在 `wiki/_generated/courses.md|html`（`agent/guard/vault-paths.ts:97`；`/tmp/accrel/vault` 下没有 `wiki/courses.md`，真实会话 `:24` 读它就是空）。每次会话都带这段，等于每轮都在教模型走一条会被 guard 拒的路。`instructions.md:17` 同样还写着已撤的「渐进阅读队列 / 从材料摘录 / 阅读队列与本周阅读计划」（`CHANGELOG.md:11` v0.21.0 已删）。
修：`instructions.md` 15、17 行整段重写（课程页只经事务工具、看板路径改 `_generated`、删掉渐进阅读与摘录），并加一条 lint/测试断言其中不出现 `wiki/courses.md`「解锁」「渐进阅读」。

**5. 模型为排障读本仓库源码，并把 `env` 里的 API 密钥打进上下文**
证据：`2026-12-04…jsonl:76-86`（4 次读 `apps/desktop/src/agent/**`），`:83` 的 `env | grep -i -E "xuegen|PI_|role"` 输出含 `DEEPSEEK_API_KEY=sk-…`、`OLLAMA_API_KEY=…`。触发源是技能里写了源码行号（`reading/SKILL.md:13`「见 `apps/desktop/src/agent/guard/roles.ts:255-257`」）与「沙盒拦不拦」这种只能靠读源码回答的问题。违反准则 9（凭据不可读）、17（上下文预算）。
修：技能里删掉源码路径/行号，改成「写不进 `raw/` 就如实说，不要读源码、不要试别的命令」；guard 增加对 `env`/`printenv` 的凭据打码或拒绝。

### 中

**6. 代读会话第一句先冒英文（#188）**
证据：`2026-12-04…jsonl:5` `I'll start by getting the library root and the next segment for this book.`；`:36` `Now I'll write the digest file.`。三层里没有任何一层写「第一句必须中文」：`instructions.md:3` 只说「默认使用中文」，技能 `course/SKILL.md:10` 的「全程用中文」不覆盖 reading/代读。
修：`instructions.md` 换成硬约束（「每轮第一句、工具前后的旁白都用中文」），或在 `reading` 技能开头加同样的句子；配一条会话评测断言。

**7. 提示词还在点名已撤的流程/技能归属**
证据：`control-prompts.ts:121-138` 暂停/恢复一本书用 `/skill:course`，还说「如果它是**带读课**」——带读 11-15 起不再建（`course/SKILL.md:49`），而 `pause`/`resume` 是 `bookshelf.mjs` 的命令（`skills/reading/bookshelf.mjs:2383-2390`），`reading/SKILL.md` 里**没有**这两条命令的说明 → 模型得自己摸。`control-prompts.ts:89-104` 换个节奏让模型「跑 `node bookshelf.mjs plan … --write`」，而加书流程明说「接受草稿后 `index --write` 已由脚本做完，不用再跑 `plan`」（`reading/SKILL.md:32`），且 `plan` 对非 reading 状态的书会直接 fail（`bookshelf.mjs:1328`）。交接条把 Anki 张数算成「还欠着」（`control-card.ts:363-367` 把 mark≠done 的行都算 owed，`reviewRows` 的 mark 恒为 `plan`），与准则 27「Anki 只占一行、不追问」相反。
修：暂停/恢复改成 `/skill:reading` 并把 `bookshelf.mjs pause|resume` 写进 `reading/SKILL.md`；换个节奏改成「改草稿 → `draft check` → 用户在卡上选」；`owedItems` 排除 `group:"review"`。

**8. 开头读太多：一份 40 KB 技能 + 整页课程页 + profile + 科目页**
证据：`course/SKILL.md` 40,506 B、`teach/SKILL.md` 10,500 B、`cycle-plan/SKILL.md` 20,185 B；真实会话 E/F 第一轮就 `read course/SKILL.md` 31.8 KB / 40.5 KB，E 还整页读课程页 19.6 KB（`10-29-26…jsonl:5`）；`course/SKILL.md:132-144` 开课顺序第 2 步一次要 3 个文件。准则 17/19（#197）都要求「常驻规则 + 按需查阅」。
修：把 `course/SKILL.md` 的开课顺序拆成 `references/open.md`（约 20 行），主文件只留索引；开课消息里由脚本预取「课次 + 上次记录 + 待验证」，模型只读 `## Today`/`## Next Session` 两段。

**9. 书 slug 的 `ask` 标记会被认成课程角色（权限放错）**
证据：`control-prompts.ts:176`（代读）与 `shelf-reading/prompts.ts:42` 等的标记是 `⟦xuegen:ask|<书 slug>|<标题>⟧`；`agent/guard/session-role.ts:61` 只要标记第二格有值就 `{kind:"course", slug: marker[2]}`，`renderer/core/board/session-list.ts:167-171` 同样按 slug 判 `kind:"course"` → 重开这个转录会拿到 `course:models-mark-manson` 权限（可用 `course_close`、可写科目页）。
修：`ask`/`accompany` 这类标记不带 slug 位（或加 `free` 前缀），`roleFromHints`/`roleOfRow` 只认 `open|resume|plan|verify|new-course|domain` 的 slug。

**10. 同一段指令写两遍：提示词里复述技能正文**
证据：`control-prompts.ts:174-175` 把 `reading/SKILL.md:38-43` 的代读四步复述一遍（还多了「四栏」）；`control-prompts.ts:64-66` 把加书草稿的 frontmatter 字段（`slot/pacing/days/mode/cards`）写死在提示词里；`course-prompts.ts:124` 复述排期参数。两处一改就漂（现在 `slot: free` 与「导读」已对不上：`cycle-plan/SKILL.md:124` 要 `slot: guided`，而加书表单只给 self/proxy，`skins/bear/control-shelf.tsx:127`）。
修：提示词只写「做什么 + 交给哪个技能哪一节」，参数与字段由技能/脚本单一来源决定（准则 2、12）。

**11. 关掉的技能仍被界面提示词点名，Pi 原样透传**
证据：`session.ts:62-67` 只把 `disabledSkills` 从加载列表里去掉；`listCommands()`（`session.ts:281-292`）只是菜单过滤。可 `/skill:reading`、`/skill:course`、`/skill:domain`、`/skill:cycle-plan` 都硬编码在提示词里（`control-prompts.ts`、`course-prompts.ts`、`shelf-reading/prompts.ts`、`strings.ts:283/571`）。技能被关时 Pi 的行为：`if (!skill) return text; // Unknown skill, pass through`（`agent-session.js:1704-1705`）→ 模型收到一句裸 `/skill:reading …`，得自己找（文件还在仓库里但没加载）。没有任何测试断言「提示词里的技能名存在且已启用」。
修：提示词生成处集中一个 `skillCommand(name)`，先查 `disabledSkills` 与 `skills/` 是否存在，缺了就不发这条按钮/改用普通文字；加一条单测遍历所有 `/skill:` 常量。

**12. 悬空引用与「先读 wiki-save」的额外一跳**
证据：`course/SKILL.md:139` 引用「开课先看这门课在周期里的角色」，该小节**不存在**（全仓 `grep` 只此一处）；`:139` 的 `cycle.mjs day` 又会带出 `cycle-plan` 的脚本用法。`domain/SKILL.md:13`、`cycle-plan/SKILL.md:18`、`course-board/SKILL.md:12` 都要求先读 `../wiki-save/SKILL.md` 的「入口与配置」→ 领域/总控第一轮至少多读 1 个文件（领域会话无转录，**未核实**实际是否这么走）。
修：删掉悬空引用或补该小节；把「入口与配置」（`wiki.json` 定位）抽成 `skills/_shared/vault-entry.md`，三条技能只链一段。

**13. 两条 `digestTodayPrompt` 并存，措辞不同**
证据：`control-prompts.ts:172-177`（在用，`use-control-card.ts:212`）与 `shelf-reading/prompts.ts:38-43`（无人引用，只有测试引用）。前者说「四栏」「只回一两句」，后者说「只回一句」。
修：删掉未使用的那条，或让两者调同一个构造函数。

### 低

**14. 提示词里写死的命令缺技能目录**
证据：`control-prompts.ts:91`（`node bookshelf.mjs plan "<库根>" …`）、`:124`/`:135`/`:174`（`node bookshelf.mjs …`）都不带 `$B="<技能目录>/bookshelf.mjs"`（`reading/SKILL.md:20` 的写法）。真实会话里模型自己改成了绝对路径（`2026-12-04…jsonl:8` `B=/tmp/accrel/home/app/skills/reading/bookshelf.mjs`），说明写死的那条不能照抄。
修：提示词不写命令，写「用 reading 技能里的 bookshelf 命令」。

**15. 两条开课/核实提示的路径写法不一致**
证据：`today.ts:142-148` 给绝对路径 + 库根；`strings.ts:274` 只给 `wiki/courses/<slug>.md`（vault 相对，且没 `/skill:`）。模型对前者可以「不必先找库」，对后者得先 `cat wiki.json`。
修：`verifyPrompt` 也走 `courseFileHint()`（`today.ts:142`）。

**16. 已经改名的「排队」还留在界面与技能里，加书又不能加导读**
证据：`strings.ts:742`、`:764`、`:1042` 仍是「排队」；`reading/SKILL.md:27`「放不下就排队」；而 v0.20/0.21 的切书标签已换成「按星期读 / 代读 / 跟课读」（`CHANGELOG.md:9`）。加书表单只有 自己读/代读（`skins/bear/control-shelf.tsx:127`），提示词却固定 `slot: free`（`control-prompts.ts:65`），周期页要求的导读书（`slot: guided`）无法从界面加。
修：按词表统一（准则 26），加书表单补「按星期读」并让 `slot` 由表单决定。

**17. 讲课风格四选一还在（用户 12-05 已定「讲课风格交给 AI」）**
证据：`skins/bear/progress-panel.tsx:216-218`（建课表单 `TEACHING_STYLE_LABELS` 四选一）、`skins/bear/composer.tsx:282-288`（输入框风格），`shared/protocol.ts:357-362`，`renderer/core/chat/style-prefix.ts:29-36`；`PROGRESS.md:12` 记「讲课风格交给 AI（已批方向）」。是否已开单执行 **未核实**（未找到单号）。
修：先确认是否已派单；若要撤，删建课表单的风格行与 `[风格：X]` 注入，`teach/SKILL.md:88-104` 保留为模型自判。

**18. `/skill:teach` 从未出现在界面提示里，课程会话第一轮也就从不加载 `teach`**
证据：全仓 `/skill:teach` 只出现在测试与 `commands.ts` 菜单（`grep` 结果 5 处，全非发送点）；而课程技能把「今日要点」「检查理解」框格式全放在 `teach/SKILL.md:57-77`。真实会话 E/F 第一轮只读了 `course/SKILL.md`。是否导致第一条讲解回复格式不对 → 两个会话都被中止，**未核实**。
修：开课提示末尾加一句「格式按 teach 的『今日要点』与『检查理解』」，或把这两节移到 `course/references/`。

**19. 已撤的「剪藏」仍留在动作词表**
证据：`renderer/core/chat/action-marker.ts:17`（`"clip"`）、`strings.ts:172`、`:735-738`。CHANGELOG v0.21.0 说剪藏已删。
修：一并清掉，或明确保留原因。

---

## 四、没核实

- 领域会话、自由会话的真实第一轮行为（`/tmp/accrel/home/sessions` 里没有这两类转录）。
- 周核实、建课、改计划、陪读、加论文（12-05 之后版本）的真实第一轮行为：没有对应转录，只有 12-04 的加论文两轮。
- 12-05 两个课程会话在第三轮被用户中止（`stopReason: "aborted"`），「读完技能后才不会读错/冒英文」无从判断。
- 问题 5 的密钥泄露是否已进了上游模型提供方之外的地方（本地转录里有明文，是否已轮换密钥**未核实**）。
- 问题 17 的「讲课风格交给 AI」是否已开单执行**未核实**。
- 12-04 那两轮 `raw/papers` 写入失败，是当时构建（`/private/tmp/v149`、`config.ts` 尚无 `rawIntake`）的行为；当前代码已放行（`sandbox/config.ts:42-51`，commit `e02caee`，12-04 16:22）。当前构建下是否仍会失败**未核实**。

完成
