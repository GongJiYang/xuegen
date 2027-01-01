# Xuegen 仓库约定（所有 agent 必读）

- 改动前先读 `docs/wiki/principles.md`（设计准则，核心约束：agent 怎么做、数据与状态、上下文、产品与界面、开发流程）；本机另有细则 `docs/platform/PRINCIPLES.md`。与准则冲突的改动不做，先报告。
- 先读 `ARCHITECTURE.md`（六层模型）。新需求先归类到层，再决定实现位置。
- 不 fork、不修改 Pi 运行时；只通过 Extension / SDK / 上游 API 扩展。
- Markdown 是学习状态的唯一真相源；不新增数据库或第二套状态。
- 不修改 `~/.xuegen`、用户的 Wiki 或仓库以外的任何目录。不写入凭据、会话内容。
- 不 `git commit`、不 push，除非任务说明明确要求。
- 依赖精确锁定版本；新增依赖必须在报告中说明用途与替代方案。
- 根目录与 `apps/desktop` 的 `@earendil-works/pi-coding-agent` 版本必须一致；升级时两处同时修改，并同步两个 lock 文件。
- **代码不写注释**（用户 2026-12-10 定）：新写或改动的代码不加 `//`、`/* */`、JSDoc；没改到的旧注释不动。为什么这样写、逻辑怎么走，写在 PR 描述的「伪代码（核验用）」一节（见 `.github/pull_request_template.md`），用户对着伪代码核验。工具指令（`eslint-disable`、`@ts-expect-error`、`@vitest-environment`、shebang）不算注释。改了带旧行尾注释的那一行，注释一起删；整个文件改名不算新写，旧代码搬进新文件算新写。
- 只做任务说明里的范围。发现范围外的问题，写进报告，不顺手修改。
- 报告用中文：做了什么、偏离规格之处及原因、未完成项、需要人执行的命令。所有「通过」都要附实际命令输出。

## 分区规则

| 目录 | 额外必读 |
|---|---|
| `apps/desktop/` | `apps/desktop/AGENTS.md`（工程规范）、`docs/desktop/ARCHITECTURE.md` |
| `skills/` | 对应 `SKILL.md`；脚本保持零依赖、可单独运行 |
| `bin/` | CLI 行为变化须同步 `README.md` 与 `CHANGELOG.md` |

## 规矩与守卫

每条规矩配上守它的东西。被纠正一次就补一条，能用结构、类型、lint、测试守住的就不写成文字（方法见 `/correct`）。「只有文字」的规矩没有东西拦，最容易再犯。本地和 CI 跑同一套命令：`apps/desktop` 下 `npm run typecheck && npm run lint && npm test`，仓库根 `npm test && npm run lint:skills`；推送前跑 `apps/desktop` 下的 `npm run test:rules`。

| 规矩 | 守卫 | 起因 |
|---|---|---|
| 依赖方向：core 不引皮肤，皮肤之间不互引，renderer 不跨 IPC | eslint `no-restricted-imports`（`apps/desktop/eslint.config.mjs`） | 架构约定 |
| 排序不随本机语言：桌面用 `compareText`（`src/shared/text-order.ts`），技能脚本写 `localeCompare(x, "zh-Hans-CN")` | eslint `no-restricted-syntax` 禁 `localeCompare`；`lint:skills` 规则 `locale-compare`；测试固定 `LC_ALL=en_US.UTF-8`，和 CI 一致 | 11-15 领域分组不稳定；11-16 CI 红了三版（本地中文环境绿） |
| 源文件 ≤ 300 行代码（不算空行、注释）；已超的按 11-16 的行数封顶，只许变短 | eslint `max-lines` + `apps/desktop/max-lines-baseline.json`（拆完把数字改小，不许改大） | `App.tsx`、`control-panel.tsx`、`control-card.ts` 反复超长，靠人提醒 |
| CI 不绿不发版 | `node scripts/ci-green.mjs`（`docs/desktop/RELEASE.md` 第 5 步） | v0.12.x、v0.14.0–v0.16.0 带红 CI 发布 |
| 任务单、报告、`docs/platform/`、返修截图不进公开仓库 | `.gitignore` | v0.13.x 两次把任务单和 PROGRESS 提交进公开仓库 |
| 界面用词按词表（导读 / 课后读 / 主课 …），不出现脚本名、路径、内部词 | `scripts/lint-wording.mjs`（根 `npm test`） | 旧叫法多次漏网 |
| Bear 文字 ≥ 12px、可读灰字 ≥ 4.5:1、字号行高成对 | `skins/bear/scale-css.test.ts` | 11-15 总控返修（10px 小字、2.7:1 灰字） |
| 技能脚本主模块判定用 `realpathSync`；技能里不写个人绝对路径 | `lint:skills` 规则 `script-main-check`、`personal-path` | 经符号链接调用时脚本静默不执行 |
| 界面先出设计稿给用户批，返修也一样 | 只有文字 | 11-12、11-15 两次没给稿就派返修 |
| 组装处（App / use-*-planbook 拼 props）要有接线测试，不只测组件 | 只有文字 | 11-13 `panelProps.month` 写死 null，本月空白 |
| 代码不写注释，逻辑写进 PR 伪代码 | `scripts/lint-comments.mjs`（桌面端 `npm run lint` 里跑，只查新写和改动的行）+ PR 模板 `.github/pull_request_template.md` 的伪代码 | 12-10 用户定：由用户对着伪代码核验、亲自合并 |
| 点了发异步的按钮要防连点 | 只有文字（`use-course-sessions` 的 `opening` 锁是样例） | 开课连点、书房 done 连点、阅读队列连点 |
| 技能里让 AI 直接写的库内目录，守卫和沙盒清单都要有 | `guard/skill-writes.test.ts` | 12-30 草稿目录漏了，课程草稿卡出不来 |
| 画布插件全关时只剩基础功能；新功能要么写进基础清单，要么登记进 `shared/plugins.ts` 能关 | `skins/bear/canvas-base.test.tsx` | 12-31 用户定：关掉插件后就是一个完整能用的画布（#700） |
| 推送前跑 `npm run test:rules` | `apps/desktop/src/test-rules.test.ts`（表里点名的桌面端守卫测试漏了会报错） | 2026-12-31 到 2027-01-01 本机漏跑，CI 挂了四次 |
