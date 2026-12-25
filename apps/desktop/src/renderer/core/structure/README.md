# structure — 知识结构（#180 第二版 2/4）

科目页「知识结构」页签与学习栏「这节课」的数据层（设计稿 `docs/wiki/public/designs/pyramid-1214.html`
与风格样张 C · 横向思维导图）。数据来自 `subject.structure`（`src/shared/subject-structure.ts`），
不另写后端。全是纯函数，不碰 React、client 或时钟；`use-structure.ts` 是唯一的钩子外壳。

| 文件 | 职责 |
|---|---|
| `strings.ts` | 知识结构文案（页签名、章 / 节 / 知识点行、筛选、详情字段、这节课摘要、空态）。 |
| `mind-map.ts` | 纯函数 `mindMapView`：整科横向思维导图（根 → 章 → 节 → 知识点四列），只展开聚焦那一章，末尾连续没学的章合成一张，术语做成标签，依赖只连视图内的知识点。 |
| `mind-map-cards.ts` | `mindMapView` 的卡片构造（章 / 节 / 知识点 / 根 / 合成章 / 今天要讲）与 key 规则；拆出来是为了守住单文件 300 行。 |
| `detail.ts` | 纯函数 `conceptDetail`：点一个知识点出详情（层级路径、定义、术语、书上页码、学于、依赖、被用到、Anki 卡数、仍待验证）。 |
| `lesson.ts` | 纯函数 `lessonView` 与 `lessonPrereqs`：这节课的几节（有课次先按课次找小节、找不到再按日期；chips 用节自己的 plan，全空且「今天要讲」有计划时合成一张「今天要讲」）、这节课摘要、要用到的旧知识；`alignToday` 按目标课次对齐，`null` 不再当成上完。 |
| `use-structure.ts` | `useStructure(subject, lesson?)`：按今天取 `subject.structure`；有课次时按这个课次从 `course.today` 找、找不到再从 `subject.structure` 自己的小节里找，两边都没有就不出这条；没给课次用默认那节 `openLessonOf`。没有科目时不发请求、保持加载中。 |
| `structure-fixture.ts` | 测试用的手写 `SubjectStructure`（Ch1–Ch3 学过、Ch4 今天、Ch5–Ch10 没学）。 |

## 视图约定

- `MindMapView.root` 是科目卡；`columns` 是**三列**（章 / 节 / 知识点），根不重复放进 `columns`。
- 卡片 key：根 `root`、章 `ch-<章 label>`、合成章 `rest`、节 `sec-<章 label>-<节 label>`、
  知识点 `c-<概念 path>`、今天要讲 `today-plan`。连线 `edges` / `deps` 都用这些 key。
- `focusChapter` 选项与返回值都是**章 label**（如 `Ch4`）；`focusSection` 是**节 label**（如 `§4.6`），
  传 `null` 表示不选节（列 3 给整章知识点）；`selected` 是**概念 path**。
- `dim` 只标在未聚焦的章上；`selected` 亮起知识点本身和它的祖先章 / 节。
- `filter=today` 时列 3 换成「要用到的旧知识」（`lessonPrereqs` 的结果）。
- 空结构（没有链书或目录）时 `columns` 三列都为空，皮肤用 `structureStrings.empty` 提示。
