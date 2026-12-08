---
order: 90
---

# 技能与设置

> 本页对应功能清单「技能与设置」一组；核对于 2026-12-08，代码提交 1f77896。

这一组是学根自己的设置：从「技能与设置」进 Anki 卡片、装哪些技能、总控显不显示「今天学过」、版本与更新检查、库检查、课上说过的讲解偏好，以及标题栏里的外观、字体、字号和专注模式。技能目录、检查结果和界面设置都落在本机的学根目录与 Wiki 库里，开关大多写进 `~/.xuegen/desktop.json`。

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
- 按钮只发 `update.check`，由主进程处理并回广播（`apps/desktop/src/renderer/core/update/use-about.ts:24-29`、`apps/desktop/src/main/index.ts:347`）。
- 这一行也可能显示下载中 / 已就绪 / 出错（`about.ts:26-43`），这些流程不在设置页展开。

**背后是谁**：这一行 [bear/skills-panel.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/skills-panel.tsx)；视图 [core/update/about.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/update/about.ts)、[core/update/use-about.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/update/use-about.ts)；主进程 [main/update.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/main/update.ts)；数据种类 `update.check`。
**相关**：[功能清单的「技能与设置」一组](/FEATURES#技能与设置) · [架构图](https://gongjiyang.github.io/xuegen/graph/)

## 库检查块

**在哪、怎么用**：技能面板里的「库检查」一块（`checkStrings.title`）。顶行是「上次 {时间}」或「还没检查过」（`last`/`never`），右边按钮「检查」（`run`）或「重新检查」（`rerun`）。结果分「库」和「课程」两组，各有说明文字（`vaultHint`/`coursesHint`）；没问题时打 ✓「没有问题」，有问题时标「n 个问题」并展开逐条列出。有问题时在总控会话里还多一个「交给总控 →」（`ask`）。
**会发生什么**：点检查后同时跑库检查和课程检查，分两组显示结果。每条问题写成「位置 · 问题」；点「交给总控 →」把整份问题清单发进总控对话，让学根逐条改。这里只报告，不在这里改文件，没有一键修复。
**规则与限制**：
- 库检查跑 `skills/wiki-save/vault-lint.mjs <vault> --json`，课程检查跑 `skills/course/course-state.mjs verify <vault>/wiki/courses --json`（`apps/desktop/src/main/data/check.ts:85-86`）。
- 库组的问题种类：文件名/目录名不合规、生成文件位置、空目录、概念页缺三位编号、卡片页缺同名概念页、链接没写全、断链、概念页缺来源（`apps/desktop/src/renderer/core/check/strings.ts:26-33`）。
- 课程组的问题种类：课程目录不是只读、课程页不是只读、缺状态标记、缺固定段落、缺「当前周」、看板不存在、看板过期、看板不是只读（`strings.ts:35-42`）；认不出的种类显示「有一处要看」（`strings.ts:44`）。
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

**在哪、怎么用**：从侧栏最底下的齿轮「技能与设置」（`navStrings.skills`）打开，`⌘5` 也是它；不管在总控还是其它会话，打开的都是同一个弹框，不再分两种入口（`apps/desktop/src/renderer/skins/bear/sidebar.tsx:292-300`、`skins/bear/shell.tsx:108-118`）。面板从上到下：Anki 卡片入口、今天学过勾选框、学根与检查更新、库检查、讲解偏好，最后才是「安装技能」（`strings.skills.installCaption`）输入框 +「获取」（`fetch`）、「已安装 · n」（`installed`）列表（每行开关 + 一句话，待审核行是「审核」钮），最底下一行说明（`footnote`）（`skins/bear/skills-panel.tsx:51-211`）。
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

**在哪、怎么用**：标题栏「⋯」菜单里四个子菜单：「外观」（`strings.topBar.appearance`）选皮肤，「正文字体」（`bodyFont`）选像素 / 黑体 / 楷体 / 宋体（`fontNames`），「正文字号」（`bodyScale`）选档位，「专注模式」（`focusMode`）是勾选项。同一菜单里还有「新会话」「会话列表」「模型 ▸」「思考强度 ▸」。模型的主入口在输入框右下角的名字按钮里，点开按来源分组、模型多时在框里滚动；「⋯」菜单里也还有一份，但不分组（`skins/bear/composer-model.tsx:44-88`、`core/settings/model-groups.ts`、`skins/bear/menu.tsx:77-108`）。
**会发生什么**：点一项立刻生效并写进设置；字号档位显示为 14 / 16 / 18 / 20 / 24px（`bearBodyPx`）。切换字体时会把当前字号换算到新字体的档位上。勾上「专注模式」，侧窗收起、对话居中；再点一次恢复。外观、字体、字号会保留到下次打开，专注模式只留在本次运行里。
**规则与限制**：
- 皮肤、字体、字号写进 `~/.xuegen/desktop.json` 的 `skin`、`bodyFont`、`bodyScale`（`apps/desktop/src/renderer/skins/use-appearance.ts:41-60`、`apps/desktop/src/main/settings.ts:22`），保存前把字号夹在 0.75–2 之间（`apps/desktop/src/shared/protocol.ts:397-409,548`）。
- 字体只换消息正文，菜单、标题、按钮和代码 / 图表块仍用皮肤的像素字体（`protocol.ts:277-281`）。
- Bear 只把字号吸附到五档显示，不改已存的值（`apps/desktop/src/renderer/skins/bear/body-scale.ts:12-25`）；换字体时把字号换算到新字体档位（`use-appearance.ts:48-54`）。
- 专注模式是渲染进程里的开关，不持久化（`apps/desktop/src/renderer/App.tsx:157,374`）。
- 模型与思考强度的行为见对话区对应小节（`apps/desktop/src/renderer/skins/bear/menu.tsx:74-133`）。

**背后是谁**：菜单 [bear/menu.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/menu.tsx)；外观接线 [skins/use-appearance.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/use-appearance.ts)；字号 [bear/body-scale.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/body-scale.ts)；设置 [core/settings/use-settings.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/settings/use-settings.ts)、[main/settings.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/main/settings.ts)；数据是本地设置，无脚本。
**相关**：[模型与思考强度选择](/chat#模型与思考强度选择) · [功能清单的「技能与设置」一组](/FEATURES#技能与设置) · [架构图](https://gongjiyang.github.io/xuegen/graph/)
