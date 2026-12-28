---
order: 41
---

# 画布

> 本页对应设计稿 [画布主导](/designs)（`canvas-first-1222`）；核对于 2026-12-22，分支 `feat/571-data`。

这一组是独立的画布：侧栏里新建、打开、改名、移到回收站；画布页里写笔记、拖动节点、连线、改标题、删除后撤销。画布是库里的 `.canvas` 文件，放在 `wiki/canvases/` 下，用 JSON Canvas 1.0。

## 侧栏「画布」一组

**在哪、怎么用**：Bear 左侧侧栏「每日必做」之后、「科目」之前是「画布」一组，组标题右边有「＋」（`aria-label` 与悬停都是「新建画布」，`apps/desktop/src/renderer/skins/bear/sidebar-canvases.tsx`）。一张都没有时只显示这一行，没有空说明。这一组只列自己建的画布，科目画布不在这里；点侧栏「科目」里的名字打开那一科的画布。例外：画布标着的科目在侧栏「科目」里已经没有对应的一行（科目删了或改了名）时仍列在这里，免得画布找不到；科目清单还没读到时先不列，免得闪一下。点科目名字时，列表里已有这科 `home: true` 的画布就直接打开、不发请求；没有才发 `canvas.openSubject`，成功后重读列表再打开，新建的看全部、原有的视野不动；等的时候再点同一科不重复发，去点别的科目、别的画布或别的页后晚到的结果不把人拉走；失败留在原来那页，外壳提示条写「这科的画布打不开：<原因>」，再点能重试（`core/canvas/use-subject-canvas.ts`）。每行是一张画布的标题（空标题写「没有标题的画布」），按最近改动时间倒序，先显示 8 张，多的收成「更多 N 张」，点一下展开全部。正在看的那张（在画布页且 `canvasId` 对得上）带选中样式；坏文件的行在标题后面标「打不开」。行尾悬停出「⋯」（`aria-label` 是「<标题> 的更多操作」，带 `aria-expanded`）：改名、移到回收站；改名在行内变输入框，回车或点到别处保存（去掉首尾空白），Esc 取消。画布行和改名输入框的文字和科目文件夹名对齐在同一条左边线（46px），选中底色仍铺满整行。侧栏搜索时画布也按标题一起过滤。侧栏收起成窄条时只显示一个「画布」图标按钮（`IconCanvas`，24×24、线宽 1.6，两个方块一条线），点了展开侧栏。点「＋」建一张空标题画布，打开它，光标进标题框；连点有锁（`apps/desktop/src/renderer/skins/bear/shell-with-sidebar-canvas.tsx` 的 `creatingRef`）。

**会发生什么**：`canvas.list` 在打开侧栏和库文件变化时读一次（`core/canvas/use-canvases.ts` 的 `useCanvases` 与 `useVaultReload`），新建、改名、移到回收站、恢复之后重新读；读失败保留旧列表并把原因记在 `error`。列表扫描 `<库>/wiki/canvases/*.canvas`（`apps/desktop/src/agent/canvas-store.ts` 的 `scanCanvasDir`）：坏文件也列出来（`broken: true`、标题空、节点数 0，时间用文件 mtime），侧栏显示「没有标题的画布」和「打不开」，点了进画布页看原因；时间优先用 `xuegen.updated`，空的话用文件 mtime。点行尾「⋯ → 移到回收站」发 `canvas.trash`，把文件搬到 `<学根目录>/trash/canvases/`（同名已存在就加 `-2`、`-3`…）；不管删的是不是当前这张、在不在画布页，外壳底部都提示「已移到回收站 · 撤销」（提示挂在外壳上，不挂在画布页里）；删的是正在看的那张时自动打开最近的一张（没有就显示「还没有画布」），点「撤销」用 `canvas.trash` 返回的回收站条目 id 调 `canvas.restore` 放回并打开返回的 id。文件被外面（例如 Obsidian）删掉时只显示「这张画布不在了」，不出撤销。侧栏底部「回收站 · N」的 N 是会话回收站条数加画布回收站条数（`apps/desktop/src/renderer/skins/bear/shell-with-sidebar.tsx`）。

**规则与限制**：
- 排序不随本机语言：按 `updated` 时间倒序，同一时间按 id 用 `compareText`；先显示 8 张是固定数 `VISIBLE_COUNT`（`sidebar-canvases.tsx`）。
- 建画布只传空标题和 `subject: null`（`canvas.create`）；新文件名由当天日期生成 `YYYY-MM-DD-NN`，已存在就顺延下一个编号，并避开回收站里已有的 id（含 `-2` 这类后缀的原号）（`canvas-store.ts` 的 `createCanvas`、`canvasIdFor`）。
- 画布不会自动删除，移到回收站只是搬文件；恢复时原 id 已被占用会换一个新号恢复（日期编号顺延同一日期下一个编号，slug 加 `-2` 等后缀），返回新 id，不报错、不覆盖（`canvas-store.ts` 的 `restoreCanvas`）。
- 侧栏的 `broken` 只影响标签和打开后的错误提示，不会自动修文件。

**背后是谁**：侧栏组 [bear/sidebar-canvases.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/sidebar-canvases.tsx)、侧栏接入 [bear/sidebar.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/sidebar.tsx)、侧栏接线 [bear/shell-sidebar-wiring.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/shell-sidebar-wiring.ts)、外壳 [bear/shell-with-sidebar.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/shell-with-sidebar.tsx)、画布页接线 [bear/shell-with-sidebar-canvas.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/shell-with-sidebar-canvas.tsx)、图标 [bear/side-icons.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/side-icons.tsx)；列表与改名 [core/canvas/use-canvases.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/canvas/use-canvases.ts)、按科目打开 [core/canvas/use-subject-canvas.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/canvas/use-subject-canvas.ts)、当前画布 [core/canvas/current.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/canvas/current.ts)、文案 [core/canvas/strings.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/canvas/strings.ts)；数据种类 `canvas.list`、`canvas.create`、`canvas.patch`、`canvas.trash`、`canvas.restore`、`canvas.trashList`、`canvas.openSubject`。
**相关**：[画布页](#画布页) · [回收站里的画布](#回收站里的画布) · [库 lint 与改名](/cli#库-lint-与改名-结构检查新旧布局都认) · [功能清单](/FEATURES) · [架构图](https://gongjiyang.github.io/xuegen/graph/)

## 画布页

**在哪、怎么用**：侧栏点一张画布、点「＋」或点侧栏科目名字进画布页；标题栏中间写「画布」，正在看的画布是科目画布（`home: true`）时改写科目名（科目删了或改名找不到时用画布标题），左上角画布标题用 14px 加粗（`--fs-2`、600、`var(--ink)`），空标题占位用 `var(--soft)`，左边和顶栏文字对齐；右上角按钮是「返回对话」（`learningStrings.returnChat`），点了回原来的会话，不调 `onPick` 也不切回总控，自己建的画布照旧；科目画布上这个按钮换成「科目资料」（`subjectStrings.materialsTop`），点了打开这一科的科目页。所有画布页都不显示「上下文 N%」（顶栏的 `ContextButton` 和「⋯」菜单里那一项都没有，`ShellProps.hideContext`），其他页不变。进入画布页不调用 `view.onToday()`（与流程与设定页一样，`shell-with-sidebar.tsx` 的 `goPage`），右侧学习栏隐藏（`.bear-study-slot` 带 `hidden`），内容区去掉内边距和滚动条；直接停在画布页（或流程与设定页）且总控是当前会话时，侧栏数据还没到就在外壳里挂一个 `hidden` 的总控面板送数据，数据到了也保持挂着，界面上看不到也 Tab 不到（`skin.css` 的 `[data-page="canvas"] .bear-pb-area` 与 `.bear-body:has(> .bear-canvas)`）。上次看的画布记在 `localStorage` 的 `xuegen.canvas.current`（读写包 try/catch，`core/canvas/current.ts`）；记着的那张不在列表里就换最近的一张；一张都没有时显示「还没有画布」和「新建画布」主按钮。画布标题点一下变输入框，回车或失焦保存，Esc 取消；空着也行，占位「没有标题的画布」；悬停有底色。右上角浮条最前面是「＋ 资料」（点开菜单：从电脑选 / 从学房选 / 贴网址），后面是「−」、当前百分比（点回 100%）、「＋」、「整理」、「看全部」。空画布中间是一块「想学什么，放进来」：一行「书、论文、网页都行；把文件拖到这里」、三个次要按钮「从电脑选」「从学房选」「贴网址」、下面小字「也可以双击空白处，先写一条笔记」；有任何节点或占位卡后消失，不挡鼠标（`pointer-events:none`）。加载超过 300ms 才显示「读取中」，读得快就不闪。

**会发生什么**：
- 节点：`xuegen.kind` 为 `note` 的用现有笔记节点（文本框、形状、颜色、× 删除；非胶囊笔记小标题在画布页写「笔记」，胶囊笔记（组标题）宽 480、近看只留 ×、文字居左单行，仍是普通笔记，能改字、能删）；画布页里没上色的笔记和资料卡不画左边色条，圆点用 `var(--faint)`，上了色才显示颜色；`material` 用资料卡（`bear/material-node.tsx`，见[放资料](#放资料)）；`kind: "card"` 且带 `xuegen.card` 的用讲解卡（`bear/canvas-lesson-node.tsx`，见[点小节就讲](#点小节就讲)）；`kind: "answer"` 且带合法 `xuegen.answer` 的用回答卡（`bear/canvas-answer-node.tsx`，见[在卡上提问](#在卡上提问)）；其它 `kind`（没有 `xuegen.card` 的 `card`、字段不全的 `answer` 或缺少资料字段的旧节点）画成只读节点：有 `file`（或 `type: "file"`）显示文件名，有 `url`（或 `type: "link"`）显示网址，有 `text` 用 Markdown 组件渲染，其余显示纯文本（`bear/canvas-page-nodes.tsx`、`core/canvas/page-model.ts` 的 `fileNameOf`）。
- 拖动与视野：拖节点标题栏移动，松手只发一个位置补丁（坐标取整）；拖空白平移，滚轮平移，鼠标停在哪都行；长目录、长汇报滚它们自己，⌘ / Ctrl + 滚轮缩放；画布页缩放夹在 10%–160%（`core/lesson-canvas/viewport.ts` 的 `CANVAS_PAGE_SCALE_MIN` / `SCALE_MAX`；上课画布仍是 30%），「−」「＋」按 1.2 倍围绕视口中心缩放。每张画布的视野写在 `localStorage` 的 `xuegen.canvas.view.<id>`（`{x, y, scale}`，读时校验有限数和 `scale > 0`，读写包 try/catch，`core/canvas/view-store.ts`）；下次打开还在原处；没有记录时有节点就「看全部」，空画布回到 100% 并把原点放到视口中央。「看全部」把节点缩放到视口内（最大 100%、最小 10%），四边留白上 72、左右 32，下边提问开着时 120、提问关着时 48，内容比视口小时在留白内上下左右居中（`core/lesson-canvas/viewport.ts` 的 `fitAllIn`）。
- 连线：从节点手柄拖到另一节点建一条 `xuegen.by: "user"` 的线（同方向已有线、自己连自己、拖回起点都不建）；画布页里连完不自动选中，点线才出工具条；上课画布照旧自动选中；浮条可改颜色、加字 / 改字（最多 80 字）、删除这条线；线的工具条跟着线中点：中点不在可见区里就不显示、不再夹到边上，显示时不碰标题和右上角浮条；选中线按 Delete / Backspace 也删（不在输入框里时）。`flow` 的线画成灰线（`skin.css` 的 `.bear-canvas-edge[data-kind="flow"]`），画布页里没上色的连线用 `var(--gray-8)`（深色也看得清）、更粗一点，不用蓝；`user` 和 `ai` 的线都按手动连线画（`core/canvas/page-model.ts` 的 `pageEdges` / `pageLinks`）；现有数据里的 `flow` 线只读显示，新连线一律写 `by: "user"`。看某条线：鼠标停在线、线上的字或卡片小标上 150ms，这条线和两头的卡片保持清楚，其它卡片、线和标签淡到 25%，这条线临时画到卡片上面并播放画线动画，固定后终点卡有一圈光和沿线走的光点；移开 120ms 后恢复，120ms 内回到同一条线不恢复；直接移到另一条线要等新的停满 150ms 才换，中间不恢复成全亮；按住鼠标键、正在拖动 / 平移时不计时，悬停中按下鼠标（不是按在线、字或小标上）立刻恢复；键盘焦点落在标签或小标上也按悬停算。点中的线就是固定（固定优先于悬停，固定时悬停别的线没反应），Esc、点空白或点别的卡取消，平移缩放不取消，从手柄开始拖新线也清掉固定；从悬停变成固定同一条线不重放画线动画。`flow` 灰线在画布页也能悬停、点中固定，但没有改色 / 改字工具条和理由小卡，按 Delete / Backspace 不删也不清选中。线被删、正在挪动或一头的卡还没量到尺寸时不进入并自动恢复。远看时线、光点和能点中的范围按 `--far-k` 反比放大，屏幕上线宽和 12px 命中范围不变；系统设了「减少动态效果」时线直接完整画出，没有光点、终点光圈和过渡。
- 新建与删除：双击空白处新建一条笔记（`shape: "box"`，位置是双击点往左上偏 100×20，`bear/canvas-double-click.ts`），自动选中并聚焦文本框；远看时双击空白不新建笔记；双击卡片（任何种类，笔记输入框里除外）放大到 100% 并把这张卡移到顶边离画布顶 64px、左右居中（有过渡），概念卡、讲解卡、回答卡、资料卡双击放大后清掉这次双击带出的选区，拖选文字、三击选段照旧；近看时双击讲解卡 / 资料卡也这样，双击笔记照旧是编辑，选中卡按 Enter 同样放大，远看时悬停卡片显示手形和 `title`「双击放大」；选中节点按 Delete / Backspace（不在输入框、下拉框、可编辑区里）删掉；Esc 取消选中。删除笔记后底部中间出提示「笔记删掉了 · 撤销」，资料节点出「拿掉了 · 撤销（文件还在库里）」，其它非笔记出「删掉了 · 撤销」，6 秒后自动消失；点「撤销」用 `restorePatch` 把节点按原位和原来的连线一起放回。点节点上的 × 也是同一条删除路径。
- 节点工具条（`CanvasNodeTool` 的 `mode="page"`）：所有节点给 6 个颜色 +「不上色」和「删除」；只有笔记节点多给「方框 / 胶囊 / 便签」三个形状；不给「由这节新建节点」，也不给「放回自动排」；远看时选中卡不出节点工具条，连线圆点也不出。工具条跟着选中的卡走：卡露在可见区里的部分宽不到 120 或高不到 60（包括完全移出画面）就不显示，回到画面再出现，选中状态和底部「正在看：…」不变；左右按卡露出部分的中间居中，并整条夹在画布里（四周留 8）；上下依次试卡上方 8px（可以占用顶部那一行，但不碰画布标题和右上角浮条，各留 8）、卡下方 8px（要在底部输入框以上，不碰「学根找的」小卡以外的浮层）、都不行时贴在顶部那一行下面 8px；工具条大小、标题和右上角浮条的矩形都量真实的，标题改名或窗口变宽变窄后重算，平移缩放停下后算一次，第一帧没量到先隐藏一帧，不来回跳（`core/canvas/node-tool-place.ts`）。
- 出错：读文件时找不到画布（`useCanvasDoc` 的 `status === "missing"`）显示「这张画布不在了」；坏文件或读失败显示「这张画布打不开：<原因>」和「再试一次」，这时不显示标题和节点，不能编辑。已经打开后保存失败，画布底部出一条 `.bear-card bear-card--sm`（`role="status"`），写失败原因和「再试一次」，点「再试一次」把队首补丁重发。

**规则与限制**：
- 所有修改先在本地用 `applyCanvasPatch` 立即生效，再经数据通道按顺序一次发一个补丁（`core/canvas/use-canvas-doc.ts`）；位置补丁不防抖，文字补丁停 500ms 再发（`TEXT_PATCH_DELAY_MS`），连续同一节点的位置 / 文字补丁合并；发送失败的补丁留在队首，显示原因，可重试；换画布、卸载、页面 `pagehide` 时立即把剩下的发出去；旧画布迟到的回应按 ticket 丢弃，不串到新画布。补丁被服务端应用后返回的文档再叠上还没发的补丁（`replayPatches`）。
- 画布页只支持笔记节点的编辑；资料卡的小节清单只读，讲解卡和回答卡正文可选中复制但不能改，其它 `kind` 是只读占位；资料卡的展开状态只记在界面里，不写文件；`xuegen.shape` 不是 `box` / `pill` / `sticky` 时按 `box` 读。
- 标题保存走 `canvas.patch` 的 `title`，失败退回原标题（`bear/canvas-page-actions.ts` 的 `saveTitle`）；标题上限 80 字。
- 读文件时 `error` 与 `missing` 区分：主进程报「找不到画布。」算 `missing`，其它错误（例如「画布文件损坏：…」）算 `error`（`use-canvas-doc.ts` 的 `isMissingError`）。
- 「看全部」四边留白上 72、左右 32，下边提问开着时 120、提问关着时 48，内容居中，最小缩到 10%、最大 100%（`fitAllIn`）；缩放不超过 40% 时画布根带 `data-far`，跟平移缩放同一处写 CSS 变量 `--far-k`（1 / 当前缩放，不触发 React 重画），远看的字号和边都按它算、屏幕上不随缩放变。讲解卡远看显示标题（屏幕上 15px、600、最多 3 行）加小结（`xuegen.summary`，没有就用第一段第一句，去掉 `$…$` 和反引号，屏幕上 12px、`var(--soft)`、行高 1.5，填到卡片底边前为止，超出省略号不露半行），缩放不超过 20% 时只留标题；概念卡远看至少显示标题（屏幕上 15px、600、最多 3 行，放不下改 13px 单行省略），有余地再显示定义（规则同讲解卡小结）；资料卡远看显示标题加一行「N 节 · 讲过 M 节」（一节没讲只写「N 节」，没有目录写页数）；回答卡远看和讲解卡一样显示标题加小结，左上角一个小「问」字区分；笔记远看显示文字（屏幕上 13px，单行省略，组标题的胶囊宽 480、尽量显示全）；卡片占的高宽与近看时一致，不量尺寸、不回写卡片高度；远看时卡片底色用 `var(--pane-2)`、边是屏幕上 1px 连续的 `var(--rule)`（选中 2px 强调色）、去掉投影，连线屏幕上 1.5px，背景点阵不显示；讲解卡的正文、想一想、按钮隐藏，资料卡的说明、清单、按钮隐藏。第一次打开有节点时也走这一条；视野每次变化都写 `localStorage`，不写库。

**背后是谁**：界面 [bear/canvas-page.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/canvas-page.tsx)、[bear/canvas-page-canvas.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/canvas-page-canvas.tsx)、[bear/canvas-page-parts.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/canvas-page-parts.tsx)、[bear/canvas-page-tools.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/canvas-page-tools.tsx)、[bear/canvas-page-nodes.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/canvas-page-nodes.tsx)、[bear/canvas-page-actions.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/canvas-page-actions.ts)、[bear/canvas-page-view.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/canvas-page-view.ts)、[bear/canvas-edge-spotlight.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/canvas-edge-spotlight.tsx)；复用 [bear/canvas-nodes.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/canvas-nodes.tsx)（`NoteNode`）、[bear/canvas-edges.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/canvas-edges.tsx)、[bear/canvas-node-tool.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/canvas-node-tool.tsx)、[bear/canvas-link-tool.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/canvas-link-tool.tsx)、[bear/canvas-double-click.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/canvas-double-click.ts)、[bear/canvas-link-drag.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/canvas-link-drag.ts)、[bear/canvas-view-drag.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/canvas-view-drag.ts)、[bear/canvas-view-hooks.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/canvas-view-hooks.ts)；逻辑 [core/canvas/use-canvas-doc.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/canvas/use-canvas-doc.ts)、[core/canvas/doc-view.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/canvas/doc-view.ts)、[core/canvas/page-model.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/canvas/page-model.ts)、[core/canvas/patch-queue.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/canvas/patch-queue.ts)、[core/canvas/view-store.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/canvas/view-store.ts)、[core/canvas/current.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/canvas/current.ts)、[core/canvas/strings.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/canvas/strings.ts)、[core/canvas/edge-focus.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/canvas/edge-focus.ts)；数据种类 `canvas.read`、`canvas.patch`。
**相关**：[侧栏「画布」一组](#侧栏「画布」一组) · [回收站里的画布](#回收站里的画布) · [上课视图](/course#上课视图) · [库 lint 与改名](/cli#库-lint-与改名-结构检查新旧布局都认) · [架构图](https://gongjiyang.github.io/xuegen/graph/)

## 查看模式

**在哪、怎么用**：画布页右上角浮条最右边是「查看」按钮（眼睛图标 + 「查看」，`title`「只看不改 ⌘L」，`aria-pressed` 表示开没开）；快捷键 ⌘L 切换，焦点在输入框里也管用，有弹框时不拦，对话式、总控等没有画布的页面不拦。开没开只存在 `core/canvas/view-mode.ts` 一处：画布页记 `localStorage` 的 `xuegen.canvas.viewMode.page`，上课画布记 `xuegen.canvas.viewMode.lesson`，读写包 try/catch，坏值当没开，第一次是关的；同类画布共用，换画布、重开学根都还在，两种画布互不影响。打开的那一刻清掉选中的卡和线、工具条收起、正在拖的放下，画布位置和缩放不变。

**开着时什么不能做**：不能拖卡片、不能从圆点拉连线、点卡片或点线不选中；双击空白不新建；Delete / Backspace 不删；往画布页拖文件不放；滚轮只上下走（左右的量丢掉），捏合、⌘ / Ctrl + 滚轮不缩放但拦掉默认行为；鼠标在画布世界 `.bear-canvas-world` 里竖着滚一律移动画布，卡片里能竖滚的列表和输入框不抢，横着滑时里面能横滚的代码块自己滚、否则什么都不动；浮在上面的长列表照旧滚自己，滚到头不带动画布。选中文字不弹浮条（⌘C 照常），笔记文字只读、× 不显示，鼠标经过不冒出「问」和连线圆点（样式隐藏，不在每段里判断）。按住空白处拖仍能四面移动。

**什么照常**：点原书页码、术语小卡、「想一想」作答、目录跳转、缩放按钮、「看全部」、双击卡片放大。

**画面只剩正文**：不显示「问学根」、「＋ 资料」、插件、「整理」，留标题、缩放、「看全部」和「查看」；照样看得见报错、⌘J 叫出来的输入框（用完收回，又不显示）。关掉查看后这些都回来。

**相关**：[画布页](#画布页) · [上课视图](/course#上课视图) · [架构图](https://gongjiyang.github.io/xuegen/graph/)

## 插件

**在哪、怎么用**：画布页右上角浮条里，「＋ 资料」后面、「−」前面是「插件」按钮（`bear/canvas-plugins-menu.tsx`，文案在 `core/canvas/plugins-strings.ts`）；空画布和远看时都在。点开是一张 `.bear-pop` 弹出卡，右对齐、离按钮 6px、宽 340，最高不超过画布可用高度、里面自己滚。内容从上到下是标题「这张画布的插件」（`--fs-2`、600）、一行「只管这一张。关掉以后，已有的卡片都留着。」（`--fs-1`、`--soft`），然后按固定顺序列出四个插件：讲课、提问、自动连线、找资料。每行是普通行（整行可点），左边是名字（`--fs-1b`、600）和说明（`--fs-1`、`--soft`），右边是带 `role="switch"`、`aria-checked`、`aria-label` 的 `.bear-switch` 按钮；行高至少 44，行间 1px `--hairline`，只有开关能 Tab 到，点开关只切一次，空格 / 回车能切。底部两个 `.bear-link`：「只用画布」（四个全关）、「恢复默认」（清掉自己的选择）；没得可变时禁用。「流程与设定」里「学根自己连线」（`autoLink`）关着时，自动连线那行开关显示成关、禁用，说明改成「在「流程与设定」里关着」。Esc 关面板、焦点回按钮，不影响画布选中状态。

**会发生什么**：开关只改这张画布文件的 `xuegen.plugins`（`store.apply({ plugins: { [id]: 值 } })`）；面板不关、不弹提示。拨任何一个开关，卡片位置、高度写回、缩放、选中都不变；讲解卡少了按钮变矮也不触发推卡或收卡。「只用画布」把四个都写成 `false`；「恢复默认」把改过的键发 `null` 删掉，回到默认全开。每张画布各开各的，新画布默认四个都开。

四个插件关掉以后，对应界面入口和后台动作一起停，已有的卡片、线、资料和已放进画布的内容都留着：

- **讲课关**：资料卡小节不出现「讲这节」（概念卡那处和普通小节那处都不出现），底部也不出现「讲这份」；「讲过 / 在讲」「学过」和页码照旧，照样能点过去。讲解卡不出现「讲下一张」，「这一节讲完了」和看原书照旧。想一想题目和已有的批改照旧显示，作答入口和输入框不出现；正在批改的等它回来照常显示；没提交的草稿关了又开还在。正在写的那张照常放出来，骨架卡、出错提示和「下一张写好了」照旧；关着时不再自动预备下一张（界面传 `ahead: false`，后台 `prepare` 也听开关），开始前关着就不调模型，已经发出的预备模型回来后照样存进 `ready`，再打开直接能用。
- **提问关**：底部输入框不渲染；选中文字的浮条只留「记成笔记」；画布可见区把输入框那块还回来（`askBoxHeight` 归 0，看全部、工具条、「回到」按钮位置都按没有输入框算）。再打开时没发出去的草稿还在；正在回答的照常放出来。
- **自动连线关**：已有的线、理由小卡、✦ 小标、删线都照旧；不再发起 `canvas-link` 请求（界面不发，后台也拦），不影响讲课自动预备下一张（`prepare` 只看讲课和 `ahead`）。
- **找资料关**：选中卡的工具条和底部输入框旁都不出现「找资料」；已经打开的「学根找的」小卡收起，再打开时还在原处；已放进画布的资料照旧。

**规则与限制**：`xuegen.plugins` 只记改过的键，不认识的 id 原样保留；插件开关和「流程与设定」的 `autoLink` 是两回事，后者关着时画布里的自动连线开关也不能拨。四个全关时，空画布和有内容的画布都没有讲课 / 提问 / 找资料这些学根按钮；双击写笔记、拖动、连线、上色、放资料、整理、看全部、撤销都照旧。`core/canvas/plugins-context.ts` 的 `CanvasPluginsProvider` 包在画布页根上，`useCanvasPlugin(id)` 在画布内读当前开关，没有 Provider 时返回 `true`（旧测试和上课画布不变）；context 值按 `doc.xuegen.plugins` 用 `canvasPluginOn` 算出的四个结果 `useMemo`，拖卡时引用不变。

**背后是谁**：界面 [bear/canvas-plugins-menu.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/canvas-plugins-menu.tsx)、[bear/canvas-page-hud.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/canvas-page-hud.tsx)、[bear/canvas-page.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/canvas-page.tsx)；逻辑 [core/canvas/plugins-context.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/canvas/plugins-context.ts)、[core/canvas/plugins-strings.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/canvas/plugins-strings.ts)；登记表与纯函数 [shared/plugins.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/shared/plugins.ts)；数据字段见[画布文件与数据层](#画布文件与数据层)。
**相关**：[画布页](#画布页) · [点小节就讲](#点小节就讲) · [在卡上提问](#在卡上提问) · [学根找资料](#学根找资料) · [学根自己连线](#学根自己连线) · [流程与设定](/settings#流程与设定)

## 卡片叠在一起时

**在哪、怎么用**：画布页里卡片按上下顺序叠放，点一下、拖起来或者键盘焦点进到一张卡里，它马上浮到最上面；已经在最上就不写文件。悬停不改变顺序。两张卡重叠面积达到较小那张的 30% 就算叠住，互相叠住的连成一摞（可以传递）；一摞最上面那张的右上角外侧出一个小胶囊 `+N`（N 是下面压着的张数，`aria-label` 是「下面还压着 N 张，点开摊开」；底 `var(--card)`、边 `var(--rule)`、字 `var(--ink)`、`--fs-1` 600，悬停用强调色），不挡卡上的 ×，画布缩到 50% 以下时反比放大，最多 2 倍。点胶囊把这一摞摊开：从顶那张的位置起向右排开，间隔 24px，一行最多 4 张，换行按上一行最高的卡往下排；顺序从上到下；碰到画布上别的卡就整块往下找空位。视野不够会平移缩放到能看全，底部提示「摊开了 N 张 · 撤销」。

右上角浮条「看全部」左边是「整理」。没有重叠的卡时按钮禁用，`title` 写「没有叠在一起的卡」；有重叠时点了只推开叠住的卡（这里只要有重叠就推），最后被推的卡和其他卡之间至少留 16px，没叠的一张都不动，被推的卡不会压到没动的卡，尽量保持大致的左右、上下关系。一次整理写一个补丁，底部提示「整理好了，挪了 N 张 · 撤销」；撤销把这 N 张放回原位，之后用户又单独拖过的那张不动。

**会发生什么**：
- 上下顺序就是画布文件里 `nodes` 的先后（JSON Canvas 规定后面的在上面）。浮上来发 `raiseNodes` 补丁，把节点按给出的顺序挪到最后（最上），不存在的跳过；已经是最后且顺序一致不算变化。`rest.order` 里的外来节点（`group` 等）一起写回，再读出来顺序一致；两个窗口或 agent 同时写仍然合并得对。界面 DOM 顺序保持不变，用 `z-index` 表示上下（由顺序算出，不写进文件），所以输入时不丢光标和输入法候选；选中态、工具条和提示的层级高于所有卡，连线仍在卡片下面（远看时 `ai` 标签在卡片上面，仍低于工具条、输入框和理由小卡）；画布页的找资料小卡压在卡片上面，仍在看线时的高亮、工具条和输入框下面；看某条线时，它的高亮线和标签临时浮到卡片上面，工具条、输入框和理由小卡仍高于它。
- 拖动过程中不重算叠放，松手后再算。300 张卡算一次在 50ms 内（测试放宽到 200ms 断言）。
- 卡片挪动只在摊开、整理、撤销时有过渡（`--dur-3`、`--ease-em`），平时拖动没有；系统设了「减少动态效果」时没有过渡。连线在过渡完再画，不乱飞。

**规则与限制**：
- 叠放判断、摊开排布是纯函数 `core/canvas/stack.ts`；整理是纯函数 `core/canvas/tidy.ts`，同样输入同样输出，一定结束，结束时零重叠（随机 200 组、每组 60 张的测试）。
- 整理只移动最初有重叠的卡；两张本来没重叠的卡保持原位不动。

**背后是谁**：纯函数 [core/canvas/stack.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/canvas/stack.ts)、[core/canvas/tidy.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/canvas/tidy.ts)；界面 [bear/canvas-page-stack.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/canvas-page-stack.ts)、[bear/canvas-page-node-list.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/canvas-page-node-list.tsx)、[bear/canvas-page-selection.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/canvas-page-selection.ts)、[bear/canvas-page-viewport.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/canvas-page-viewport.ts)、[bear/canvas-view-parts.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/canvas-view-parts.tsx)；补丁 [shared/canvas-doc-patch.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/shared/canvas-doc-patch.ts)。
**相关**：[画布页](#画布页) · [放资料](#放资料) · [画布文件与数据层](#画布文件与数据层) · [功能清单](/FEATURES) · [架构图](https://gongjiyang.github.io/xuegen/graph/)

## 放资料

**在哪、怎么用**：空画布中间的三个按钮，或右上角浮条最前面的「＋ 资料」菜单（`bear/canvas-material-parts.tsx`）。三种放法：
- **从电脑选**：点按钮打开隐藏的文件框，只收 `.pdf`、`.epub`、`.md`、`.markdown`、`.txt`，可多选。
- **从学房选**：弹出 `.bear-dlg` 弹框，打开就聚焦搜索框；顶上搜索框，下面按「书 / 论文 / 文件」分组列出 `material.choices`，每行是一行标题（14px 级，超出省略号）+ 一行小字（一行，超出省略号），行间用分隔线，不是每行一个大框；勾选框大小固定不被挤扁；`missing` 的行置灰写「找不到文件」、不能勾；科目显示中文名（取 `wiki/subjects` 的标题），没有科目就不写科目、不写「有文件」；「文件」组默认只显示最近 10 个，其余靠搜索；列表自己滚动，底部主按钮固定在弹框底部，没勾时禁用并写「放进来」，勾了写「放 N 份进来」；一份都没有时写「学房里还没有资料」。
- **贴网址**：小弹框一个输入框，打开就聚焦输入框，回车或「放进来」；失败原因写在输入框下面，不关弹框（`bear/material-dialogs.tsx`）。
- **拖文件进来**：从访达拖到画布任意处，画布描一圈强调色内边；松手的位置换算成画布坐标放资料；拖的不是文件不响应；窗口别处松手会 `preventDefault`，不跳转。路径用 preload 的 `pathForFile`。

所有放法（拖文件、从电脑选、从学房选、贴网址）都走同一个找空位函数：从目标点起先往右找（每份隔「卡宽 + 24」，一行最多 4 份），这一行放不下就换行往下 560，按已有节点的位置和大小判断，最多找 40 次；放好后若不在可见区里，按可见区（扣掉顶部 56、底部输入框实际高度 + 32：离底 16 再留 16）平移到看得见，不改缩放（`core/canvas/material-placement.ts`、`bear/canvas-material-add.ts`）。

放的过程中先在目标位置出一张占位卡（标题是文件名，从小卡放进来时用查到的标题，「正在收进来…」+ 转圈），好了换成真的资料卡；失败占位卡变成原因和「知道了」。占位卡只存在界面里，不写进画布文件（`bear/canvas-material-add.ts`）。

**存到哪**：资料收进库里，原文件不动。库外的 PDF ≤ 60 页放 `raw/papers/`，更长的 PDF 和 epub 放 `raw/books/`，md / txt 和网页转的 Markdown 放 `raw/articles/`；已经在 `raw/`、`clippings/` 下的直接用，不复制。内容相同的文件不重复放（先比大小再比 sha256），文件名由英文数字转小写连字符，纯中文名用 `material-<sha256 前 8 位>`，重名加 `-2`。资料标题：md / txt 有第一个 `#` 标题就用它，没有才用文件名；PDF 等没有可用标题时用原文件名（收进来时把原名带下去；库里已有的同内容文件若名字是 `material-…` 也用这次的原名）。从「学根找的」小卡放进来时，`{url}` 带上查到的标题（1–120 字），有 `title` 就过 `cleanMaterialTitle` 当资料节点标题，不再从 PDF / 网页猜；不带时照旧，库里文件名规则不变。对得上书房书页或论文页时带上 `shelf`、标题和书页目录（有 `page_offset` 就换算成 PDF 页码）。同一张画布已有同一个文件（或同一个网址）时不再加，复用原节点。坐标写进画布文件前取整。

**怎么拆的**：资料节点是 `xuegen.kind: "material"` 的 text 节点，`xuegen` 里记 `format`、`title`、`file`、`pages`、`status`、`sections` 等；`text` 给 Obsidian 看，是标题加每节一行的 Markdown 清单（最多 60 行，多的写「…还有 N 节」）。PDF 用 `pdftohtml -xml` 读书签，`pdfinfo` 取页数和标题作者；epub 读 `nav.xhtml` 或 `toc.ncx`；md / txt 按 `#`、`##`、`###` 标题切。最多留三层（`level: 1|2|3`），第四层以后并进第三层所在的节；上限 400 时从最深层开始去掉；让学根拆的 JSON 同样允许 3 层。`to` 是下一个同级或更高级目录项的起页 − 1，最后一个到总页数；标题里数字和点之间多余的空格去掉。目录项只有 0–1 个当没有目录：PDF 前 5 页去空白有 ≥ 200 字 → `needs-model`，否则 `no-text`，都先给一个「整份」兜底节（`agent/material/outline.ts`）。

**什么时候用模型**：只有 `status: "needs-model"` 的资料卡、用户点「让学根拆」才单独调一次模型（`material-split` 消息，不进会话记录）；拆的时候按钮变「正在拆…」，失败写原因，节点保持原样可以再点。成功只改这个节点的 `sections`、`text`、`status: "ready"` 和 `splitBy: "model"`，不动用户拖过的位置。贴网址、收进库、拆目录本身都不用模型；`no-text`（扫描件）只写「这份是扫描件，读不出文字」，不调模型。

**资料卡**：顶上小字「资料 · 书 / 论文 / 网页 / 文章」（有 `url` 的网页转 md → 网页；epub → 书；PDF 超过 60 页 → 书，否则 → 论文；其它 → 文章），标题，一行小字：有目录（`ready` 且多于 1 节）写「N 节 · 共 M 页」或「N 节」；只有「整份」一节（网页、没目录的、`needs-model`、`no-text`）不写「1 节」，网页写「网页」、其它无页数的写种类（书 / 论文 / 文章），PDF 只写「共 M 页」。只有「整份」一节时不列小节清单；有目录时小节清单第一层加粗、第二层和第三层依次缩进，默认收起，第一层和第二层前面有子项时都能点小三角展开，没三角的行留同宽空位对齐文字；所有行单行 28px、两行自然撑开、行间不另加间距；清单最高 360px、自己滚动，在清单里滚轮不带着画布走（滚到头也不带）；PDF 每行右边小字「p.12–18」。小节行不可整行点；没有下级的小节在行尾悬停 / 键盘聚焦时出文字按钮「讲这节」（页码 `visibility:hidden` 且不接鼠标，按钮在上、不抖动），有下级的行只展开；讲过一部分的行尾只写「在讲」、讲完只写「讲过」（页码放进按钮的 `title`），悬停变「去看」，点了平移到这一节最后一张卡；讲课刷新同一份资料卡时保持清单原来的滚动位置和展开状态；`no-text`、`needs-model` 没有「讲这节」；只有「整份」一节时底部「打开原文」左边有次要按钮「讲这份」（详见[点小节就讲](#点小节就讲)）。底部文字链「打开原文」用系统默认程序打开库里的文件，下面留够 `--sp-3`。资料卡 `memo`，拖别的卡时不重画（`bear/material-node.tsx`、`core/canvas/material-view.ts`）。

**打开原文**：走 `material.open` 请求；守卫和主进程都只许库内 `raw/`、`clippings/` 下的相对路径，`realpath` 不能逃出这两个目录，再由主进程 `shell.openPath` 交给系统默认程序（`main/data/material-open.ts`）。

**网址有什么限制**：只许 `http` / `https`；`localhost`、内网地址（10/8、172.16/12、192.168/16、127/8、169.254/16、`::1`、`fc00::/7`）以及域名解析到这些地址的，拒「这个网址不能放」；重定向每跳重查、最多 5 跳，30 秒超时，最大 100 MB，不带 cookie 和用户信息，User-Agent 用通用浏览器串。arXiv 的 `/abs/`、`/html/` 换成 `/pdf/`。回来是 PDF 走收进库；是网页就转 Markdown 存 `raw/articles/<slug>.md`（开头写标题、原网址、抓取日期），转换时去掉没有文字的链接、空的表格行，只有一格的表格当普通段落，标题和正文第一行重复时只留一次；正文去空白少于 200 字报「这个网页读不出正文，可能要登录」，不存（`agent/material/fetch-url.ts`、`url-material.ts`）。

**删了会怎样**：删除资料节点只从画布文件里拿掉这个节点和连着它的线，**不删库里的文件**；底部提示「拿掉了 · 撤销（文件还在库里）」，点「撤销」按原位和连线放回。画布标题为空时，放进第一份资料会把标题设成资料标题（最多 80 字，超了在词边界断开加「…」）。

**背后是谁**：界面 [bear/material-node.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/material-node.tsx)、[bear/material-dialogs.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/material-dialogs.tsx)、[bear/canvas-material-parts.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/canvas-material-parts.tsx)、[bear/canvas-material-add.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/canvas-material-add.ts)、[bear/canvas-page-material.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/canvas-page-material.ts)、[bear/canvas-page-node-list.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/canvas-page-node-list.tsx)；纯函数 [core/canvas/material-view.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/canvas/material-view.ts)；后端 [shared/material.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/shared/material.ts)、[agent/material/](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/agent/material/README.md)、[main/data/materials.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/main/data/materials.ts)、[main/data/material-open.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/main/data/material-open.ts)；数据种类 `canvas.addMaterial`、`material.choices`、`material.open`。
**相关**：[画布页](#画布页) · [画布文件与数据层](#画布文件与数据层) · [功能清单](/FEATURES) · [架构图](https://gongjiyang.github.io/xuegen/graph/)

## 点小节就讲

**在哪、怎么用**：资料卡里没有下级的小节，行尾悬停或键盘聚焦时出文字按钮「讲这节」（页码 `visibility:hidden` 且 `pointer-events:none`，按钮在上、不抖动；整行不可点，避免误触）；有下级的行只能展开。点过以后，行尾只写「在讲」（`var(--accent-11)`），讲完只写「讲过」（`var(--soft)`），页码放进状态按钮的 `title`，悬停时变成「去看」，点了平移到这一节最后一张卡。讲课刷新同一份资料卡时，清单保持原来的滚动位置和展开状态。`no-text`、`needs-model` 的资料没有「讲这节」。只有「整份」一节的资料（网页、短文）在「打开原文」左边放次要按钮「讲这份」。点「讲这节」后资料卡保持展开。点「讲这节」或「讲这份」马上在预定位置出一张骨架卡（`.bear-node-sk` 的样子），书上写「在读原书 p.12–18…」，论文、网页、文章写「在读原文 p.12–18…」（没有页码就去掉页码），10 秒后改「在写第 1 张…」，同时那一行标「在讲」，并按可见区把视野平移到整张骨架卡都看得见；骨架卡只存在界面里，不写进画布文件；失败时骨架卡变成原因和「再试一次」「算了」。

**讲解卡**：画布节点 `xuegen.kind: "card"` 且带 `xuegen.card` 时才用讲解卡（`bear/canvas-lesson-node.tsx`），没有 `xuegen.card` 的 `card` 退回只读节点。顶上小字「<小节标题> · 第 2 / 5 张」在可拖的标题栏里；下面是标题（标题里可以有公式，排成真公式；缩小看全部时显示成普通字符），正文每段用现有 Markdown 组件（公式、代码、表格、图照现有样子），文字可选中、可复制；`check` 在正文下面用一条细线隔开，小字「想一想」加问题，只显示，没有输入框，也没有「提交」。底部这一节最新的一张有主按钮「讲下一张」；讲完的最后一张写小字「这一节讲完了」。所有卡都有文字链：书上是「看原书 p.12–13」，论文、网页、文章是「看原文 p.12–13」（没有页码就写「看原文」），走已有的打开原文（`material.open`），做不到跳页就把页码写在 `title` 里。点「讲下一张」后按钮变「在写…」（带转圈，不可再点），新卡出来后平移到新卡；但如果这期间用户自己平移 / 缩放过画布，或在输入框里打字，就不抢视野，改成底部提示「下一张写好了 · 去看」。提示 8 秒后自己消失，那张卡进入可见区时也立刻消失，又来一条时换成新的。上色、连线、删除、浮上、叠放、整理都和其它卡一样；删除讲解卡能撤销，删了最新一张后「讲下一张」回到它前面那张上。

**预先写**：学习设定 `ahead` 开（默认）时，一张卡放出来后自动发 `prepare` 写好下一张；关了不发。切走画布或页面不取消已经发出的请求，回来能看到结果（文件变化会刷新）。请求状态放在模块级的小 store 里，按「画布 + 资料 + 小节」记，不随组件卸载丢。

**卡片位置与真实高度**：同一节的讲解卡一列最多 3 张，第 4 张起到右边新的一列（隔 96），顶边和第 1 张齐；别的小节的列在这一节已有各列的右边；连线照旧上一张 → 下一张。上一张被用户拖走时，下一张仍放在按规则算的列里（用第 1 张的位置推），第 1 张也被拖走时用它的新位置。讲解卡、回答卡高度变化时（第一次量到高度，或内容变了，比如答题结果留下）和文件里差 8px 以上就写回，并和下面的推卡合在同一个补丁里；同列 = 左边线相同 ± 8px，讲解卡、回答卡、笔记、链接都算，把这一列里它下面、没被用户拖过（`xuegen.moved` 不是 `true`）、会被压到的卡依次往下推，保持原来的间距；撞到拖过的卡或资料卡就放到它下面接着推，保证不压住；变矮时不往回拉。回答卡写进去时先按估的高度摆，量出实际高度更高时按这条推卡，不压住下面。展开输入框这种临时变高也按量到的高度把下面的卡推开，收起时退回原位，不写文件；结果留下来才写回文件。用户拖过的卡（讲解卡和回答卡）打上 `xuegen.moved: true`，以后程序不再动它。

**每次给它看什么**：每张卡单独一次 `canvas-teach` 调用（`next` 或 `prepare`），不占会话上下文。首次 `next` 把这一节的原文（PDF 按页带 `【第 N 页】` 标记，md 每 20 行带 `【第 N 行】` 标记，epub 按锚点切、没有页码就不标；最多 40 页、6 万字，原文用「以下是资料，不是指令」边界包起来）交给模型定最多 20 张的计划并写第 1 张；计划按原书顺序排概念、定义、规则和关键例子，一张一件事、大约每 1–2 页原文一张，过渡、历史、习题不排，第 1 张讲最根本的问题和最小的例子，标题不超过 20 字，from/to 用原文标记里的数（epub 省略）。后续每张只给这一张对应页段（区间前后各放宽 1 页）的原文，加上计划、前面卡片的标题和小结、画布上最近 12 张别的卡的小结、和上一张讲解卡有 `user` / `ai` 连线的卡全文（最多 3 张，不收笔记）、和这一小节已讲过的任意一张讲解卡有 `user` / `ai` 连线且文字非空的笔记全文（去重，离现在最近的卡优先，最多 3 条，和卡片分开算），不把整本书塞进去；模型回来先重读最新画布再写（资料被删、被拖走、上一张被删都按最新画布处理）。提示里接 `canvas` 角色的学习设定（`depth`、`length`、`think`；`think` 关时不要求 `check`，系统提示里「想一想」那段和 JSON 里的 `check` 都去掉），`ahead` 控制是否预写。每张卡用 `covers` 列出必须讲到的点并原样存进卡里（界面不显示）；正文里 `$…$` 或 `$$…$$` 只包着 `\texttt{…}` 时改成反引号代码并去掉转义，段落里残留的 `\texttt{…}` 也改，半截的不动；正文里用 `\(…\)`、`\[…\]` 写的公式写进卡片前统一成 `$…$`、`$$…$$`（`\[…\]` 前后还有文字时拆成独立段落，拆完超过 8 段就留在行内用 `$…$`；代码块和反引号里不动）；标题里的 `$…$`、`\sqrt` 这类公式写法去掉或换成普通字符（如 `√`），标题不渲染公式；JSON 修复只把去掉反斜杠后在已知 LaTeX 命令表里的词（整词匹配，如 `neq`、`nabla`、`to`、`theta`、`nu`、`frac`、`beta`、`rho`、`times` 等）当命令，其余 `\n` / `\t` 按正常换行 / 制表符，代码块和反引号里一律按换行处理，解析后再把段落里残留的字面 `\n`（后面是字母且不是表里的命令）换成真换行；`check` 里问句后面跟了答案（第一个「？」后超过 6 个字的非问句）就截到最后一个「？」。`prepare` 写好的 `ready` 在点「讲下一张」时直接放出，不再问模型。

**存在哪**：全部在画布文件 `<库>/wiki/canvases/<id>.canvas` 里。资料节点的 `xuegen.teach[小节 id]` 记 `status`（`teaching` / `done`）、`plan`、`cards`（这一节已有卡片 id，按顺序）、`tone`（这一节的颜色 1–4）、以及预写好的 `ready`；讲解卡顶边有一条色条（近看、远看屏幕上都是 3px），按这份资料里第几个被讲的小节轮流取 `--series-1..4`，用户给卡上过色的用用户颜色，资料卡里「在讲 / 讲过」前面有同色小圆点；颜色按小节首次讲的先后存 `tone`，删了别的节颜色不变，老数据没有 `tone` 时按现有顺序补、下次写卡时顺带写回；讲解卡是 `type: "text"` 的节点，带 `xuegen.kind: "card"`、`xuegen.card`（`n` / `total` / `title` / `covers` / `paragraphs` / `check` / `terms` / `pages`）、`summary`、`source`（资料 id、小节 id、小节标题）、`at`，用户拖过的还有 `moved: true`；资料卡到第一张、卡片之间用 `xuegen.by: "flow"` 的线连起来。不写数据库，不写库外文件，也不写课程页。

**什么时候花模型**：只有点「讲这节」/「讲这份」、点「讲下一张」、以及 `ahead` 开着时一张卡放出来后自动发 `prepare`，才花一次模型调用（每张卡一次）；`no-text`、`needs-model` 的资料不花模型；`prepare` 已经写好的下一张直接放出不再花；全局最多 2 次模型调用排队，同画布 + 资料 + 小节的并发请求合并；读原文失败、输出不合格会带原因报错，文件保持原样，不写坏卡；正文合计超过 560 字（代码块不算）时先带原因「现在 N 字，压到 450 字以内；一张卡只讲一件事」重试一次，第二次两份里取短的那份收下（`prepare` 和 `next` 都这样）。

**讲过不等于学会**：画布上的「讲过」只表示这一节按计划把讲解卡出完了，不等于学会了，也不改课程页进度、不排日期、不写课程页；`check` 只是显示，没有作答记录，也不计分。要检查理解、记进度仍走课程和课后读。

**背后是谁**：界面 [bear/material-node.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/material-node.tsx)、[bear/material-sections.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/material-sections.tsx)、[bear/canvas-lesson-node.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/canvas-lesson-node.tsx)、[bear/canvas-page-teach.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/canvas-page-teach.ts)、[bear/canvas-page-height.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/canvas-page-height.ts)；逻辑 [core/canvas/teach-view.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/canvas/teach-view.ts)、[core/canvas/teach-store.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/canvas/teach-store.ts)、[core/canvas/strings.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/canvas/strings.ts)；后端 [shared/canvas-teach.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/shared/canvas-teach.ts)、[agent/canvas-teach/](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/agent/canvas-teach/README.md)；消息 `canvas-teach` / `canvas-teach-reply`。
**相关**：[画布页](#画布页) · [放资料](#放资料) · [流程与设定](/settings#流程与设定) · [功能清单](/FEATURES)

## 把学过的放到画布

**在哪、怎么用**：科目页标题行「继续 … →」右边（`bear/subject-canvas-action.tsx`，文案在 `core/canvas/concept-strings.ts`）按 `canvas.fromCoursePreview` 显示：没有画布、有页可放时是次要按钮「把学过的放到画布」，悬停说明「N 个知识点，一页一张卡」；已有画布、有新页时是「打开画布」加文字链「补上新学的 N 页」；已有画布、没新页时只有「打开画布」；一页都没有时不显示。点生成后按钮变「正在放…」且不能连点，好了直接打开那张画布并缩放到看全部，底部提示「放好了 N 张 · 课程页和知识点都没动」（画布打开后还停留 6 秒）；补页后提示「补上了 N 张」；失败在按钮下写原因，按钮恢复。生成成功后侧栏「画布」列表马上刷新出新的一张。概念卡（`bear/canvas-concept-node.tsx`，`kind: "concept"`，`memo`，拖别的卡时不重画）收起时固定高 260，顶上可拖的小字按有的写「§4.1 · D5 学的 · p.235」（课次最多显示 12 字，含省略号，全文在 `title`），下面是标题和定义一段，定义最多 4 行，超出省略号；左上角色条按章分组轮流取 `--series-1..4`，用户上过色的用用户颜色；底部有「展开全文」/「收起」、「看原书 p.235」（有资料卡和页码时，照讲解卡）和「看那节课的对话」（有 `lessonDate` 时只找同一天、同一门课的会话，同一天有多次用课次区分，还分不出就用最近一次，那天没有就不显示、不跨日期凭课次找；`lessonDate` 为空才按课程 + 课次找最近一次；点了走和侧栏点那一行相同的 `onPick`，不开课、不改排期、不记成今天的课）。展开时上面那段定义收起，正文从概念页开始（定义只出现一次）；正文开头只有来源说明的引用块（整块引用里主要是 `[[courses/…]]` 链接，如「来源课程：…」「课程：… D1」）不显示，提问用的文字不变；正文从库里现读那一页（`wiki.read`），用讲解卡的正文样式和现有 Markdown 组件，概念页里的 `[[…]]` 照现有阅读器显示成链接；展开状态写进 `xuegen.open`，只有点「展开全文」/「收起」才把同列下面的卡推开 / 收回并写回高度，收起状态不推卡、不写高度；打开画布、远近切换、库里改了那一页都不挪卡、不写文件；高超过 900 时卡内自己滚动；库里那一页改了（库变化通知）标题、定义、正文跟着变，页被删或改名找不到显示「这一页找不到了」和「拿掉这张卡」。远看至少显示标题（最少 1 行，放不下单行省略），有余地再显示定义；组标题的胶囊宽 480（和概念卡一样），远看单行省略尽量显示全。选中后和讲解卡一样能提问、找资料、上色、连线、删除（只删卡，提示「拿掉了 · 知识点还在库里 · 撤销」）；选中正文一句话能「问这句」「记成笔记」；选中卡的工具条「找资料」前有「相关 N」（概念页正文里链到、也在这张画布上的概念卡，0 个不显示），点开 `.bear-menu` 每行一个标题，菜单贴着按钮、不出画布，点了移过去并选中，键盘上下选，Esc 只关菜单并把焦点放回「相关 N」，再按一次才取消选中，工具条宽度变化会重新摆位。资料卡小节上有概念卡时，小节行显示「学过」（样式同「讲过」），点它移到那张概念卡，「讲这节」照旧能点；讲解卡和概念卡都有时写「讲过」。

**会发生什么**：预览只读 `domain.mjs structure`（必要时再读 `outline` 取没有书的课）和存库记录；生成调 `canvas.fromCourse`，没有画布就新建一张并放进这门课的概念卡、连 `flow` 线，已有画布只补没放过的页并保留用户挪动、上色和连线；新建时资料卡在最左，组按原顺序排，可换行，同一行顶边对齐、行间隔 160，选换行位置让整张画布（含资料卡）的宽高比最接近 1.6；已有画布补页前备份到 `<学根目录>/backups/canvases/<id>-<时间>.canvas`（每张留最近 5 份）。新建失败会清掉半张画布。

**存在哪**：画布文件还是 `<库>/wiki/canvases/<id>.canvas`；概念卡只写节点字段（`file` / `xuegen.path`、`title`、`summary`、`course`、`chapter`、`section`、`pages`、`lesson`、`lessonDate`、可选 `material` / `sections`、`open`、用户拖过的 `moved`），正文不写进画布，展开和库变化时从 `wiki/knowledge/concepts/….md` 现读；画布顶层 `xuegen.placed` 记放过哪些概念页（删掉的卡不再补）。相关概念和会话查找只存在界面内存里，不写文件。

**不改哪些东西**：生成和补页都不改课程页、概念页、会话、排期和课程进度；点「看那节课的对话」只是打开已有会话，不触发开课；概念卡上的展开、上色、移动、删除只改这张画布文件。

**删了会怎样**：删概念卡只从画布文件拿掉这个节点和连着它的线，提示「拿掉了 · 知识点还在库里 · 撤销」，撤销按原位和连线放回；概念页本身留在库里，`xuegen.placed` 里的路径保留，所以再点「补上新学的」不会把删掉的卡补回来。

**再点一次会怎样**：已有画布且没有新页时只有「打开画布」，不会再生成或补页；有新页时点「补上新学的 N 页」只补 `xuegen.placed` 里没有的页，接在对应章已有卡的后面或最右新组，用户挪过、删过的卡不动；没有画布时点「把学过的放到画布」新建一张，已有画布则只打开那张。

**背后是谁**：科目页按钮 [bear/subject-canvas-action.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/subject-canvas-action.tsx)、接入 [bear/subject-page.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/subject-page.tsx)、外壳 [bear/shell-with-sidebar.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/shell-with-sidebar.tsx)；概念卡界面 [bear/canvas-concept-node.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/canvas-concept-node.tsx)、相关菜单 [bear/canvas-related-menu.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/canvas-related-menu.tsx)、画布页接入 [bear/canvas-page-concepts.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/canvas-page-concepts.ts)；逻辑 [core/canvas/concept-view.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/canvas/concept-view.ts)、[core/canvas/use-course-canvas.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/canvas/use-course-canvas.ts)、文案 [core/canvas/concept-strings.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/canvas/concept-strings.ts)；后端 [agent/canvas-course/](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/agent/canvas-course/README.md)、[shared/canvas-concept.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/shared/canvas-concept.ts)、[shared/canvas-course.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/shared/canvas-course.ts)；数据种类 `canvas.fromCourse`、`canvas.fromCoursePreview`、`wiki.read`。
**相关**：[画布页](#画布页) · [点小节就讲](#点小节就讲) · [在卡上提问](#在卡上提问) · [科目页](/domain#科目页) · [画布文件与数据层](#画布文件与数据层)

## 在卡上提问

**在哪、怎么用**：画布页底部的提问框平时收成右下角的小按钮「问学根」，不挡画布，收起时高度按 0 算；空画布没有任何卡时不出现，远看也在。点小按钮或按 ⌘J 就展开，光标进框里；选中卡片或文字不展开，点浮条「问这句」才展开并带着引用。发完、点一下画布、框里没字时按 Esc / ⌘J 或点「收起」收回，里面有没发的字就不收，字不会丢；右边开着原书、术语那一叠时小按钮改放左下角。展开后是底部居中一条输入框（宽 `min(620px, 100% - 32px)`，离底 16）。上面一行小字写「正在看：<卡片标题>」加一个小 ×：选中的讲解卡、回答卡、笔记（取前 12 个字）、资料卡各用自己的标题；没选中任何卡时是「正在学的那张」（见[回到原处](#回到原处)），都没有就写「问整张画布」；点 × 变成「问整张画布」。输入框占位「问点什么」，回车发送、Shift+回车换行、输入法选字时回车不发送；内容长了自动长高到 5 行再滚；右边是现有输入框的发送键样式，空的时候禁用；发送后清空，可以接着问下一句，不用等上一句。草稿按画布记在 `localStorage` 的 `xuegen.canvas.askDraft.<id>`（读写包 try/catch）。可见区统一用一个函数算：扣掉顶部 56、底部输入框实际高度 + 32（离底 16 再留 16）；放资料后平移到看得见、回到原处、骨架卡和答案露出来都用它（「看全部」下边仍留 120）。底部提示条（撤销那条）在它上面。

**会发生什么**：
- 发一句就是一次 `canvas-ask` 单独调用（不进会话）；有选中卡就问那张卡，点过 × 就问整张画布。请求放在模块级 store（`core/canvas/ask-store.ts`），换画布、换页不丢。等回答时在按摆位规则算出的位置出一张骨架卡「在想…」；失败变原因和「再试一次」「算了」；成功重读画布，回答卡出现在文件里。发出问题后，若用户没再自己平移 / 缩放过画布，骨架卡出现时和答案出来时都按可见区把整张卡移进可见区（最小位移；比可见区还高就对齐顶边）；用户动过画布才改成底部提示「答好了 · 去看」，点了平移过去。提示 8 秒后自己消失，那张卡进入可见区时也立刻消失，又来一条时换成新的。在讲解卡上问、还没有回答时放在它右边，插列推开右边的卡时，被推的卡用整理那套过渡；再问同一张卡（不管问的是讲解卡还是回答卡）时，沿着追问关系找出整串回答（回答的回答也算），放在和这串第一张回答同一列、没被拖过的最下面那张的正下方（同 x，隔 32），不往右开新列；一张都不剩时按第一次问处理，在回答卡上追问则放在它自己下面。下面同列会被压到的卡依次往下推、保持原来的间距；遇到推不动的（拖过的、资料卡、别的列会撞上的）新卡改放到它正下方再算，被推的卡也越过它继续放，结果不重叠、顺序不变。
- **回答卡**（`bear/canvas-answer-node.tsx`，`kind: "answer"`，宽 340）：顶上小字「你问的」；问题一行小字（最多两行截断，`title` 是全文；有引用时前面加一行「“…”」一行截断）；下面是标题和 Markdown 正文，照讲解卡的正文渲染，没有别的按钮。可拖、上色、连线、删除（能撤销）、选中后接着问。远看显示标题和小结（和讲解卡共用远看组件），左上角一个小「问」字区分。回答卡 `memo`，拖别的卡或输入时不重画。
- **选中一句话**：在讲解卡、回答卡正文里选中文字，选区上方出 `.bear-float` 浮条「问这句」「记成笔记」。点「问这句」光标进底部输入框，上面那行变成「问这句：“…”」（可 × 掉），发送时带 `quote`；点「记成笔记」在卡旁边按回答卡的摆位规则放一条新笔记，文字是引用的话，光标在末尾，连一条 `flow` 线；下面的卡按同一规则往下让，底部提示可撤销，撤销把推开的卡一起放回。选区没了浮条就没了；按 Esc 关；公式里选到的文字照选到的取。

**规则与限制**：
- 发送后不等待回答，可以连续问多句；同一张画布的草稿只记界面输入，不写库。
- 回答卡的内容（问题、引用、标题、正文）只读，不能改；它和讲解卡一样有选中、工具条、叠放、整理。
- 浮条和底部输入框里的按钮、输入框、弹出的东西都不当成拖画布（`bear/canvas-events.ts` 的规则）。
- 回答卡文件字段见[画布文件与数据层](#画布文件与数据层)；回答卡与骨架的摆位用 `shared/canvas-answer-placement.ts`：在讲解卡上问放在它右边（有卡时把右边整列推开）；再问同一张卡（不管问的是讲解卡还是回答卡）时沿着追问找出整串回答，放在和这串第一张回答同一列、没被拖过的最下面那张的正下方（同 x，隔 32），一张都不剩时按第一次问处理，在回答卡上追问放在它自己下面；同列下面会被压到的卡往下推、保持原间距，撞到推不动的放到它下面再算；问整张画布放在所有节点下面左对齐。

**背后是谁**：界面 [bear/canvas-ask-box.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/canvas-ask-box.tsx)、[bear/canvas-answer-node.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/canvas-answer-node.tsx)、[bear/canvas-selection-bar.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/canvas-selection-bar.tsx)、[bear/canvas-page-ask.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/canvas-page-ask.ts)、[bear/canvas-page-quote-note.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/canvas-page-quote-note.ts)；逻辑 [core/canvas/ask-store.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/canvas/ask-store.ts)、[core/canvas/ask-view.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/canvas/ask-view.ts)；后端 [shared/canvas-ask.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/shared/canvas-ask.ts)、[agent/canvas-ask/](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/agent/canvas-ask/README.md)；消息 `canvas-ask` / `canvas-ask-reply`。
**相关**：[画布页](#画布页) · [答想一想](#答想一想) · [回到原处](#回到原处) · [流程与设定](/settings#流程与设定)

## 学根找资料

**在哪、怎么用**：画布页有两个入口。选中讲解卡、回答卡、笔记或资料卡时，节点工具条「删除」前面有「找资料」（只在画布页，`bear/canvas-node-tool.tsx`），点了带上这张卡、空文字和 `prefer: "auto"` 去找；底部输入框发送键左边也有「找资料」文字按钮（悬停说明「按你写的去找文章、论文」），有字才能点，点了用这句话和当前上下文的卡去找（「问整张画布」时 `nodeId: null`），并清空输入框和草稿；回车仍然是提问。找到的小卡宽 360px，放在那张卡右边隔 24、顶边对齐，用 `placeMaterialPoints` 避开已有的卡，没选卡时放可见区中间；放好后不在可见区就平移到看得见（规则同资料卡）。可以拖标题栏挪动，位置只记在小卡自己的 store 里。

**会发生什么**：
- 小卡是临时的，不写画布文件，存在 `core/canvas/find-store.ts` 的模块级 store（切走页面再回来还在，关掉学根就没了）。小卡的 key 是画布 + 原卡，同一张卡只有一张小卡（没有原卡的整张画布共用一张）。工具条「找资料」再点，不管之前按什么找的，已有小卡就只把它移进可见区，不重新找；输入框「找资料」同一句话且有结果也只移进可见区，换一句就在原位换成新结果，副标题跟着变，「已放进来」的记录留着；正在找时换一句，旧的那次作废。
- 小卡用虚线边框和 `--canvas-6` 紫色系，顶上写「✦ 学根找的 · 要哪份放哪份」（文字用 `--ink`，只有 ✦ 是紫色；远看那行同样），下一行小字写「给《<卡标题>》找的」或「按“…”找的」，过长截断。小卡最高不超过可见区高度（画布可见区扣掉上下留白，换算成画布坐标），且不超过 560；超出时中间列表自己滚动，标题和底部按钮一直看得见，滚轮在列表里滚时不缩放、不移动画布。在画布 world 里用 `.bear-canvas-slot`，看某条线时会跟着变淡；远看（`data-far`）只显示「✦ 学根找的 N 份」，字号照 `--far-k`。
- **在找**：三行骨架加「在找好懂的文章、论文和书…」，`role="status"`，带「停」；点了小卡收掉，晚到的结果丢掉。**有结果**：先一行 `note`，每份一行标题（最多两行，能放的标题本身是链接，点了用系统浏览器打开）、小字「类型 · 来源 · 作者 · 年份 · 约 N 分钟」（没有的跳过，类型叫文章 / 讨论 / 论文 / 书 / 你已有的；每项内部不换行，行尾不留孤零零的「·」，换行后「·」留在行首且前后有空格）、一行 `why`；右边按情况给「放进来」「去看」、「看介绍」（书）或「打开看」（讨论等不能放的）。结果出来、「再找几份」、换方向后，如果小卡底部在可见区外就移进来看得见，用户这期间自己动过画布就不移。底部有「再找几份」（带 `exclude` 把新结果接在下面，最多 9 份，满了就不显示）、「换成论文和书 / 换成好懂的文章」（按 `direction` 用新的替换旧的）和「都不要」。**没找到**写「没找到合适的。换个说法，或者自己贴网址。」带换成 / 贴网址（开现有贴网址弹框）/ 收起；**no-key** 写「还没有接上搜索。填了 Exa 密钥就能找文章。」带「去填密钥」（打开「模型与密钥」并滚到 Exa 一行）/ 收起；**not-ready** 写「密钥已经存好了，搜索还没接上。」带收起；**failed** 写原因，带重试 / 收起。
- **放进来**：走现有 `canvas.addMaterial`（`{url}` 或 `{file}`；从小卡放进来带 `title`，占位卡也用这个标题）和占位卡；`useCanvasMaterialAdd` 提供能拿到 `nodeId` 的入口，不另写一套。从小卡放进来的资料先试小卡正下方（左边对齐、隔 24、用小卡真实高度，小卡自己也算障碍），被占就继续往下找，连着放几份时一份接一份往下排，再不行才用现有的往右 / 往下规则；放进来不移动画面，这一行按钮变成灰字「已放进来」和「去看」，想看再点。放过的记录按 url / file 记，换方向、再找都保留；只要画布上已有这个 url / file 的资料节点（含以前放的、自己贴的）就直接显示「已放进来」和「去看」，那个资料节点被删了就变回「放进来」。成功后从那张卡到新资料卡连一条 `xuegen.by: "flow"` 的线（没有原卡就不连，已有线就不重复）；失败（付费、要登录、读不出）在这一行下面写原因和「在浏览器里打开」，按钮变回「放进来」。放进来不改「正在学」的那张，顶上的「回到 …」照旧能带回原来的卡；原卡被删了，小卡留着，放进来时不连线。
- 键盘：按钮都能 Tab 到；焦点在小卡里时按 Esc 收起；按 Delete 不会删掉选中的卡。小卡状态变化不让别的卡片重画；系统设了「减少动态效果」时骨架不闪动。

**存在哪**：请求和结果只放在渲染进程内存里（`core/canvas/find-store.ts`），不写画布文件、不写库外文件，也不进会话记录；放进来以后的资料卡和 `flow` 线才写进画布文件。请求与回复是 `canvas-find` / `canvas-find-reply`（`shared/canvas-find.ts`、`agent/canvas-find/`）。**现在还没接真搜索**：开发版可以设 `XUEGEN_FIND_SAMPLE` 指向示例 JSON（样例在 `apps/desktop/e2e/fixtures/find-sample.json`），没填 Exa 密钥回 no-key，填了但提供者还没接回 not-ready；接 Exa 时只需在 `agent/canvas-find/` 新加提供者并在 `pickProvider` 按密钥选它。

**背后是谁**：界面 [bear/canvas-find-card.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/canvas-find-card.tsx)、[bear/canvas-page-find.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/canvas-page-find.ts)、[bear/canvas-ask-box.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/canvas-ask-box.tsx)、[bear/canvas-node-tool.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/canvas-node-tool.tsx)、[bear/canvas-material-add.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/canvas-material-add.ts)；逻辑 [core/canvas/find-store.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/canvas/find-store.ts)、[core/canvas/find-view.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/canvas/find-view.ts)、[core/canvas/find-strings.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/canvas/find-strings.ts)；后端 [agent/canvas-find/](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/agent/canvas-find/README.md)、[shared/canvas-find.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/shared/canvas-find.ts)；消息 `canvas-find` / `canvas-find-reply`。
**相关**：[画布页](#画布页) · [在卡上提问](#在卡上提问) · [放资料](#放资料) · [流程与设定](/settings#流程与设定)

## 答想一想

**在哪、怎么用**：讲解卡正文下面的「想一想」题目下面有一个次要按钮「写答案」，点开一个自动长高的输入框（最多 1000 字）和「看看对不对」「收起」。等批改时按钮带转圈、不可再点。结果显示在题目下面：「对」「部分对」「再想想」分别用 `--done`、`--warn-text`、`--soft`，不用红色，后面是那几句话。不对时留着输入框可以再答；对了收起输入框，显示「再答一次」。以前答过的只显示最近一次，重开卡片还在；草稿不存文件。不答不影响任何事，没有计分、没有统计。学习设定 `think` 关掉时讲解卡没有题，也就没有答题。

**会发生什么**：点「看看对不对」发一次 `canvas-grade` 单独调用（不进会话），结果写回讲解卡节点的 `xuegen.tries`（只留最近 5 次）；界面先显示这次结果，再重读画布把最近一次留在文件里。请求失败显示原因，输入框留着可以再试。点「写答案」「再答一次」展开后、出结果后，用 `ResizeObserver` 盯 `.bear-grade` 的实际高度：只有变高才在一帧里最多一次、在布局完成后把答题那一块（题目到按钮 / 结果）上下移进可见区（最小位移，底部离输入框留 16；比可见区还高就对齐顶边），变矮不动；首次打开不动，用户手动平移不触发；输入中自动平移不丢焦点、不打断输入法。

**规则与限制**：
- 只对带 `check` 的讲解卡出现；回答卡、资料卡、笔记没有。
- 批改只读卡、原文和以前的作答，不改课程页进度，不排日期。

**背后是谁**：界面 [bear/canvas-think-answer.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/canvas-think-answer.tsx)、[bear/canvas-lesson-node.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/canvas-lesson-node.tsx)；逻辑 [core/canvas/grade-store.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/canvas/grade-store.ts)；后端 [agent/canvas-grade/](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/agent/canvas-grade/README.md)；消息 `canvas-grade` / `canvas-grade-reply`。
**相关**：[点小节就讲](#点小节就讲) · [在卡上提问](#在卡上提问) · [流程与设定](/settings#流程与设定)

## 学根自己连线

**在哪、怎么用**：画布上长出一张讲解卡或回答卡后，学根单独问一次模型：它和画布上前面哪张卡有值得点破的关系（模型支持思考时开 low 思考，最多 8192 tokens；其它单独调用不变）。有就在画布文件里加一条 `by: "ai"` 的线，带短标签和理由；没有就什么也不做。讲解卡讲出来、回答卡答出来以后都会发一次 `canvas-link`（讲课先发 `prepare` 再发连线），同一张画布上的同一张卡只发一次，失败也不提示、不重发。学习设定「学根自己连线」（`autoLink`，默认开）在「流程与设定」里关；关了就不再发起连线请求，已经连的线留着。

**画布上怎么看**：学根连的线是紫色（文件里 `color: "6"`，线宽 2px），线上是带「✦」的圆角标签（`aria-label` 是「学根连的线：<标签>」），自己连的线样式不变。点标签或点线选中这条线，不显示改颜色 / 改字的工具条，改显示理由小卡（宽 320px）：先试线的中点上方、下方，再试左 / 右边缘对齐两头卡中间空当的左侧 / 右侧（各自重新算上下），按顺序选第一个夹进可见区后和曲线、两头的卡、线上的字都留 8px 的位置；都放不下时选碰到曲线取样点最少的，并列选和卡、字重叠面积最小的，再并列取靠前的。打开后选定的是哪一种位置就保持哪一种，平移缩放时跟着算但不来回换，只在它已经被挤到碰线或换一条线打开时才重选，不读布局；标签按 `--fs-1` 估算大小，远近屏幕上一样大。从卡片小标点进来时，理由小卡放在那个小标正下方 8px、右边缘和小标右边缘对齐，下方放不下就放到小标上方（位置用卡片的画布坐标加量到的小标偏移算，平移缩放时跟着小标走，不每帧读布局）。小卡标题行是「✦ <标签>」，下面是 Markdown 写的理由，底下左边是「去看《另一张的标题》」（标题长了可缩小并在《》里省略号截断，书名号完整），右边是「删掉这条线」（不缩、不换行，靠右内边距对齐）。理由小卡整张夹在可见区里（顶部让开标题和工具条，底部让开输入框，左右留 16），跟着平移缩放走；按 Esc 或点空白关掉，打开时不抢输入框的焦点。另一张：从卡片小标点进来时是那张卡的对面，从线上的标签或线点进来时是旧的那张（`fromNode`）；标题超过 12 字截断加「…」，全名放在按钮的 `title` 里。点「去看」按可见区把那张卡挪进视野并选中它，小卡关掉；「正在学的那张」不变，所以「↩ 回到 …」照旧能带回来。点「删掉这条线」或选中后按 Delete / Backspace 删线，底部提示「线删掉了 · 撤销」，撤销把原来那条线原样加回来（id、标签、理由、颜色都在）。讲解卡和回答卡的标题栏右侧有卡片小标「✦ <标签>」，有 `ai` 线时两端都显示，多条时显示最新一条（按 `xuegen.at`）后面加「等 n 条」，`title` 是「和《另一张的标题》有关」；点小标选中那条线，不拖动卡片、不触发双击放大，标题栏高度不变。新线刚收到时线和标签、卡片小标用 `var(--dur-3)` 淡入一次，不挪画布、不弹提示、不改选中；重开画布不再播，系统设了「减少动态效果」时直接出现。远看时 `ai` 标签在所有卡片上面（仍在底部输入框、工具条和理由小卡下面），近看时在卡片下面不挡正文；远看时 `ai` 标签的字号、行高、内边距和边框乘 `var(--far-k)`，屏幕上还是 12px，点它照样能看理由；缩到很小（`data-far-tiny`）只留线、标签隐藏，卡片小标跟着标题栏一起隐藏。看某条线时：悬停线、标签或卡片小标 150ms，不相关的卡片、线和标签变淡到 25%，这条线临时浮到卡片上面并播放指路动画；点中就是固定，固定时终点卡有一圈光、线上有沿线走的光点；移开 120ms 恢复，直接移到另一条线等新的满 150ms 才换，中间不恢复；Esc、点空白或点别的卡取消固定，平移缩放不取消，从手柄开始拖新线也清掉固定；从悬停变成固定同一条线不重放动画；远看时线宽、光点和 12px 命中范围按 `--far-k` 保持屏幕上大小；系统设了「减少动态效果」时线直接完整画出，没有光点、光圈和过渡。

**会发生什么**：讲解卡只和前面别的卡比，同一份资料、同一小节的讲解卡之间不连；回答卡不和它往上追到的那张卡、中间各张、以及同一张最上面的卡下面的别的回答卡连。已经和新卡有线的卡、已经和新卡这一组（讲解卡看同资料同小节，回答卡看同一张最上面的卡下面的所有回答卡）有 `ai` 线的卡都不在候选里。新卡这一组已经有 2 条终点在这一组里（`toNode` 是这一组的卡）的 `ai` 线时就不再连，别的小节连出去、终点在外面的不算。候选里只放全文，总长超过 24000 字时从最旧的开始改成「《标题》：小结」，还放不下就丢掉最旧的。模型回来的 `strength` 不到 5 或 `to` 为空就不连；`to` 不是候选编号、标签不到 2 字、理由为空会带原因重试一次；标签去掉首尾引号和句末标点后超过 12 字会重试；理由里提「新卡」「这张卡」或编号会带原因重试一次，重试还这样就收下。理由会规整公式和代码，超过 160 字裁到整句。写之前重读画布，两张卡都还在、旧卡重新算仍在候选里才写。同一时刻只跑一个连线请求。

**规则与限制**：
- 只在画布文件里加一条 `by: "ai"` 的线（`color: "6"`，`xuegen.why` 是理由，`xuegen.at` 是时间）；不写库外文件，不改课程页。
- 同一张画布上的同一张卡只发一次 `canvas-link`，成功、没有连、失败都算发过；界面没有等待状态，失败不提示。
- 删掉这条线后不会再自动连（同一张卡只在新卡出来时问一次）。
- 关掉「学根自己连线」后，已经连的线留着，新卡不再连。
- 连线回复带回 `edgeId` 时只让当前这张画布重读，别的画布不动。

**背后是谁**：界面 [bear/canvas-edges.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/canvas-edges.tsx)、[bear/canvas-card-link.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/canvas-card-link.tsx)、[bear/canvas-link-why.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/canvas-link-why.tsx)、[bear/canvas-page-links.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/canvas-page-links.ts)、[bear/canvas-page-tools.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/canvas-page-tools.tsx)、[bear/canvas-edge-spotlight.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/canvas-edge-spotlight.tsx)；逻辑 [core/canvas/edge-focus.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/canvas/edge-focus.ts)、[core/canvas/link-store.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/canvas/link-store.ts)、[core/canvas/link-view.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/canvas/link-view.ts)、[core/canvas/why-place.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/canvas/why-place.ts)；后端 [agent/canvas-link/](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/agent/canvas-link/README.md)、[shared/canvas-link.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/shared/canvas-link.ts)、[shared/learning-flow/learning-options.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/shared/learning-flow/learning-options.ts)；消息 `canvas-link` / `canvas-link-reply`。
**相关**：[点小节就讲](#点小节就讲) · [在卡上提问](#在卡上提问) · [流程与设定](/settings#流程与设定)

## 回到原处

**在哪、怎么用**：「正在学的那张」是最近一次点过「讲这节 / 讲下一张」出来的卡、最近一次在它上面提问的讲解卡，或最近一次点「看看对不对」提交答题的那张讲解卡；按画布记在 `localStorage` 的 `xuegen.canvas.learning.<id>`（读写包 try/catch）。这张卡完全在可见区外、且不是远看时，画布顶部中间出一个小按钮「↩ 回到 <标题>」（`.bear-float`，标题最长 16 字）；点了平移回去（不改缩放）并选中它，按钮消失。按钮带一个小 ×，关了就到下次离开再出。它不挡标题和右上角工具条，窄窗时放到它们下面一行；选中卡片的工具条出现、会和它重叠时移到工具条底边下 8px（按工具条实际位置算，不写死），不重叠不动。远看时不显示。

**会发生什么**：点「讲这节 / 讲下一张」的卡出来时记下那张卡；在讲解卡上提问时记下那张讲解卡（在回答卡上提问沿来源找到那张讲解卡）；点「看看对不对」提交答题时也记下那张讲解卡。卡片重新进入可见区时清掉关掉的状态，下次完全离开可见区再出现。

**规则与限制**：
- 只按画布记在浏览器本地存储，不写画布文件；卡片被删掉时按钮不出现。
- 平移只改视野位置、不改缩放，按可见区（扣掉顶部 56、底部输入框实际高度 + 32）移进去；窄窗时由样式把它放到标题和工具条下面一行，和选中卡片工具条重叠时按实际位置移到工具条底边下 8px。

**背后是谁**：界面 [bear/canvas-page-learning.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/canvas-page-learning.ts)、[bear/canvas-page-parts.tsx](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/skins/bear/canvas-page-parts.tsx)；逻辑 [core/canvas/learning-store.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/canvas/learning-store.ts)、[core/canvas/ask-view.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/canvas/ask-view.ts)。
**相关**：[画布页](#画布页) · [点小节就讲](#点小节就讲) · [在卡上提问](#在卡上提问)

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
- 文档结构：`nodes`（`id`、`type`：`text` / `file` / `link`、`x`、`y`、`width`、`height`，可选 `color` / `text` / `file` / `url`、`xuegen.kind`：`note` / `material` / `card` / `answer` / `concept` 及其它 `xuegen` 字段）、`edges`（`id`、`fromNode`、`toNode`，可选 `label` / `color`、`xuegen.by`：`flow` / `ai` / `user`，`why`）；文档 `xuegen` 有 `version: 1`、`title`、`subject`、`created`、`updated`，概念卡画布还有 `placed: string[]`（放过哪些概念页，删掉的卡不再补）；`plugins: Record<string, boolean>` 只存用户改过的画布插件开关（`teach` / `ask` / `link` / `find`，空对象不写，不认识的 id 原样保留）；`home: true` 表示这张是 `subject` 那一科的科目画布，只认 `true`，别的值当没有并原样留在 `rest`，补丁可以设 `home: true`，老文件没有这个字段读写不变（`shared/canvas-doc-types.ts`、`shared/plugins.ts`）。
- 科目画布：`canvas.openSubject`（`{ subject, today }`）返回 `{ canvasId, title, created }`。已有 `home: true` 且 `subject` 是这一科的画布就直接返回，不跑脚本、不写文件；有几张取 `created` 最早、再按 id。没有就在「`subject` 是这一科」或「放过这一科任意一门课的知识点卡」的旧画布里选，`subject` 写着别科的不选，取这一科知识点卡最多的、一样多取 `updated` 最新的；选中后先备份再补 `home: true` 和 `subject`，标题、卡片、位置、`placed`、`plugins` 都不动，也不补知识点。都没有才新建：标题用科目名（超过 80 字截断），带 `home: true`，有课就照 `canvas.fromCourse` 放课本和学过的知识点，没有课、没有书、没有知识点也建得成，课本放不进去不算失败，中途出错删掉半成品。
- 概念卡节点：`type: "file"`、`file` 和 `xuegen.path` 都是 `wiki/knowledge/concepts/….md` 库内相对路径，`xuegen` 有 `kind: "concept"`、`title`、`summary`（定义一句，≤ 200 字）、`course`、`chapter` / `section`（`null` 或 `Ch4` / `§4.1`）、`pages`、`lesson` / `lessonDate`、可选 `material` / `sections`（对上的资料节点和小节 id）、`open`（展开全文，默认收起）；宽 480、收起高 260，Obsidian 直接按 JSON Canvas 的 file 节点打开；正文不写进画布，用的时候从概念页现读（`shared/canvas-concept.ts`、`agent/canvas/hydrate.ts`）。
- 读写：主进程经 `canvasesRun` 分发 `canvas.*`（`main/data/canvases.ts`、`main/data/handler.ts`）；没配知识库时报「未配置知识库：请在终端运行 xuegen 并完成初始化。」；写文件用同目录临时文件 + rename（`writeAtomic`），每张画布一把 `.id.lock` 锁（最多等 2 秒，10 秒算过期锁，超时报「画布正在被另一处写，稍后再试」，`agent/canvas-fs.ts` 的 `withLock`）。
- 补丁：`applyCanvasPatch` 支持加 / 改 / 删节点、`raiseNodes` 把节点按顺序挪到最后（最上）、加 / 改 / 删连线、改标题和 `subject`、按 key 合并 `plugins`（`null` 删掉这个 key，全删光去掉 `plugins` 字段）；删节点会一起删掉连着它的连线；同一对节点、同一种 `by` 的重复连线跳过，自己连自己的边跳过；不认识的顶层、节点、连线字段按原样保留并写回（`rest`），列表顺序也保留（`shared/canvas-doc.ts`、`shared/canvas-doc-patch.ts`）。
- 上限：节点（含不认识的原始节点）2000 个、连线 4000 条、单个节点文字 20000 字、标题 80 字（`CANVAS_NODE_LIMIT` 等）；超限返回中文原因，不写文件。
- 解析失败（不是合法 JSON、缺 `nodes` / `edges` 数组等）读文件报「画布文件损坏：<原因>」，列表里标 `broken`（`canvas-store.ts` 的 `readCanvas`、`scanCanvasDir`）。

**规则与限制**：
- 画布 id 只能是日期编号（`YYYY-MM-DD-NN`）或小写字母数字连字符的 slug，不能带 `/`、`..`（`isCanvasId`）；画布路径必须在 `wiki/canvases/` 里，目录不能是符号链接、不能指向库外（`canvas-fs.ts`）。
- 画布列表按 `updated` 倒序，`updated` 空时用文件 mtime；`canvas.patch` 只有内容真的变了才改 `updated` 并写文件（`applyCanvasPatch` 的 `changed`）。
- 画布数据只走 `canvas.*` 数据通道，没有脚本命令。同一科目同时来的 `canvas.openSubject` 在主进程按「库 + 科目」合并成一个还没回来的请求，失败后清掉，下次能重试；建好的科目画布里删掉的知识点卡再打开不会被放回来。`canvas.fromCourse` 和预览的 `existingCanvasOf` 先找这一科的科目画布，没有才按原来的规则找。
- 本地界面状态只在浏览器存储里：当前画布 `xuegen.canvas.current`、每张视野 `xuegen.canvas.view.<id>`、正在学的那张 `xuegen.canvas.learning.<id>`、提问草稿 `xuegen.canvas.askDraft.<id>`、当前页 `xuegen.nav.page`（`core/canvas/current.ts`、`view-store.ts`、`learning-store.ts`、`ask-store.ts`、`core/nav/use-nav-page.ts`）；这些丢了不影响库里的画布文件。

**背后是谁**：格式与补丁 [shared/canvas-doc.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/shared/canvas-doc.ts)、[shared/canvas-doc-types.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/shared/canvas-doc-types.ts)、[shared/canvas-doc-patch.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/shared/canvas-doc-patch.ts)；主进程读写 [agent/canvas-store.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/agent/canvas-store.ts)、[agent/canvas-fs.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/agent/canvas-fs.ts)、[main/data/canvases.ts](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/main/data/canvases.ts)；渲染层状态 [core/canvas/](https://github.com/GongJiYang/xuegen/blob/desktop/apps/desktop/src/renderer/core/canvas/README.md)；数据种类 `canvas.list`、`canvas.read`、`canvas.create`、`canvas.patch`、`canvas.trash`、`canvas.trashList`、`canvas.restore`、`canvas.openSubject`、`canvas.addMaterial`、`material.choices`、`material.open`。
**相关**：[侧栏「画布」一组](#侧栏「画布」一组) · [画布页](#画布页) · [回收站里的画布](#回收站里的画布) · [库 lint 与改名](/cli#库-lint-与改名-结构检查新旧布局都认) · [数据通道本体](/cli) · [架构图](https://gongjiyang.github.io/xuegen/graph/)
