# core/terms — 术语悬停与「术语」页签

认出回答里的库内术语、决定哪几处要标、把词表和标注计划交给皮肤。纯逻辑，不含样式。

- `strings.ts`：术语悬停与页签的全部文案（`termStrings`）。
- `term-index.ts`：`buildTermIndex` 把各科目的 `domain.glossary` 合并成 `TermIndex`（`byKey` + 按长度降序的 `keys`），词条带定义回填与来源信息。
- `mark-terms.ts`：`planTerms` 把每个词分给整条回答里第一个包含它的文字块；`markTerms` 在 HAST 里把词包成 `span.xg-term`（带 `data-subject`，供小框按科目取定义），跳过代码、链接、公式。`searchableText` 遮蔽行内代码、公式和 wikilink，供几处共用。
- `answer-subjects.ts`：总控按每条回答挑科目（`answerSubjects` / `answerGlossaries` / `scopedTermIndex`）——科目名 / 课程名 / 书的短名，或该科两个以上专属术语才算在讲这一科；同名术语归专属术语命中更多的一科，证据相同不标。
- `context.ts`：`TermIndexContext`、`TermScopeContext`（App 提供）与 `TermPlanContext`（`MessageRenderer` 提供），皮肤经 `useTermMarks` / `useTermIndex` / `useTermInfo` 读取。
- `use-session-terms.ts`：按科目 id 读取词表并缓存，返回各科 `DomainGlossary`（怎么建索引由调用方决定）；单个科目失败跳过。
- `terms-view.ts`：`termsTabView` 生成「术语」页签的视图模型（今日新词 + 这节用到的旧术语）。
- `session-subjects.ts`：`sessionSubjectIds` 决定这次会话认哪些科目的词（课程 / 书 / 问答只认本科目，总控认所有有概念页的科目）；`subjectNames` 给出各科的科目名 / 课程名 / 书短名，供总控按回答认科目。
- `actions.ts`：`TermActionsContext` 提供小框两个按钮（打开概念页 / 问这门课）。
- `use-term-wiring.tsx`：App 的术语线路（科目、词表、阅读层、动作）与 `TermScope` 提供者。
