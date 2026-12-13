# pyramid — 知识金字塔（#180 第 1/3 批）

开课时这一科的「科目 → 章 → 节 → 知识点」结构图（设计稿 `docs/wiki/public/designs/remaining-1214.html` 第 ③ 节）。
数据全部来自科目页已有的 `SubjectOutlineView`（`core/subject/outline-view.ts`），不加后端；学过为绿、今天为橙、
没学为虚线，每个知识点都看得出自己在哪一层。全是纯函数，不碰 React、client 或时钟；手绘抖动与配色在 2/3 的皮肤里做。

| 文件 | 职责 |
|---|---|
| `pyramid-tree.ts` | 纯函数 `pyramidTree`：科目 → 章 → 节 → 知识点四层，章 / 节状态（学过 / 今天 / 没学）、末尾连续没学的章合成一个节点、一节最多 4 个知识点、摘要与计数；聚焦章里学过的节折成「已学 n 节」，点开再展开。 |
| `pyramid-layout.ts` | 纯函数 `layoutPyramid`：按测宽函数算子树宽、逐层排节点与连线（没学的边用虚线），同一输入结果固定。 |
| `level-path.ts` | 纯函数 `conceptLevel`：知识点挂在「科目 › 章 › 节」的哪一层，给术语悬停卡用。 |
| `use-pyramid.ts` | `usePyramid(subject, subjectTitle)`：按今天取 `subject.outline`，ready 时转成金字塔树。 |
| `strings.ts` | 金字塔文案（标题、摘要、层级名、没学区间、+n、层级行、放大 / 收起 / 展开）。 |
