# route-import — 导入路线、填资料

把一份计划文件读成路线草稿，用户核对后接受，再逐门填学习资料（设计稿 `import-1210.html`
第 1、3、4 步）。数据是 `route.*`（`route-draft.mjs` 读写 `wiki/plans/.routes/<名字>.json`）
和单独的读计划调用 `route-read`（`src/shared/route-read.ts`）。这一层只把数据翻成视图与文案，
弹框本身画在 Bear 的单里。

- `request.ts`：`requestRouteRead`，把计划文件或文本发给 `route-read`，等同一 `requestId` 的回话，
  180 秒没有回话就返回超时错误。
- `fill-draft.ts`：`ensureFillDraft` 保证 `current-route` 草稿存在、且和现在的 route.md 一致；
  路线变了就丢掉旧草稿重建，把还在未开始周期里的旧资料补回去。
- `use-route-drafts.ts`：路线页签顶上那条提示（导入草稿 / 接着填），加上丢掉与重读。
- `use-route-import.ts`：导入弹框的阶段（选文件、读、失败、核对、接受），含重新读、改周期设置、
  先存着、丢掉、到总控里说。
- `use-route-fill.ts`：填资料弹框的阶段（关着、加载、失败、逐门填、写进计划），含候选缓存、
  练习来源、上一门 / 下一门、从书房选。
- `strings.ts`：导入、核对、填资料三个弹框的全部文案（`core/strings.ts` 已到上限，所以单放一份）。
- `slug.ts`：`newRouteSlug` 按日期起草稿名（重名加 `-2`、`-3`）；`isPlanFile` 只认
  Markdown / PDF / 纯文本。
- `review-view.ts`：`routeReviewView`（草稿 → 核对弹框）——五项设置与出处行号、保留的周期、
  「和现在比」、提示与问题、能不能接受。
- `fill-view.ts`：`routeFillView`（草稿 + 当前科目 → 填资料弹框）——按周期排的科目、已填几门、
  在学的一段、一门的角色与估课次；`candidateRows` 列候选资料与标签，`firstSubject` 决定先停在哪门。
  `PRACTICE_OPTIONS` 是「练习从哪来」的四项。
