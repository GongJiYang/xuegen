---
order: 41
---

# 画布

> 本页对应设计稿 [画布主导](/designs)（`canvas-first-1222`）；核对于 2026-12-22，分支 `feat/571-data`。

这一组是独立的画布：侧栏里新建、打开、改名、移到回收站；画布页里写笔记、拖动节点、连线、改标题、删除后撤销。画布是库里的 `.canvas` 文件，放在 `wiki/canvases/` 下，用 JSON Canvas 1.0。

## 侧栏「画布」一组

**在哪、怎么用**：Bear 左侧侧栏「每日必做」之后、「科目」之前是「画布」一组，组标题右边有「＋」（`aria-label` 与悬停都是「新建画布」，`apps/desktop/src/renderer/skins/bear/sidebar-canvases.tsx`）。一张都没有时只显示这一行，没有空说明。每行是一张画布的标题（空标题写「没有标题的画布」），按最近改动时间倒序，先显示 8 张，多的收成「更多 N 张」，点一下展开全部。正在看的那张（在画布页且 `canvasId` 对得上）带选中样式；坏文件的行在标题后面标「打不开」。行尾悬停出「⋯」（`aria-label` 是「<标题> 的更多操作」，带 `aria-expanded`）：改名、移到回收站；改名在行内变输入框，回车或点到别处保存（去掉首尾空白），Esc 取消。画布行和改名输入框的文字和科目文件夹名对齐在同一条左边线（46px），选中底色仍铺满整行。侧栏搜索时画布也按标题一起过滤。侧栏收起成窄条时只显示一个「画布」图标按钮（`IconCanvas`，24×24、线宽 1.6，两个方块一条线），点了展开侧栏。点「＋」建一张空标题画布，打开它，光标进标题框；连点有锁（`apps/desktop/src/renderer/skins/bear/shell-with-sidebar-canvas.tsx` 的 `creatingRef`）。

**会发生什么**：`canvas.list` 在打开侧栏和库文件变化时读一次（`core/canvas/use-canvases.ts` 的 `useCanvases` 与 `useVaultReload`），新建、改名、移到回收站、恢复之后重新读；读失败保留旧列表并把原因记在 `error`。列表扫描 `<库>/wiki/canvases/*.canvas`（`apps/desktop/src/agent/canvas-store.ts` 的 `scanCanvasDir`）：坏文件也列出来（`broken: true`、标题空、节点数 0，时间用文件 mtime），侧栏显示「没有标题的画布」和「打不开」，点了进画布页看原因；时间优先用 `xuegen.updated`，空的话用文件 mtime。点行尾「⋯ → 移到回收站」发 `canvas.trash`，把文件搬到 `<学根目录>/trash/canvases/`（同名已存在就加 `-2`、`-3`…）；不管删的是不是当前这张、在不在画布页，外壳底部都提示「已移到回收站 · 撤销」（提示挂在外壳上，不挂在画布页里）；删的是正在看的那张时自动打开最近的一张（没有就显示「还没有画布」），点「撤销」用 `canvas.trash` 返回的回收站条目 id 调 `canvas.restore` 放回并打开返回的 id。文件被外面（例如 Obsidian）删掉时只显示「这张画布不在了」，不出撤销。侧栏底部「回收站 · N」的 N 是会话回收站条数加画布回收站条数（`apps/desktop/src/renderer/skins/bear/shell-with-sidebar.tsx`）。

**规则与限制**：
- 排序不随本机语言：按 `updated` 时间倒序，同一时间按 id 用 `compareText`；先显示 8 张是固定数 `VISIBLE_COUNT`（`sidebar-canvases.tsx`）。
- 建画布只传空标题和 `subject: null`（`canvas.create`）；新文件名由当天日期生成 `YYYY-MM-DD-NN`，已存在就顺延下一个编号，并避开回收站里已有的 id（含 `-2` 这类后缀的原号）（`canvas-store.ts` 的 `createCanvas`、`canvasIdFor`）。
- 画布不会自动删除，移到回收站只是搬文件；恢复时原 id 已被占用会换一个新号恢复（日期编号顺延同一日期下一个编号，slug 加 `-2` 等后缀），返回新 id，不报错、不覆盖（`canvas-store.ts` 的 `restoreCanvas`）。
- 侧栏的 `broken` 只影响标签和打开后的错误提示，不会自动修文件。

**背后是谁**：侧栏组 [bear/sidebar-canvases.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/sidebar-canvases.tsx)、侧栏接入 [bear/sidebar.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/sidebar.tsx)、外壳 [bear/shell-with-sidebar.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/shell-with-sidebar.tsx)、画布页接线 [bear/shell-with-sidebar-canvas.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/shell-with-sidebar-canvas.tsx)、图标 [bear/side-icons.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/side-icons.tsx)；列表与改名 [core/canvas/use-canvases.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/canvas/use-canvases.ts)、当前画布 [core/canvas/current.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/canvas/current.ts)、文案 [core/canvas/strings.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/canvas/strings.ts)；数据种类 `canvas.list`、`canvas.create`、`canvas.patch`、`canvas.trash`、`canvas.restore`、`canvas.trashList`。
**相关**：[画布页](#画布页) · [回收站里的画布](#回收站里的画布) · [库 lint 与改名](/cli#库-lint-与改名-结构检查新旧布局都认) · [功能清单](/FEATURES) · [架构图](https://gongjiyang.github.io/xuegen/graph/)

## 画布页

**在哪、怎么用**：侧栏点一张画布或「＋」进画布页；标题栏中间写「画布」，左上角画布标题用 14px 加粗（`--fs-2`、600、`var(--ink)`），空标题占位用 `var(--soft)`，左边和顶栏的「画布」文字对齐；右上角按钮是「返回对话」（`learningStrings.returnChat`），点了回原来的会话，不调 `onPick` 也不切回总控。进入画布页不调用 `view.onToday()`（与流程与设定页一样，`shell-with-sidebar.tsx` 的 `goPage`），右侧学习栏隐藏（`.bear-study-slot` 带 `hidden`），内容区去掉内边距和滚动条；直接停在画布页（或流程与设定页）且总控是当前会话时，侧栏数据还没到就在外壳里挂一个 `hidden` 的总控面板送数据，数据到了也保持挂着，界面上看不到也 Tab 不到（`skin.css` 的 `[data-page="canvas"] .bear-pb-area` 与 `.bear-body:has(> .bear-canvas)`）。上次看的画布记在 `localStorage` 的 `xuegen.canvas.current`（读写包 try/catch，`core/canvas/current.ts`）；记着的那张不在列表里就换最近的一张；一张都没有时显示「还没有画布」和「新建画布」主按钮。画布标题点一下变输入框，回车或失焦保存，Esc 取消；空着也行，占位「没有标题的画布」；悬停有底色。右上角浮条是「−」、当前百分比（点回 100%）、「＋」、「看全部」。空画布中间有淡字「双击任意处，写一条笔记」，有节点后消失，不挡鼠标（`pointer-events:none`）。加载超过 300ms 才显示「读取中」，读得快就不闪。

**会发生什么**：
- 节点：`xuegen.kind` 为 `note` 的用现有笔记节点（小标题在画布页写「笔记」，文本框、形状、颜色、× 删除）；画布页里没上色的笔记不画左边色条，圆点用 `var(--faint)`，上了色才显示颜色；其它 `kind`（`material` / `card` / `answer`）画成只读节点：有 `file`（或 `type: "file"`）显示文件名，有 `url`（或 `type: "link"`）显示网址，有 `text` 用 Markdown 组件渲染，其余显示纯文本（`bear/canvas-page-nodes.tsx`、`core/canvas/page-model.ts` 的 `fileNameOf`）。
- 拖动与视野：拖节点标题栏移动，松手只发一个位置补丁（坐标取整）；拖空白平移，滚轮平移，⌘ / Ctrl + 滚轮缩放；缩放夹在 30%–160%（`core/lesson-canvas/viewport.ts` 的 `SCALE_MIN` / `SCALE_MAX`），「−」「＋」按 1.2 倍围绕视口中心缩放。每张画布的视野写在 `localStorage` 的 `xuegen.canvas.view.<id>`（`{x, y, scale}`，读时校验有限数和 `scale > 0`，读写包 try/catch，`core/canvas/view-store.ts`）；下次打开还在原处；没有记录时有节点就「看全部」，空画布回到 100% 并把原点放到视口中央。「看全部」把节点缩放到视口内（最大 100%）。
- 连线：从节点手柄拖到另一节点建一条 `xuegen.by: "user"` 的线（同方向已有线、自己连自己、拖回起点都不建）；画布页里连完不自动选中，点线才出工具条；上课画布照旧自动选中；浮条可改颜色、加字 / 改字（最多 80 字）、删除这条线；选中线按 Delete / Backspace 也删（不在输入框里时）。`flow` 的线画成灰线（`skin.css` 的 `.bear-canvas-edge[data-kind="flow"]`），画布页里没上色的连线也用同样的灰、更粗一点，不用蓝；`user` 和 `ai` 的线都按手动连线画（`core/canvas/page-model.ts` 的 `pageEdges` / `pageLinks`）；现有数据里的 `flow` 线只读显示，新连线一律写 `by: "user"`。
- 新建与删除：双击空白处新建一条笔记（`shape: "box"`，位置是双击点往左上偏 100×20，`bear/canvas-double-click.ts`），自动选中并聚焦文本框；选中节点按 Delete / Backspace（不在输入框、下拉框、可编辑区里）删掉；Esc 取消选中。删除笔记后底部中间出提示「笔记删掉了 · 撤销」，非笔记出「删掉了 · 撤销」，6 秒后自动消失；点「撤销」用 `restorePatch` 把节点按原位和原来的连线一起放回。点节点上的 × 也是同一条删除路径。
- 节点工具条（`CanvasNodeTool` 的 `mode="page"`）：所有节点给 6 个颜色 +「不上色」和「删除」；只有笔记节点多给「方框 / 胶囊 / 便签」三个形状；不给「由这节新建节点」，也不给「放回自动排」。
- 出错：读文件时找不到画布（`useCanvasDoc` 的 `status === "missing"`）显示「这张画布不在了」；坏文件或读失败显示「这张画布打不开：<原因>」和「再试一次」，这时不显示标题和节点，不能编辑。已经打开后保存失败，画布底部出一条 `.bear-card bear-card--sm`（`role="status"`），写失败原因和「再试一次」，点「再试一次」把队首补丁重发。

**规则与限制**：
- 所有修改先在本地用 `applyCanvasPatch` 立即生效，再经数据通道按顺序一次发一个补丁（`core/canvas/use-canvas-doc.ts`）；位置补丁不防抖，文字补丁停 500ms 再发（`TEXT_PATCH_DELAY_MS`），连续同一节点的位置 / 文字补丁合并；发送失败的补丁留在队首，显示原因，可重试；换画布、卸载、页面 `pagehide` 时立即把剩下的发出去；旧画布迟到的回应按 ticket 丢弃，不串到新画布。补丁被服务端应用后返回的文档再叠上还没发的补丁（`replayPatches`）。
- 画布页只支持笔记节点的编辑；其它 `kind` 是只读占位；`xuegen.shape` 不是 `box` / `pill` / `sticky` 时按 `box` 读。
- 标题保存走 `canvas.patch` 的 `title`，失败退回原标题（`bear/canvas-page-actions.ts` 的 `saveTitle`）；标题上限 80 字。
- 读文件时 `error` 与 `missing` 区分：主进程报「找不到画布。」算 `missing`，其它错误（例如「画布文件损坏：…」）算 `error`（`use-canvas-doc.ts` 的 `isMissingError`）。
- 「看全部」留 40px 边距、最小缩到 30%、最大 100%（`fitAll`）；视野每次变化都写 `localStorage`，不写库。

**背后是谁**：界面 [bear/canvas-page.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/canvas-page.tsx)、[bear/canvas-page-canvas.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/canvas-page-canvas.tsx)、[bear/canvas-page-parts.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/canvas-page-parts.tsx)、[bear/canvas-page-tools.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/canvas-page-tools.tsx)、[bear/canvas-page-nodes.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/canvas-page-nodes.tsx)、[bear/canvas-page-actions.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/canvas-page-actions.ts)、[bear/canvas-page-view.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/canvas-page-view.ts)；复用 [bear/canvas-nodes.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/canvas-nodes.tsx)（`NoteNode`）、[bear/canvas-edges.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/canvas-edges.tsx)、[bear/canvas-node-tool.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/canvas-node-tool.tsx)、[bear/canvas-link-tool.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/canvas-link-tool.tsx)、[bear/canvas-double-click.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/canvas-double-click.ts)、[bear/canvas-link-drag.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/canvas-link-drag.ts)、[bear/canvas-view-drag.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/canvas-view-drag.ts)、[bear/canvas-view-hooks.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/canvas-view-hooks.ts)；逻辑 [core/canvas/use-canvas-doc.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/canvas/use-canvas-doc.ts)、[core/canvas/doc-view.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/canvas/doc-view.ts)、[core/canvas/page-model.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/canvas/page-model.ts)、[core/canvas/patch-queue.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/canvas/patch-queue.ts)、[core/canvas/view-store.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/canvas/view-store.ts)、[core/canvas/current.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/canvas/current.ts)、[core/canvas/strings.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/canvas/strings.ts)；数据种类 `canvas.read`、`canvas.patch`。
**相关**：[侧栏「画布」一组](#侧栏「画布」一组) · [回收站里的画布](#回收站里的画布) · [上课视图](/course#上课视图) · [库 lint 与改名](/cli#库-lint-与改名-结构检查新旧布局都认) · [架构图](https://gongjiyang.github.io/xuegen/graph/)

## 回收站里的画布

**在哪、怎么用**：侧栏最下面「回收站 · N」进回收站页（`apps/desktop/src/renderer/skins/bear/trash-page.tsx`）；会话列表下面多一组「画布」，有画布才显示，标题下写「画布一直留着，直到你恢复」，每行是画布标题（空标题写「没有标题的画布」）和「恢复」按钮。恢复中按钮禁用；失败显示原因。会话为空但有画布时不显示「回收站是空的」；两组都有时会话组上面加小标题「会话」；两组之间留 `--sp-6`，组标题比页标题小一级。

**会发生什么**：点「恢复」调 `canvas.restore`，把 `<学根目录>/trash/canvases/<id>.canvas` 搬回 `<库>/wiki/canvases/`；原号被占用就换成新号，返回新 id，界面用返回的 id 打开它；同时重新拉画布回收站列表，并触发外壳重拉会话与画布列表（`onRestored`，`shell-with-sidebar.tsx`）。恢复出来的画布重新出现在侧栏「画布」一组里。

**规则与限制**：
- 画布不会自动删除：移到回收站只是改位置，没有过期天数（与会话回收站的 30 天不同），页面上写「画布一直留着，直到你恢复」。
- 原 id 已被占用时换一个新号恢复，不会覆盖现有画布；画布目录不能是符号链接或指向库外（`agent/canvas-fs.ts` 的 `assertDirSafe` / `canvasTarget`）。
- 移入回收站时重名会加 `-2` 等后缀，因此同一张画布可能以新 id 出现在回收站里；回收站列表只扫 `<学根目录>/trash/canvases` 下的 `.canvas`（`listTrashedCanvases`），坏文件也会列出（标题空、`broken`）。

**背后是谁**：回收站页 [bear/trash-page.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/trash-page.tsx)、画布回收站 hook [core/canvas/use-canvas-trash.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/canvas/use-canvas-trash.ts)、搬入搬出 [agent/canvas-store.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/agent/canvas-store.ts)、[agent/canvas-fs.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/agent/canvas-fs.ts)；数据种类 `canvas.trashList`、`canvas.restore`、`canvas.trash`。
**相关**：[侧栏「画布」一组](#侧栏「画布」一组) · [画布页](#画布页) · [回收站](/sessions#回收站) · [功能清单](/FEATURES) · [架构图](https://gongjiyang.github.io/xuegen/graph/)

## 画布文件与数据层

**在哪、怎么用**：画布是库里的普通文件 `<库>/wiki/canvases/<id>.canvas`，JSON Canvas 1.0；学根自己的字段放在顶层 `xuegen` 和每个节点 / 连线的 `xuegen` 键下。库检查 `vault-lint` 只许这个目录放 `.canvas` 文件并检查内容是合法 JSON，见[库 lint 与改名](/cli#库-lint-与改名-结构检查新旧布局都认)。

**会发生什么**：
- 文档结构：`nodes`（`id`、`type`：`text` / `file` / `link`、`x`、`y`、`width`、`height`，可选 `color` / `text` / `file` / `url`、`xuegen.kind`：`note` / `material` / `card` / `answer` 及其它 `xuegen` 字段）、`edges`（`id`、`fromNode`、`toNode`，可选 `label` / `color`、`xuegen.by`：`flow` / `ai` / `user`，`why`）；文档 `xuegen` 有 `version: 1`、`title`、`subject`、`created`、`updated`（`shared/canvas-doc-types.ts`）。
- 读写：主进程经 `canvasesRun` 分发 `canvas.*`（`main/data/canvases.ts`、`main/data/handler.ts`）；没配知识库时报「未配置知识库：请在终端运行 xuegen 并完成初始化。」；写文件用同目录临时文件 + rename（`writeAtomic`），每张画布一把 `.id.lock` 锁（最多等 2 秒，10 秒算过期锁，超时报「画布正在被另一处写，稍后再试」，`agent/canvas-fs.ts` 的 `withLock`）。
- 补丁：`applyCanvasPatch` 支持加 / 改 / 删节点、加 / 改 / 删连线、改标题和 `subject`；删节点会一起删掉连着它的连线；同一对节点、同一种 `by` 的重复连线跳过，自己连自己的边跳过；不认识的顶层、节点、连线字段按原样保留并写回（`rest`），列表顺序也保留（`shared/canvas-doc.ts`、`shared/canvas-doc-patch.ts`）。
- 上限：节点（含不认识的原始节点）2000 个、连线 4000 条、单个节点文字 20000 字、标题 80 字（`CANVAS_NODE_LIMIT` 等）；超限返回中文原因，不写文件。
- 解析失败（不是合法 JSON、缺 `nodes` / `edges` 数组等）读文件报「画布文件损坏：<原因>」，列表里标 `broken`（`canvas-store.ts` 的 `readCanvas`、`scanCanvasDir`）。

**规则与限制**：
- 画布 id 只能是日期编号（`YYYY-MM-DD-NN`）或小写字母数字连字符的 slug，不能带 `/`、`..`（`isCanvasId`）；画布路径必须在 `wiki/canvases/` 里，目录不能是符号链接、不能指向库外（`canvas-fs.ts`）。
- 画布列表按 `updated` 倒序，`updated` 空时用文件 mtime；`canvas.patch` 只有内容真的变了才改 `updated` 并写文件（`applyCanvasPatch` 的 `changed`）。
- 画布数据只走 `canvas.*` 数据通道，没有脚本命令。
- 本地界面状态只在浏览器存储里：当前画布 `xuegen.canvas.current`、每张视野 `xuegen.canvas.view.<id>`、当前页 `xuegen.nav.page`（`core/canvas/current.ts`、`view-store.ts`、`core/nav/use-nav-page.ts`）；这些丢了不影响库里的画布文件。

**背后是谁**：格式与补丁 [shared/canvas-doc.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/shared/canvas-doc.ts)、[shared/canvas-doc-types.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/shared/canvas-doc-types.ts)、[shared/canvas-doc-patch.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/shared/canvas-doc-patch.ts)；主进程读写 [agent/canvas-store.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/agent/canvas-store.ts)、[agent/canvas-fs.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/agent/canvas-fs.ts)、[main/data/canvases.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/main/data/canvases.ts)；渲染层状态 [core/canvas/](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/canvas/README.md)；数据种类 `canvas.list`、`canvas.read`、`canvas.create`、`canvas.patch`、`canvas.trash`、`canvas.trashList`、`canvas.restore`。
**相关**：[侧栏「画布」一组](#侧栏「画布」一组) · [画布页](#画布页) · [回收站里的画布](#回收站里的画布) · [库 lint 与改名](/cli#库-lint-与改名-结构检查新旧布局都认) · [数据通道本体](/cli) · [架构图](https://gongjiyang.github.io/xuegen/graph/)
