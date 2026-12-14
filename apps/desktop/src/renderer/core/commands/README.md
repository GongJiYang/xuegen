# commands — `/` 命令菜单（第 2 批）

输入框打 `/` 弹出的功能菜单。命令表 = 内置命令（上课：`/收课` `/制卡` `/总结` `/总结成文`；画图：`/画图 流程图` 等五种）+ agent 返回的 `/skill:<name>`（只含启用的技能）。空查询有内置命令时只列内置；不在课程会话里也保留 `/总结成文` 与画图组，只有收课 / 制卡 / 总结不出现。输入文字后照常能搜到技能。

| 文件 | 职责 |
|---|---|
| `commands.ts` | 内置命令表 `BUILTIN_COMMANDS`、`allCommands`（拼上 agent 技能）、`filterCommands`（按命令名 / 说明 / 分组）、`groupCommands`（稳定分组顺序）、`moveSelection`、`opensSlashMenu`。全部纯函数。 |
| `draw-strings.ts` | 画图五种类型、菜单说明与 `/画图`、`/总结成文` 发出的提示词。 |
| `commands.ts` | 内置命令表 `BUILTIN_COMMANDS`、`allCommands`（拼上 agent 技能）、`filterCommands`（按命令名 / 说明 / 分组）、`groupCommands`（稳定分组顺序）、`moveSelection`、`opensSlashMenu`。全部纯函数。 |
| `use-slash.ts` | 输入框 `/` 菜单的瞬时状态：开合、查询、选中项、过滤与分组结果；列表逻辑全部来自 `commands.ts`。 |
| `run-command.ts` | `commandEffect` 纯函数：内置命令的动作——发提示词、`/skill:` 插入输入框；其它命令返回 `none`。 |
| `use-run-command.ts` | `useRunCommand`：`App` 拆出的命令执行 hook——接住 useSlash 的选中等状态，把 `commandEffect` 接到会话动作上。 |

命令菜单的数据与选择在本目录；执行经 `useRunCommand`（包 `commandEffect`）落到会话动作。
