---
order: 110
---

# 更新与安装

> 本页对应功能清单「更新与安装」一组；核对于 2026-12-01，代码提交 6df72fe。

这一组管两件事：桌面版怎么自己发现新版本、下载并换上；维护者怎么把新版本发出去。前者是用户会在对话栏顶看到的一条更新条，后者没有界面，只有发版步骤和发版前的 CI 关卡。

## 更新条（看看改了什么 / 稍后 / 更新并重启 / 立即重启）

**在哪、怎么用**：任意会话里，对话正文上方一条细线（[`bear/update-bar.tsx`](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/update-bar.tsx):1）。有新版本时显示「学根 v{n} 可以更新 · n 项改进」（`strings.update.available`，`apps/desktop/src/renderer/core/strings.ts:433-434`）+「看看改了什么」（`showNotes`）/「收起」（`hideNotes`）+「稍后」（`later`, `strings.ts:435-437`）+「更新并重启」（`install`, `strings.ts:438`）。下载完换成「立即重启」（`restart`, `strings.ts:441`）。

**会发生什么**：点「看看改了什么」就地展开更新说明，再点「收起」折回。「稍后」把这条收起，直到下一条更新状态到来。点「更新并重启」实际是开始下载，条上显示「正在下载 v{n}」+ 进度条 + 百分比（`strings.ts:439`；`update-bar.tsx:37-46`）；下载并解包完成后显示「v{n} 已就绪，学根将关闭并重新打开（对话和进度都会保留）」（`strings.ts:440`），点「立即重启」才退出并换上新版本。手动检查失败或下载失败时，条上显示错误原文（`update-bar.tsx:81-89`；主进程组出的文案见 `apps/desktop/src/main/update.ts:94-95,137-138`；自动检查失败会静默回到 idle）。只在本地换应用包，不写学习库。

**规则与限制**：
- 只有打包版会在启动 8 秒后自动查一次；代码里没有定时轮询（`apps/desktop/src/main/index.ts:302`）。开发模式不自动查，手动查也回「开发模式不检查更新」（`apps/desktop/src/main/update.ts:77`；`strings.ts:444`）。
- 查的是 `GongJiYang/xuegen` 的 GitHub Releases：用 Electron 自带的 `net` 读 `releases/latest` 的跳转拿版本号，不走限流 API（`apps/desktop/src/main/update.ts:11,36-50,87,107`；`apps/desktop/src/shared/update.ts:25,73,86-95`）。只有版本比当前新才提示（`shared/update.ts:88`）。
- 更新说明读同一 release 的 `notes.md`，取其中 `-`/`*` 开头的行，最多 8 条（`apps/desktop/src/main/update.ts:83,85-91`；`shared/update.ts:39-46,98-100`）；读不到说明不影响更新。
- 只下载本仓库 release 的附件（`shared/update.ts:25,55-62`），文件名固定 `xuegen-<版本>-<架构>-mac.zip`（`:92`）。进度最多显示 99%，下载完才变「已就绪」（`main/update.ts:119,136`）。
- 「稍后」只在本机隐藏，下一次状态变化会重新出现（`apps/desktop/src/renderer/core/update/use-update.ts:12,27,41`）。
- 「立即重启」会直接 `app.quit()`，代码里不判断是否还在生成回答，所以正在生成的回答会被打断（`main/update.ts:142-153`）。换包脚本在退出后替换应用包，移动失败会把旧包放回（`main/update.ts:20-29`）。

**背后是谁**：界面 [bear/update-bar.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/update-bar.tsx)；状态 [core/update/use-update.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/update/use-update.ts)、[core/update/about.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/update/about.ts)；主进程下载与换包 [main/update.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/main/update.ts)；版本比较与 release 解析 [shared/update.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/shared/update.ts)；数据通道 `update.check` / `update.download` / `update.install`（`main/index.ts:338-340`）。设置里「学根」一行的「检查更新」见技能与设置页。

**相关**：[功能清单的「更新与安装」一组](/FEATURES#更新与安装) · [对话区 · 通知条](/chat#通知条) · [架构图](https://gongjiyang.github.io/xuegen/graph/)

## 打包发布（npm run dist、CI 绿才发版）

**在哪、怎么用**：没有界面，维护者按 `docs/desktop/RELEASE.md` 的步骤做。发版前第 0 步先更新架构图（`docs/desktop/RELEASE.md:7`）；打包命令是 `cd apps/desktop && env -u NODE_OPTIONS npm run dist`（`RELEASE.md:11`；`apps/desktop/package.json:12`）；发布后在已安装的学根里点「学根 → 检查更新…」验证（`RELEASE.md:20`）。

**会发生什么**：按 `RELEASE.md` 的步骤摘要，一步一行（细节见对应小节）：
- 第 0 步：跑 `scripts/wiki/update-graph.sh`，把 `docs/wiki/graph-data/` 随版本提交（`RELEASE.md:7`）。
- 第 1 步：工作区干净，`apps/desktop` 与仓库根的全部检查通过（`RELEASE.md:8`）。
- 第 2 步：改 `apps/desktop/package.json` 的 `version`，只增不减（`RELEASE.md:9`；`package.json:3`）。
- 第 3 步：把 `CHANGELOG.md` 的 Unreleased 条目移进新版本标题，另写 `/tmp/xuegen-notes.md` 给用户看（`RELEASE.md:10`）。
- 第 4 步：`npm run dist`，确认 `dist/xuegen-<版本>-arm64-mac.zip` 存在（`RELEASE.md:11`）。
- 第 5 步：提交、打 tag、推送，再跑 `node scripts/ci-green.mjs`（`RELEASE.md:12-13`）。
- 第 6 步：`gh release create` 上传 zip 和 `notes.md`（`RELEASE.md:14-19`）；第 7 步：`gh release view` 与程序内检查验证（`RELEASE.md:20`）。

**规则与限制**：
- `scripts/ci-green.mjs` 等这次提交在 GitHub Actions 上的所有运行结束：默认最多等 20 分钟、每 15 秒查一次；有一个不是 success 就打印 ✗ 并退出 1，超时也退出 1，全绿才退出 0（`scripts/ci-green.mjs:4,10,26-41`）。不绿不发布，先修好再推再跑（`RELEASE.md:13`）。
- 只打 macOS arm64 的 zip，产物名 `xuegen-<版本>-arm64-mac.zip`（`apps/desktop/electron-builder.json:14-17`）；`publish: null`，打包不会自动上传（`:19`）。
- 未签名：`mac.identity` 为 `null`（`electron-builder.json:15`；`RELEASE.md:30`）。配置里没有公证选项（未核实）。

**背后是谁**：发版步骤 [docs/desktop/RELEASE.md](https://github.com/GongJiYang/xuegen/blob/desktop/docs/desktop/RELEASE.md)；CI 关卡 [scripts/ci-green.mjs](https://github.com/GongJiYang/xuegen/blob/desktop/scripts/ci-green.mjs)；打包配置 [apps/desktop/electron-builder.json](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/electron-builder.json)、[apps/desktop/package.json](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/package.json)。

**相关**：[功能清单的「更新与安装」一组](/FEATURES#更新与安装) · [架构图](https://gongjiyang.github.io/xuegen/graph/)
