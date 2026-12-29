# agent/canvas-course — 把学过的概念页放到画布

负责 `canvas.fromCourse` / `canvas.fromCoursePreview` / `canvas.openSubject` / `canvas.startLesson`：按一门课的 `domain.mjs structure` 找这门课的概念页，排成一张画布，按科目找或建科目画布；`canvas.startLesson` 用 `domain.mjs outline` 找课次覆盖的书的目录小节、对到画布资料节点的小节并记下 `lessons` / `learning`；不调模型，不改概念页、课程页或会话。

- `select.ts`：纯函数 `selectCourseCards()` / `groupCourseCards()`：按页码对上课程的书、存库记录属于这门课、或页里有 `[[courses/<slug>` 链接挑页；对上的小节取页码最靠前的，跨章和没有页码的进「总览」；路径换成库内相对路径。
- `material.ts`：纯函数 `attachMaterialSections()`：资料节点的小节和 structure 的小节先按 `§4.1` / `4.1` 编号对；没有编号时把知识点印页按书页 `page_offset` 换成 PDF 页对，重叠页数达到较短范围一半才算，不是正文的小节不算。
- `layout.ts`：纯函数 `layoutCourseCards()`：资料卡在最左，每组一个 `pill` 小标题笔记（宽 480，和概念卡一样），下面按小节顺序排概念卡（宽 480、收起高 260），一列最多 4 张，卡隔 48、列隔 96、组隔 160；组按原顺序可换行，行间隔 160，同一行顶边对齐，选换行位置让整张画布（含资料卡）的宽高比最接近 1.6；同组相邻两张连 `flow` 线。
- `plan.ts`：纯函数 `planNewCanvas()` / `planSupplementCanvas()`：新建画布的全部节点；已有这门课的画布只补没放过的页，接在对应组最后（没有那组就在最右边加一组），`xuegen.placed` 记放过的页，删掉的卡不再补。
- `home.ts`：选画布的规则：已有同科 `home` 取 `created` 最早，旧画布按这一科的知识点卡最多、`updated` 最新选，跳过 `subject` 写着别科的，`existingCanvasOf` 先找这一科的科目画布；`run.ts` 的 `openSubject()` 按「已有科目画布 → 旧画布备份后补 `home` 和 `subject` → 新建带 `home` 的科目画布」打开科目画布，同一科目的并发请求由主进程合并。
- `run.ts`：`fromCourse()` / `fromCoursePreview()` / `openSubject()`；新建失败清掉半张画布，补页或采用旧画布前备份到 `<XUEGEN_HOME>/backups/canvases/<id>-<时间>.canvas`（每张留最近 5 份），没有要补的就不碰文件。
- `lesson.ts`：`startLesson()` 按画布 `subject`、课程和课次查 `outline`，有书就找或放资料节点到现有卡片左边，按课次的小节范围和书的目录把标签对到资料节点的小节，跳过不是正文的行，对不到的进 `missing`，写 `lessons[键]` 和 `learning`，保留已学过课次的 `at` 和还在的小节 id。
- `section-number.ts`：从 `shared/section-number.ts` 转出 `labelNumber()` / `extractSectionNumber()`，从目录标签和资料小节标题取小节号，`material.ts` 和 `lesson.ts` 共用。
- `io.ts`：真实文件接线（画布读写、`addMaterial({ shelf })`、备份、读概念页）；`index.ts` 统一导出。

不负责：界面渲染（8b）、画布文件格式本身（`shared/canvas-concept.ts`、`shared/canvas-course.ts`）。
