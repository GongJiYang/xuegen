# subject — 科目页（第 2/4 批）

科目页的章 / 知识点视图模型。数据来自 `subject.outline`（`shared/subject-outline.ts`），
书的目录与分段形状见 `shared/shelf-overview.ts`。不含样式，界面在后续批次接入。

| 文件 | 职责 |
|---|---|
| `outline-view.ts` | 纯函数 `subjectOutlineView`：把书目录 / 分段、课次、课后读、概念页码拼成「章 → 节 → 课次 / 课后读 / 知识点」与知识点页签。 |
| `chapter-skip.ts` | 纯函数 `chapterSkip`：没课次的章在课程页「不学」里命中就写「不学：原因」，否则写「未排课」。 |
| `use-subject-outline.ts` | `useSubjectOutline(subject)`：按科目 id 取 `subject.outline`，经 `useBoardResource` 建模三态；科目为 null 时不发请求，今天在取数时现读。 |
| `strings.ts` | 科目页文案（页签、进度摘要、章状态、不排、课外）。 |
