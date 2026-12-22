---
aside: false
---

# 技能地图

学根做每件事都靠几份「技能」（`skills/<名>/SKILL.md`）告诉模型怎么做、调哪些脚本。这页把流程画成格子：悬停一步，右边列出它用到的技能；悬停下面表里的技能名，地图上用到它的步骤会亮起来。每一步靠什么、哪些会挡住你，见 [学习框架](/framework)。

改了流程或技能时：流程改 `apps/desktop/src/shared/learning-flow/flow.json`，技能说明改各自的 `SKILL.md`（本页自动跟着变）；有技能没被任何一步用到、或地图里写了不存在的技能，`npm run build` 会报错并点名。「开发时」那栏的技能不在本仓库，说明手写在 `docs/wiki/skill-map.json` 的 `dev.skills` 里（`skill-map.json` 只剩这一栏）。

<SkillMap />
