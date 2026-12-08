---
order: 80
---

# 日历

> 本页对应功能清单「日历」一组；核对于 2026-12-08，代码提交 3461262。

日历把散在课程页、阅读页、书页和日志里的日期信息按天聚到一个视图：月格看每天是什么日子，点一天看当天做了什么、读了什么，还能给某天记一笔手写笔记。聚合只读，唯一的写入是 `wiki/calendar/` 下的笔记。

## 日历

**在哪、怎么用**：课程或自由会话里点标题栏「课程与计划」开抽屉，按 ⌘4 切到「日历」（抽屉不列工具，只画当前工具；工具名 `strings.tools.calendar`、标题 `strings.calendar.title`；⌘1–⌘5 换工具）；总控里没有抽屉，侧栏也没有日历入口。月格周一起始；点 ‹ / › 翻月（`strings.calendar.prevMonth`/`nextMonth`），中间「今天」（`strings.calendar.today`）回到本月今天。单击某天在下方看详情，双击某天直接开写笔记。
**会发生什么**：
- 月在周期内时，格子显示当天短标：主项课短名；没有主项课就标「整合 / Anki（低强度）/ 恢复」，深度日标科目短名，休息日不标字（`cellTag`）；低强度日只有阅读到期时改标「读书」（`cellReadingTag`）；第二行是辅助课短名（`cellAuxTag`）；周期首末日带「C1 起 / C1 完」旗（`cellFlag`）。
- 没有格子短标的日子显示小点：计划 / 已学 / 阅读 / 笔记（`Dots`）；图例在周期内用 `plan.legend`（有辅助日时用 `plan.legendAux`），没有周期数据时用 `calendar.legendPlain*`。
- 点一天后，下方依次是日期、说明行（「C1 第 1 周 · 整合日」「恢复周 · 不排新课」）、当天课次清单（✓ 已学 / ● 今天 / ○ 未学；整合日补「两科周核实 · 汇总本周问题」行、非休息日补「Anki」行、休息日补「休息，不排任务」）、笔记正文，再分组列「计划」「已学」「阅读到期」「日志」，最后是「这天的会话」。
- 整个面板只读：不写库、不调模型。
**规则与限制**：
- `calendar.month` 聚合六类来源（只读）：课程页 `## Learning Record` 的 `### YYYY-MM-DD-NN` → 已学；课程 `## 计划表` 带日期的行 → 计划；阅读页 frontmatter `due` → 阅读到期；书页 `## 课后读` 里没勾的行（标题「课后读 · 标签 · 课程」）→ 阅读到期；`wiki/log.md` 的 `## [YYYY-MM-DD] …` → 日志；`wiki/calendar/YYYY-MM-DD.md` 正文 → 笔记（`skills/calendar/calendar.mjs:82-131,146-211,226-264`）。
- 只保留有内容的日期（`skills/calendar/calendar.mjs:267-275`）。
- 日志行显示前去掉行首 `log`、把 ` | ` 换成 ` · `（`apps/desktop/src/renderer/core/board/calendar-log.ts:20-23`）。
- 格子里的课程短标与起讫旗来自 `cycle.month`，不来自上面的日历聚合（`apps/desktop/src/renderer/core/board/plan-view.ts:187-220`）。
- 网格周一起始，首尾格补相邻月的真实日期；换月后选中日不在本月就回落到月初（`apps/desktop/src/renderer/core/board/use-calendar.ts:60-81,122-125`）。
- 「这天的会话」取会话列表按天分好的组（`apps/desktop/src/renderer/core/board/shell-panels.ts:153`），行与标题栏会话弹层同一个按钮（时间 · tag · 标题 · n 条），点行打开那条会话（`:154`）。

**背后是谁**：面板 [bear/calendar-panel.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/calendar-panel.tsx)；格子标签 [core/board/plan-view.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/board/plan-view.ts)；网格与选中 [core/board/use-calendar.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/board/use-calendar.ts)；日志格式 [core/board/calendar-log.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/board/calendar-log.ts)；会话行 [bear/sessions-popover.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/sessions-popover.tsx)（`SessionRowButton`）；数据种类 `calendar.month`（`apps/desktop/src/main/data/handler.ts:242-243`）→ 脚本 [skills/calendar/calendar.mjs](https://github.com/GongJiYang/xuegen/blob/desktop/skills/calendar/calendar.mjs)（`month` / `get`）；技能 [skills/calendar/SKILL.md](https://github.com/GongJiYang/xuegen/blob/desktop/skills/calendar/SKILL.md)。
**相关**：[写笔记 / 修改笔记](#写笔记-修改笔记) · [功能清单的「日历」一组](/FEATURES#日历) · [架构图](https://gongjiyang.github.io/xuegen/graph/)

## 写笔记 / 修改笔记

**在哪、怎么用**：日格**双击**，或点中一天后详情右上「写笔记」/「修改笔记」（`strings.calendar.writeNote`/`editNote`），开一个居中对话框：标题是日期、一个多行输入框（占位 `dayEditor.placeholder`）、底部一行「保存到 wiki/calendar/{date}.md」（`strings.calendar.saveTo`）和「取消 / 保存」（`strings.dayEditor.cancel`/`save`）。已有笔记会带进输入框。也可以直接对学根说「X 月 X 日记一下…」或「在周五安排…」。
**会发生什么**：点「保存」→ `calendar.write` → `calendar.mjs write`，写 `wiki/calendar/<日期>.md`（文件带 frontmatter `date:`）；成功后再刷新当月、把那天选中、关掉对话框。走对话时说「记一下 / 记在某天 / 安排某天」，学根调 `calendar_write` 工具（`date`、`text`）→ 沙盒外跑同一个 `calendar.mjs write`。界面保存不调模型；走对话会调模型。
**规则与限制**：
- 日期必须是 `YYYY-MM-DD`；`calendar_write` 缺 `date` 或形状不对直接抛中文错，不可能的日期留给脚本拒（`apps/desktop/src/agent/tools/calendar-write-tool.ts:52-58`、`skills/calendar/calendar.mjs:341-344`）。
- 一个日期一个文件，重复写入覆盖当天旧内容；正文为空（含只有空白）就删掉该文件（`skills/calendar/calendar.mjs:348-355`、`skills/calendar/SKILL.md:47-51`）。
- 写入是原子的：先写临时文件再改名（`skills/calendar/calendar.mjs:73-77`）。
- 编辑器没有字数上限、没有格式校验；正文保存前只去掉末尾空白再加一个换行（`apps/desktop/src/renderer/skins/bear/day-editor.tsx:22-28`、`skills/calendar/calendar.mjs:354`）。
- 没有撤销这一步：再写一次即覆盖，要清空就让正文为空（`skills/calendar/calendar.mjs:348-351`）。
- 没有 jj 提交：`calendar.mjs` 与 `calendar_write` 都只做文件读写，不跑 jj / git（`skills/calendar/calendar.mjs:341-357`、`apps/desktop/src/agent/tools/calendar-write-tool.ts:79-93`）。
- 所有角色都能调 `calendar_write`；`wiki/calendar/` 不允许模型直接用文件工具写，只能经脚本（`apps/desktop/src/agent/guard/roles.ts:134-136,346-349`）。

**背后是谁**：编辑器 [bear/day-editor.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/day-editor.tsx)；保存接线 [App.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/App.tsx:432-443)、[core/board/use-calendar.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/board/use-calendar.ts:127-131)；工具 [agent/tools/calendar-write-tool.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/agent/tools/calendar-write-tool.ts) → 脚本 [skills/calendar/calendar.mjs](https://github.com/GongJiYang/xuegen/blob/desktop/skills/calendar/calendar.mjs)（`write`）；数据种类 `calendar.write`（`apps/desktop/src/main/data/handler.ts:244-251`）；角色守卫 [agent/guard/roles.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/agent/guard/roles.ts)。
**相关**：[日历](#日历) · [功能清单的「日历」一组](/FEATURES#日历) · [架构图](https://gongjiyang.github.io/xuegen/graph/)
