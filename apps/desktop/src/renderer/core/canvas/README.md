# canvas — 画布数据层

画布文件（`.canvas`）在渲染进程的状态与读写：经 `core/client.ts` 的数据通道访问主进程，不含样式与界面。

| 文件 | 职责 |
|---|---|
| `patch-queue.ts` | 纯函数队列：补丁分类、连续移动合并、文字补丁合并、失败补丁回队首、未发补丁重放。 |
| `use-canvases.ts` | 画布列表：加载、新建、移入回收站、恢复、改名；库变化时重读，失败保留旧列表并给 `error`。 |
| `use-canvas-doc.ts` | 单张画布：加载状态（idle / loading / ready / missing / error）、本地立即应用补丁、一次一个按顺序发送、文字补丁 500ms 防抖、失败停在队首可重试、换 id / 卸载 / pagehide 立刻 flush、旧回应按 ticket 丢弃；`reload()` 强制重读（放资料 / 拆目录成功后用）。 |
| `doc-view.ts` | 翻译层纯函数：`docToState` 把文档转成 `CanvasState`；`actionToPatch` 把 `CanvasAction` 转成 `CanvasPatch`（含测量尺寸写回）；`restorePatch` 算出删除后撤销用的补丁；随机 `note:` / `edge:` id。 |
| `material-view.ts` | 资料卡纯函数：从节点读资料字段、按格式 / 页数 / 网址判断「书 / 论文 / 网页 / 文章」、节数与页数小字（单节 / `needs-model` / `no-text` 不写节数，网页写「网页」，PDF 只写页数）、三层小节分组、PDF 页码小字、占位卡标题。 |
| `material-placement.ts` | 资料落点排布纯函数：从目标点起先往右找空位，一行最多 4 份，放不下换行往下 560，最多找 40 个位置；所有放资料的路共用。 |
| `material-split-request.ts` | 渲染进程发 `material-split` 请求并等 `material-split-reply`（带超时）。 |
| `stack.ts` | 叠放纯函数：重叠 ≥ 较小卡 30% 连成一摞、顶卡、摊开排布（向右 24px、一行最多 4 张、避开别的卡整块下移）、小胶囊缩放补偿。 |
| `teach-view.ts` | 画布讲课纯函数：读讲解卡、按资料 + 小节找已有卡片与进度、卡片元数据（是否最新、是否讲完、页码）、骨架卡摆位。 |
| `teach-store.ts` | 画布讲课请求的模块级小 store：按画布 + 资料 + 小节记 pending / 骨架阶段 / 错误 / 最近回复，卸载不丢；回复到达后按 `ahead` 自动发 `prepare`。 |
| `tidy.ts` | 整理纯函数：只推开有重叠的卡，没叠的不动，被推的卡之间和与没动的卡之间留 16px，确定且一定结束。 |
| `card-push.ts` | 转出 `shared/canvas-card-push.ts` 的推卡纯函数：同列（左边线 ± 8px）里下面、没被拖过、会被压到的讲解卡 / 回答卡 / 笔记 / 链接依次往下推并保持原间距；临时高度变化只算界面位移。 |
| `ask-view.ts` | 画布提问与回到原处的纯函数：按卡片种类取标题、笔记取前 12 字、沿回答卡来源找讲解卡、回到按钮标题截 16 字、判断矩形是否完全在视野外、回到按钮与工具条重叠时下移到的位置。 |
| `ask-store.ts` | 画布提问请求的模块级 store：骨架位置、pending / error、回复到达后的待处理节点、草稿 localStorage 读写。 |
| `grade-store.ts` | 画布答题请求的模块级 store：按画布 + 卡片记 pending / 错误 / 最近结果，回复到达后通知重读。 |
| `link-store.ts` | 画布自动连线请求的模块级小 store：同一画布 + 卡片只发一次，回复带 `edgeId` 时记下到达并通知当前画布重读；没有等待状态和失败提示。 |
| `link-view.ts` | 画布自动连线纯函数：按卡找最新 `ai` 线、对面卡和条数，算另一张（卡片小标看对面、线上标签看 `fromNode`）、截 12 字标题，并转出理由小卡摆位函数。 |
| `why-place.ts` | 理由小卡摆位纯函数：线上中点先试上下、再试左右对齐空当两侧，避开曲线和两头卡、线上字（留 8px），都放不下按碰线点数和重叠面积兜底；平移缩放保持已选位置种类；小标锚点夹进可见区；按视图换算连线和标签取样矩形。 |
| `learning-store.ts` | 「正在学的那张」按画布记在 localStorage。 |
| `page-far.ts` | 画布页远看纯函数：按实际卡片宽高给讲解卡、回答卡、资料卡算标题与正文行数。 |
