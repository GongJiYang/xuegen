# plan-draft — 课程草稿卡

学根按 plan-intake 技能写草稿到 `wiki/plans/.drafts/<slug>.json`，桌面用 `plan.drafts` 读出来
画成卡（设计稿 `plan-map-1208.html` ②）。这一层只管数据到视图与接线；卡片本身画在 Bear 的
5/5 单里。

- `strings.ts`：这张卡的全部文案（`core/strings.ts` 已到上限，所以单放一份）。
- `view.ts`：`planDraftCardView`（草稿 → 卡）；三种去处 `route` / `now` / `shelf`，读坏的草稿只出标题与错误。
- `panel.ts`：给皮肤的 `planDrafts` 字段（`ControlFeedView` 里可选）。
- `use-plan-drafts.ts`：把草稿列表翻成卡、记住哪张在忙或刚失败；选「按路线」就直接
  `plan.draftAccept`（不管草稿原来放在哪），其余去处代发一句 `⟦xuegen:plan-accept⟧` 交给学根接着做。
