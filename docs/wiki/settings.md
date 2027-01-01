---
order: 90
---

# 技能与设置

> 本页对应功能清单「技能与设置」一组；核对于 2026-12-15，代码提交 738dfe9。

这一组是学根自己的设置：从「技能与设置」进流程与设定、Anki 卡片、装哪些技能、总控显不显示「今天学过」、版本与更新检查、库检查、课上说过的讲解偏好，以及标题栏里的外观、字体、字号和专注模式。技能目录、检查结果和界面设置都落在本机的学根目录与 Wiki 库里，开关大多写进 `~/.xuegen/desktop.json`。

## 模型与密钥

**在哪、怎么用**：「技能与设置」弹框最上面一节「模型与密钥」（`keysStrings.title`，副标题 `keysStrings.sub`，`apps/desktop/src/renderer/skins/bear/skills-panel.tsx:51` 的 `KeysSection`）。输入框模型名的菜单最底下「添加或管理来源…」（`keysStrings.menuManage`）也能进来：点了打开「技能与设置」并落到这一节（`apps/desktop/src/renderer/skins/bear/composer-model.tsx:113-121`、`apps/desktop/src/renderer/skins/bear/shell-with-sidebar.tsx:94-103`）；输入框上方出现「还没有能用的模型」时点「去填密钥」也打开这一节：滚到「模型与密钥」，焦点放在「＋ 加一个来源」，钥匙串不能用、按钮禁用时只滚动（`apps/desktop/src/renderer/skins/bear/composer-trouble.tsx`）。回答末尾点「去改密钥」来源找不到时也落到这一节，不落到 Exa。输入框模型名菜单还会在打开时取一次来源总览，用来源名字当组名，上次测试连不上的来源组名后面标灰字「 · 连不上」（`composer-model.tsx:57-68,96-101`、`apps/desktop/src/renderer/core/settings/model-groups.ts:45-73`）。
**会发生什么**：
- 来源列表：每个来源一行，写名字、类型标签（DeepSeek 官方 / OpenAI 兼容 / Anthropic / 本机网关）、地址、密钥只显示后 4 位、上次测试结果（能用 / 密钥不对 / 连不上 / 出错了 / 还没测过），能用时再写几个模型；每行右边「测一下」「改」「删掉」（`apps/desktop/src/renderer/skins/bear/keys-section.tsx:95-172`、`apps/desktop/src/renderer/core/keys/view.ts:46-61`）。
- 「＋ 加一个来源」：四种类型「DeepSeek 官方」「OpenAI 兼容」「Anthropic」「本机网关」，DeepSeek 官方和本机网关自动填好地址（`apps/desktop/src/shared/model-sources.ts:12-27`、`apps/desktop/src/renderer/core/keys/use-key-form.ts:49-56`）。填密钥后点「测一下」发一条最小请求取模型列表，8 秒超时；401/403 判「密钥不对」，连不上判「连不上」，404 算能连上但没有模型列表、要手填模型名（`apps/desktop/src/main/keys/probe.ts:40-74`）。取到的模型列成勾选框，勾上的才进模型选单；测试没过也能保存（测试结果一并记下，这一行会标「连不上」或「密钥不对」）（`apps/desktop/src/renderer/skins/bear/keys-form.tsx:79-126,128-142`、`apps/desktop/src/renderer/core/keys/use-key-form.ts:76-107`、`apps/desktop/src/main/keys/keys-run.ts:111-126`）。保存后不用重启，模型选单马上更新；还没选模型的会话会用默认模型（默认模型不在新列表里就用第一个），填完密钥就能直接发，不会改掉存着的默认模型，正在回答的会话不动（`apps/desktop/src/agent/index.ts:266-277`、`agent/model-control.ts`）。
- 删掉当前正在用的来源时先问「当前模型在「X」里，删掉后换成 Y？」或「……删掉后就没有能用的模型了，还是删掉？」，确认后才删（`apps/desktop/src/renderer/core/keys/view.ts:105-126`、`keys-section.tsx:26-33,150-168`）。
- 密钥存放：用系统钥匙串（Electron `safeStorage`）加密存在 `~/.xuegen/keys.enc`（`apps/desktop/src/main/keys/electron-cipher.ts`、`key-store.ts:33-40`）；`models.json` 的 `apiKey` 只写 `$XUEGEN_KEY_<ID>_API_KEY` 占位（`apps/desktop/src/main/keys/models-file.ts:91-93,139-145`）；学根启动 / 改了设置时把密钥作为环境变量 `XUEGEN_KEY_<ID>_API_KEY` 交给 agent 进程（`apps/desktop/src/main/index.ts:227-234`、`apps/desktop/src/agent/index.ts:266-277`、`apps/desktop/src/agent/keys-env.ts:3-15`），bash 命令执行前会 `unset` 这些凭据变量，模型读不到（`apps/desktop/src/agent/secret-env.ts:10-29`）；密钥不进日志、不进对话。
- 已有明文密钥：`models.json` 或 `auth.json` 里有明文时，这一节顶上问「有 N 个密钥还是明文写在配置文件里，搬进钥匙串？」，点「搬进钥匙串」才搬，点「先不搬」这次先收起；搬之前先把原文件备份成 `*.bak-keys-<时间>`（`keys-section.tsx:60-83`、`apps/desktop/src/main/keys/migrate.ts:82-136`、`apps/desktop/src/main/keys/models-file.ts:76-88`）。
- 联网工具：Tavily 填密钥后写进钥匙串，并在 `~/.xuegen/mcp.json` 的 tavily 条目加 `Authorization: Bearer ${XUEGEN_KEY_TAVILY_API_KEY}`；新开的对话起能用网页搜索。arXiv 论文、抓网页不用密钥，已经能用（`keys-section.tsx`、`apps/desktop/src/main/keys/mcp-file.ts:64-89`）。
- 联网工具 · Exa（找文章）：在 Tavily 下面一行，标签「找文章」；没填写「没填密钥，画布上的「找资料」还不能用」和「填密钥」（画布「找资料」点「去填密钥」滚到这一行，焦点放在「填密钥」上），填了写「密钥 ••••1234」和「改」「删掉」。密钥只加密存在钥匙串（`keys.enc`），不写 `mcp.json`，通过 `XUEGEN_KEY_EXA_API_KEY` 交给 agent 进程，存 / 删马上生效，不用重启；它不是模型来源，不出现在来源列表、模型选单和明文搬迁计数里；钥匙串不能用时不能保存（`keys-run.ts` 的 `keys.exa`、`overview.ts`、`keys-web-row.tsx`）。
- 钥匙串不能用的电脑：顶上显示「这台电脑的钥匙串不能用，暂时不能保存密钥。」，「＋ 加一个来源」禁用，不能保存密钥（`keys-section.tsx:55-59,173-183`）。
**规则与限制**：
- 来源的显示与提示都是纯函数：行文字 `rowParts`、类型 `presetOf`、测试结果 `probeLine`、删掉确认 `removePrompt`、模型选单的 `sourceLabels` / `unreachableIds`（`apps/desktop/src/renderer/core/keys/view.ts:46-126`）；文案只取 `keysStrings`（`apps/desktop/src/renderer/core/keys/strings.ts:1-54`）。
- 来源数据请求只有 `keys.overview / keys.test / keys.save / keys.remove / keys.migrate / keys.tavily / keys.exa`（`apps/desktop/src/main/keys/keys-run.ts:196-216`）；界面状态由 `useKeySources` 统一收发（`apps/desktop/src/renderer/core/keys/use-key-sources.ts:22-135`）。
- 保存的模型列表按勾选写入 `models.json`，新来源自动取第一个模型（`apps/desktop/src/renderer/core/keys/use-key-form.ts:94-96,109-127`）；改来源时密钥留空就沿用已存的密钥（`keys-run.ts:102-105`）。
- 钥匙串不可用时 `keys.save` 直接报错不保存（`apps/desktop/src/main/keys/keys-run.ts:95`）；`keys.remove` 只删来源与元数据、不写密钥文件（`keys-run.ts:139-142`）；错误原样显示在节里（`use-key-sources.ts:71-97`）。
- 改了密钥会通过 `set-keys` 通知 agent 重新载入模型运行时并广播新的模型列表（`apps/desktop/src/shared/model-sources.ts:93-96`、`apps/desktop/src/agent/index.ts:266-277`）。

**背后是谁**：界面 [bear/keys-section.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/keys-section.tsx)、[bear/keys-form.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/keys-form.tsx)；模型选单入口 [bear/composer-model.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/composer-model.tsx)、[bear/shell-with-sidebar.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/shell-with-sidebar.tsx)；界面逻辑 [core/keys/](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/keys/)（`view.ts`、`strings.ts`、`use-key-sources.ts`、`use-key-form.ts`）；主进程 [main/keys/](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/main/keys/)（`key-store.ts`、`models-file.ts`、`sources-meta.ts`、`probe.ts`、`migrate.ts`、`overview.ts`、`mcp-file.ts`、`keys-run.ts`、`electron-cipher.ts`）；agent 侧 [agent/keys-env.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/agent/keys-env.ts)、[agent/secret-env.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/agent/secret-env.ts)；协议 [shared/model-sources.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/shared/model-sources.ts)；数据种类 `keys.overview`、`keys.test`、`keys.save`、`keys.remove`、`keys.migrate`、`keys.tavily`、`keys.exa`。
**相关**：[对话区的模型与思考强度选择](/chat#模型与思考强度选择) · [功能清单的「技能与设置」一组](/FEATURES#技能与设置) · [架构图](https://gongjiyang.github.io/xuegen/graph/)

## 流程与设定

**在哪、怎么用**：「技能与设置」弹框里「模型与密钥」下面一行「流程与设定」（`learningStrings.entry`），说明文字是当前摘要（`learningSummary`：「都是默认 · 关着：课后读」或「改了 N 项 · 关着：…」），右边「打开 →」（`learningStrings.open`）。点了先关掉设置弹框，再切到「流程与设定」页（`bear/learning-page.tsx`）；页面右上角「返回对话」回到原来的会话，不切回总控，也不动正在进行的会话。侧栏没有这一项的入口，专注模式里不显示这一行（`apps/desktop/src/renderer/skins/bear/skills-panel.tsx`、`shell-with-sidebar.tsx`）。
**会发生什么**：页面顶部是标题「流程与设定」、说明「讲课的设定从下次打开会话起生效，其余马上生效」和「全部恢复默认」（没有改动时置灰，点了直接恢复，不弹确认）。下面两个页签：「常用」按讲课 / 收课与复习 / 读书三组列出 16 项，每行是标题、说明、改过才出现的「恢复」和控件；「整个流程」左边按五条道列出每一步（`学根做 · 可调` / `自动` / `学根做 · 已关`，改过的带蓝点），右边详情写做什么、靠什么、什么时候，有可调项就列控件。改任何一项都会马上写进设置；页面底部「学根会收到的话」由 `learningPreview` 拼出会发给模型的那几行，没改会影响讲课的设定时写「（没有改动会影响讲课的设定）」。

16 项各一句：
- **讲解深浅**（`depth`）：大白话 / 标准 / 深入，默认标准；改了会加一句讲解用词和推导深度。
- **讲多细**（`length`）：精简 / 标准 / 展开，默认标准；控制每节写多长。
- **今日要点**（`points`）：3–5 条 / 4–8 条 / 6–10 条，默认 4–8 条；开课时列几条术语。
- **开场回忆题**（`recall`）：默认开；关了开课不出回忆题，直接开讲。
- **想一想**（`think`）：默认开；关了学习卡不带每节末尾的小题。
- **自动对照原书**（`review`）：默认开；关了学习卡写完不再自动对照原书，画布上按课次讲的卡也管。
- **预先写好下一节**（`ahead`）：默认开；关了要自己点「生成下一节」才写。
- **学根自己连线**（`autoLink`）：默认开；画布上长出新卡时看它和前面哪张有关，有就连一条线；关了就不再连，已经连的留着。
- **课后读**（`afterRead`）：默认关；开了收课时把今天讲到的原书页写进课后读。
- **收课后提议做卡**（`offerCards`）：默认开；关了收课后不提议做卡，仍可打 `/制卡`。
- **一节课做几张卡**（`cardCount`）：3–6 张 / 按内容，不限 / 10–20 张，默认按内容、不限张数；「收课后提议做卡」关着时仍可调，只在你打 `/制卡` 时有用。
- **周核实**（`weekly`）：默认开；关了不安排周核实也不提醒。
- **周核实出几道题**（`weeklyCount`）：1 道 / 2–3 道 / 4–5 道，默认 2–3 道；「周核实」关着时置灰。
- **代读要点写多长**（`digest`）：短 / 标准 / 详细，默认标准。
- **自己读一段最多几页**（`segmentPages`）：10–40 页、每次 5 页，默认 20 页；排书时按这个切。
- **每天读书最多几页**（`dailyPages`）：10–80 页、每次 5 页，默认 30 页；超过会提醒，不会拦。

**规则与限制**：
- 这里是全局设定；某一科自己的「讲解偏好」优先于这里，用户当场说的也优先（`skills/teach/SKILL.md`、`core/learning/view.ts`）。
- 设定写进 `~/.xuegen/desktop.json` 的 `learning`，只保存和默认不同的项；改回默认就自动去掉（`normalizeLearning`，`apps/desktop/src/shared/learning-flow/settings.ts:31-52`）。写入用函数式更新，连续改几项不丢前一次（`core/settings/learning-context.ts` 的 `LearningProvider` / `useLearningControl`）。
- `learningPrompt(settings, role)` 按会话角色只取该角色要听的话；`learningPreview(settings)` 不分角色按表顺序列出全部会对模型说的话，开头那句相同；`weekly` 关着时不列 `weeklyCount`。自动对照原书和预先写好下一节只是界面开关，不产生提示词（`apps/desktop/src/shared/learning-flow/settings.ts:92-126`）。
- 依赖别的开关的项：`weeklyCount` 在 `weekly` 关着时说明改成「「周核实」已关，这项不起作用」并置灰；`cardCount` 在 `offerCards` 关着时说明改成「「收课后提议做卡」已关，只在你打 /制卡 时有用」，仍可调（`core/learning/view.ts` 的 `learningGroups`）。
- 「整个流程」去掉 `minor` 的步骤；某一步的开关全关且没有别的可调项还有效时才算关掉（只关「开课」的回忆题不算关掉），关掉的格子带删除线（`flowLanes`、`shared/learning-flow/flow.json`）。
- 页数用「− / ＋」按 5 页加减，到上下界置灰；三档用 `role="radiogroup"`，左右键切换；页签也支持左右键（`bear/learning-control.tsx`、`learning-page.tsx`）。
- 文案都在 `core/learning/strings.ts`，组件里不写中文；视图模型 `learningGroups` / `flowLanes` / `learningSummary` 是纯函数（`core/learning/view.ts`）。窄于 900px 时流程详情落到格子下面，清单控件换行时靠左。
- 入口依赖 `ShellNavContext` 的 `openLearning()`；没有这个上下文（专注模式、别的皮肤）就不显示这一行（`bear/skills-panel.tsx`、`bear/tiles-context.ts`）。

**背后是谁**：入口 [bear/skills-panel.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/skills-panel.tsx)、[bear/shell-with-sidebar.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/shell-with-sidebar.tsx)；页面 [bear/learning-page.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/learning-page.tsx)、[bear/learning-common.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/learning-common.tsx)、[bear/learning-flow-map.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/learning-flow-map.tsx)、[bear/learning-control.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/learning-control.tsx)；逻辑 [core/learning/view.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/learning/view.ts)、[core/learning/strings.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/learning/strings.ts)、[core/settings/learning-context.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/settings/learning-context.ts)；设定表 [shared/learning-flow/settings.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/shared/learning-flow/settings.ts)、[learning-options.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/shared/learning-flow/learning-options.ts)、[flow.json](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/shared/learning-flow/flow.json)；数据是本地设置，无脚本。
**相关**：[功能清单的「技能与设置」一组](/FEATURES#技能与设置) · [学习框架](/framework) · [课程会话](/course) · [架构图](https://gongjiyang.github.io/xuegen/graph/)

## Anki 卡片入口

**在哪、怎么用**：「技能与设置」弹框最上面一块「Anki 卡片」（`routineStrings.ankiTitle`），下面一行「同步、看到期数、新卡片」（`ankiHint`），右边「打开 →」（`ankiOpen`）进卡片面板（`apps/desktop/src/renderer/skins/bear/skills-panel.tsx:51-56`）。卡片面板左上角是「← 返回」（`ankiBack`），点它回到设置（`skills-panel.tsx:36-45`）。
**会发生什么**：点「打开 →」不关设置弹框，里面直接换成卡片面板，同步、看到期数、新建卡片都在那里做；点「← 返回」切回设置。侧栏原来那个「卡片」页签已改称「每日必做」（`navStrings.routine`），Anki 卡片只从这里进（`apps/desktop/src/renderer/core/nav/strings.ts:11`）。
**规则与限制**：这块只在弹框拿到卡片面板数据时才出现（`skills-panel.tsx:49-51`）。卡片怎么同步、怎么答题见 [Anki 与卡片](/anki)。
**背后是谁**：入口 [bear/skills-panel.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/skills-panel.tsx)；卡片面板 [bear/cards-panel.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/cards-panel.tsx)；文案 [core/board/routine-strings.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/board/routine-strings.ts)。
**相关**：[Anki 与卡片](/anki) · [功能清单的「技能与设置」一组](/FEATURES#技能与设置) · [架构图](https://gongjiyang.github.io/xuegen/graph/)

## 「今天学过」开关

**在哪、怎么用**：技能面板里 Anki 卡片入口下面一个勾选框「总控显示「今天学过」」（`strings.control.card.studiedSetting`），下面一行说明「在「今天」下面列出今天上过的主课和时间；关掉就不显示」（`studiedSettingHint`）。
**会发生什么**：勾选状态写进设置 `showStudied`，关掉后总控不再加载、也不再显示「今天学过」那一行；重新打开会再显示。改动即时生效并持久化，不调模型、不写 Wiki 库。
**规则与限制**：
- 默认显示（`showStudied: true`，`apps/desktop/src/shared/protocol.ts:421`）；开关写入走桌面设置（`apps/desktop/src/renderer/App.tsx:96-97`）。
- 总控只在设置打开时才请求并显示这一行（`apps/desktop/src/renderer/core/board/use-control-planbook.ts:173-177`）。
- 设置存在 `~/.xuegen/desktop.json`，由主进程原子写入（`apps/desktop/src/main/settings.ts:22,45-54`）。

**背后是谁**：勾选框 [bear/skills-panel.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/skills-panel.tsx)；设置 [core/settings/use-settings.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/settings/use-settings.ts)、[main/settings.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/main/settings.ts)；数据种类 `sessions.studied`；脚本 / 技能无。
**相关**：[功能清单的「技能与设置」一组](/FEATURES#技能与设置) · [架构图](https://gongjiyang.github.io/xuegen/graph/)

## 「学根」块与检查更新行

**在哪、怎么用**：技能面板里「学根」一行（`strings.about.title`），后面是版本号（`about.version`）和「检查更新」钮（`strings.about.check`）。
**会发生什么**：点「检查更新」手动查一次；检查中按钮禁用，下面出一行状态。结果可能是「正在检查更新…」（`update.checking`）、「已是最新版本 v…」（`update.latest`）、「开发模式不检查更新」（`update.unsupported`），或有新版时「有 v… 可以更新，见顶部的更新条」（`about.available`）。这一行只在本弹框里点过之后才出现，后台自动检查的结果不会直接填进来。下载和安装过程见更新与安装页。
**规则与限制**：
- 结果行只在 `asked` 为真时显示（`apps/desktop/src/renderer/core/update/about.ts:18-21`）。
- 版本号取自主进程广播的 `update-status`，为空时不显示（`apps/desktop/src/renderer/skins/bear/skills-panel.tsx:74-87`、`apps/desktop/src/renderer/core/update/use-about.ts:18-27`）。
- 按钮只发 `update.check`，由主进程处理并回广播（`apps/desktop/src/renderer/core/update/use-about.ts:24-29`、`apps/desktop/src/main/index.ts:279`）。
- 这一行也可能显示下载中 / 已就绪 / 出错（`about.ts:26-43`），这些流程不在设置页展开。

**背后是谁**：这一行 [bear/skills-panel.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/skills-panel.tsx)；视图 [core/update/about.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/update/about.ts)、[core/update/use-about.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/update/use-about.ts)；主进程 [main/update.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/main/update.ts)；数据种类 `update.check`。
**相关**：[功能清单的「技能与设置」一组](/FEATURES#技能与设置) · [架构图](https://gongjiyang.github.io/xuegen/graph/)

## 库检查块

**在哪、怎么用**：技能面板里的「库检查」一块（`checkStrings.title`）。顶行是「上次 {时间}」或「还没检查过」（`last`/`never`），右边按钮「检查」（`run`）或「重新检查」（`rerun`）。结果分「库」和「课程」两组，各有说明文字（`vaultHint`/`coursesHint`）；没问题时打 ✓「没有问题」，有问题时标「n 个问题」并展开逐条列出。有问题时在总控会话里还多一个「交给总控 →」（`ask`）。
**会发生什么**：点检查后同时跑库检查和课程检查，分两组显示结果。每条问题写成「位置 · 问题」；点「交给总控 →」把整份问题清单发进总控对话，让学根逐条改。这里只报告，不在这里改文件，没有一键修复。
**规则与限制**：
- 库检查跑 `skills/wiki-save/vault-lint.mjs <vault> --json`，课程检查跑 `skills/course/course-state.mjs verify <vault>/wiki/courses --json`（`apps/desktop/src/main/data/check.ts:85-86`）。
- 库组的问题种类：文件名/目录名不合规、生成文件位置、空目录、概念页缺三位编号、卡片页缺同名概念页、链接没写全、断链、概念页缺来源（`apps/desktop/src/renderer/core/check/strings.ts:26-33`）。
- 课程组的问题种类：课程目录不是只读、课程页不是只读、缺状态标记、缺固定段落、缺「当前周」、看板不存在、看板过期、看板不是只读、归档行格式不对、归档行漏了课次（`strings.ts:35-44`）；认不出的种类显示「有一处要看」（`strings.ts:46`）。
- 「归档行格式不对」：课程页学习记录开头的「- 归档：… · 完成：…」不是脚本写的一月一行格式（例如两个月被手改成一行）；「归档行漏了课次」：`records/YYYY-MM.md` 里记了「完成：Dn」，归档行却没有（`skills/course/course-state.mjs`，#523）。
- 检查结果存成 `<home>/check-last.json`，打开面板时先读上次结果；时间按本地 `MM-DD HH:mm` 显示（`check.ts:66-72`、`apps/desktop/src/renderer/core/check/check-view.ts:34-40`）。
- 「交给总控 →」只在总控会话且确实有问题时出现（`check-view.ts:103-110`、`apps/desktop/src/renderer/core/check/use-check.ts:25-38`）。

**背后是谁**：块 [bear/check-block.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/check-block.tsx)；视图 [core/check/check-view.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/check/check-view.ts)、[core/check/use-check.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/check/use-check.ts)；读写 [main/data/check.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/main/data/check.ts)；数据种类 `check.run`、`check.last`；脚本 [skills/wiki-save/vault-lint.mjs](https://github.com/GongJiYang/xuegen/blob/desktop/skills/wiki-save/vault-lint.mjs)、[skills/course/course-state.mjs](https://github.com/GongJiYang/xuegen/blob/desktop/skills/course/course-state.mjs)。
**相关**：[功能清单的「技能与设置」一组](/FEATURES#技能与设置) · [架构图](https://gongjiyang.github.io/xuegen/graph/)

## 讲解偏好块（查看 / 删除）

**在哪、怎么用**：技能面板里的「讲解偏好」一块（`prefsStrings.title`），副标题说明这些是课上说「以后讲 … 都 …」时记下的（`hint`）。按科目分组，每行一条，默认风格那条带「默认风格」小标签（`style`），行尾是「删掉」（`remove`）。
**会发生什么**：打开面板时读一次列表；点「删掉」不弹确认，只删这一行，删的时候按钮变成「正在删…」（`removing`），删完重读列表。没有偏好时显示「还没有记下的偏好……」（`empty`）。删掉后从下一节课起不再照它讲。
**规则与限制**：
- 一次只删一行，删除失败就把原因写在该科目组下面（`apps/desktop/src/renderer/core/prefs/use-prefs.ts:33-45`、`prefs-view.ts:37-51`）。
- 「默认风格」只是把开头的「默认风格：」标签换成一个标记显示（`prefs-view.ts:33-35`、`apps/desktop/src/renderer/skins/bear/prefs-block.tsx:28`）。
- 偏好存在各科目页的「## 讲解偏好」节，脚本是 `skills/course/subject-prefs.mjs list / remove`（`skills/course/subject-prefs.mjs:3-8,118-130`）。
- 课上怎么记下这些偏好，见课程会话页 · 讲解偏好（该页还没合并，这里不放链接）。

**背后是谁**：块 [bear/prefs-block.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/prefs-block.tsx)；视图 [core/prefs/prefs-view.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/prefs/prefs-view.ts)、[core/prefs/use-prefs.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/prefs/use-prefs.ts)；数据种类 `prefs.list`、`prefs.remove`；脚本 [skills/course/subject-prefs.mjs](https://github.com/GongJiYang/xuegen/blob/desktop/skills/course/subject-prefs.mjs)。
**相关**：[功能清单的「技能与设置」一组](/FEATURES#技能与设置) · [架构图](https://gongjiyang.github.io/xuegen/graph/)

## 技能面板（安装、审核、开关）

**在哪、怎么用**：从左边窄图标栏最底下的齿轮「技能与设置」（`navStrings.skills`）打开，`⌘5` 也是它；不管在总控还是其它会话，打开的都是同一个弹框，不再分两种入口（`apps/desktop/src/renderer/skins/bear/sidebar.tsx:292-300`、`skins/bear/shell.tsx:108-118`）。面板从上到下：Anki 卡片入口、今天学过勾选框、学根与检查更新、库检查、讲解偏好，最后才是「安装技能」（`strings.skills.installCaption`）输入框 +「获取」（`fetch`）、「已安装 · n」（`installed`）列表（每行开关 + 一句话，待审核行是「审核」钮），最底下一行说明（`footnote`）（`skins/bear/skills-panel.tsx:51-211`）。
**会发生什么**：贴一个 https 仓库地址点「获取」，学根把仓库浅克隆下来，找到的每个 `SKILL.md` 各存成一个待审核技能，结果行写「已下载到待审核区：…」（`fetched`），这时还没启用。待审核行点「审核」弹框，列出来源与提交、文件清单（标出可执行脚本）、规范检查结果和 `SKILL.md` 全文，底部「启用 / 丢弃 / 以后再说」（`reviewEnable`/`reviewDiscard`/`reviewClose`）。「启用」把技能从待审核区搬到个人技能目录，「丢弃」只删待审核区那份副本。已安装技能的开关写进 `disabledSkills`。
**规则与限制**：
- 只收 `https://` 地址（`apps/desktop/src/main/data/skills.ts:144`）；浅克隆 `--depth 1`、不取子模块、仓库钩子关闭（`skills.ts:204-210`），在仓库三层目录内找 `SKILL.md`（`skills.ts:179-190`）。
- 三个来源：内置技能在仓库 `skills/`，个人技能在 `~/.xuegen/skills/`，待审核在 `~/.xuegen/skills-pending/`（`skills.ts:45-55`）；同名技能已存在时拒绝获取（`skills.ts:159-161`），技能名必须是小写字母、数字与连字符（`skills.ts:32,170-171`）。
- 审核只做提示：`SKILL.md` 超过 64 KB 截断显示（`skills.ts:131,246`），规范检查的问题仅供参考、不阻止启用（`apps/desktop/src/renderer/core/strings.ts:833`）。
- 关掉一个技能：`/` 菜单里立刻消失；模型从下一个新会话起不再加载它，当前会话照旧。停用的技能在加载目录时就被排除、不交给模型（`apps/desktop/src/agent/skill-paths.ts:26-46`，由 `apps/desktop/src/agent/session.ts:63-77` 调用）；`/` 菜单的过滤每次重新算（`session.ts:290-314`）。刚启用的待审核技能同样要等下一次新会话才被加载（`apps/desktop/src/main/data/README.md:9`）。
- 界面脚注写「关闭的技能不会被自动选用（从下一个新会话起），也不出现在 / 菜单。」，与代码一致（`apps/desktop/src/renderer/core/strings.ts:818`）。

**背后是谁**：面板 [bear/skills-panel.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/skills-panel.tsx)；状态 [core/board/use-skills-panel.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/board/use-skills-panel.ts)、[core/board/skills-description.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/board/skills-description.ts)；读写 [main/data/skills.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/main/data/skills.ts)；数据种类 `skills.list`、`skills.setEnabled`、`skills.fetch`、`skills.review`、`skills.discard`；技能目录 [skills/](https://github.com/GongJiYang/xuegen/blob/desktop/skills)。
**相关**：[「/」菜单](/chat#「-」菜单) · [功能清单的「技能与设置」一组](/FEATURES#技能与设置) · [架构图](https://gongjiyang.github.io/xuegen/graph/)

## 外观 / 正文字体 / 正文字号 / 专注模式

**在哪、怎么用**：标题栏「⋯」菜单里四个子菜单：「外观」（`strings.topBar.appearance`）选皮肤，「正文字体」（`bodyFont`）选像素 / 黑体 / 楷体 / 宋体（`fontNames`），「正文字号」（`bodyScale`）选档位，「专注模式」（`focusMode`）是勾选项。同一菜单里还有「新会话」「会话列表」「模型 ▸」「思考强度 ▸」。模型的主入口在输入框右下角的名字按钮里，点开按来源分组、模型多时在框里滚动；「⋯」菜单里也还有一份，但不分组（`skins/bear/composer-model.tsx:45-126`、`core/settings/model-groups.ts:45-73`、`skins/bear/menu.tsx:77-108`）。
**会发生什么**：点一项立刻生效并写进设置；字号档位显示为 14 / 16 / 18 / 20 / 24px（`bearBodyPx`）。切换字体时会把当前字号换算到新字体的档位上。勾上「专注模式」，侧窗收起、对话居中；再点一次恢复。外观、字体、字号会保留到下次打开，专注模式只留在本次运行里。「正文字体」和「正文字号」同时管对话的回答和上课画布的正文；讲义跟着换字体，字号不变。选宋体或楷体时，正文里的数字、字母和公式用同一种字体，小标题一律用黑体；选黑体时公式仍是衬线字体。
**规则与限制**：
- 皮肤、字体、字号写进 `~/.xuegen/desktop.json` 的 `skin`、`bodyFont`、`bodyScale`（`apps/desktop/src/renderer/skins/use-appearance.ts:41-60`、`apps/desktop/src/main/settings.ts:22`），保存前把字号夹在 0.75–2 之间（`apps/desktop/src/shared/protocol.ts:397-409,548`）。
- 字体只换消息正文，菜单、标题、按钮和代码 / 图表块仍用皮肤的像素字体（`protocol.ts:277-281`）。
- Bear 只把字号吸附到五档显示，不改已存的值（`apps/desktop/src/renderer/skins/bear/body-scale.ts:12-25`）；换字体时把字号换算到新字体档位（`use-appearance.ts:48-54`）。
- 专注模式是渲染进程里的开关，不持久化（`apps/desktop/src/renderer/App.tsx:157,374`）。
- 模型与思考强度的行为见对话区对应小节（`apps/desktop/src/renderer/skins/bear/menu.tsx:74-133`）。

**背后是谁**：菜单 [bear/menu.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/menu.tsx)；外观接线 [skins/use-appearance.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/use-appearance.ts)；字号 [bear/body-scale.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/body-scale.ts)；设置 [core/settings/use-settings.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/settings/use-settings.ts)、[main/settings.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/main/settings.ts)；数据是本地设置，无脚本。
**相关**：[模型与思考强度选择](/chat#模型与思考强度选择) · [功能清单的「技能与设置」一组](/FEATURES#技能与设置) · [架构图](https://gongjiyang.github.io/xuegen/graph/)
