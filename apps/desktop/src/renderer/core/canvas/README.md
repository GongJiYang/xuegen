# canvas — 画布数据层

画布文件（`.canvas`）在渲染进程的状态与读写：经 `core/client.ts` 的数据通道访问主进程，不含样式与界面。

| 文件 | 职责 |
|---|---|
| `patch-queue.ts` | 纯函数队列：补丁分类、连续移动合并、文字补丁合并、失败补丁回队首、未发补丁重放。 |
| `use-canvases.ts` | 画布列表：加载、新建、移入回收站、恢复、改名；库变化时重读，失败保留旧列表并给 `error`。 |
| `use-canvas-doc.ts` | 单张画布：加载状态（idle / loading / ready / missing / error）、本地立即应用补丁、一次一个按顺序发送、文字补丁 500ms 防抖、失败停在队首可重试、换 id / 卸载 / pagehide 立刻 flush、旧回应按 ticket 丢弃。 |
| `doc-view.ts` | 翻译层纯函数：`docToState` 把文档转成 `CanvasState`；`actionToPatch` 把 `CanvasAction` 转成 `CanvasPatch`（含测量尺寸写回）；`restorePatch` 算出删除后撤销用的补丁；随机 `note:` / `edge:` id。 |
