# map — 学习地图（第 2/3 批）

学习地图页的纯函数视图模型与数据钩子。数据来自 `map.subjects`（`shared/learning-map.ts`）；
结构树复用科目页的 `subject.outline`（`core/subject/outline-view.ts`）。不含样式，界面在 3/3。

| 文件 | 职责 |
|---|---|
| `map-view.ts` | 纯函数 `mapView` / `relatedKeys`：摘要、分块节点、状态行与进度，选中时的相关蓝框。 |
| `tree-view.ts` | 纯函数 `treeView`：书 → 章 → 节的树，前 8 章、讲一半的章展开节、课次区间。 |
| `use-learning-map.ts` | `useLearningMap()`：按今天取 `map.subjects`，经 `useBoardResource` 建模三态。 |
| `strings.ts` | 学习地图文案（标题、摘要、图例、抽屉、树）。 |
