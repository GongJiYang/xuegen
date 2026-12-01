# shelf-draft — 加书草稿卡

学根按 reading 技能「加书」写草稿到 `wiki/shelf/.drafts/<slug>.md`（先分段、先算排法，
不直接动书房），桌面用 `shelf.drafts` 读出来画成卡（设计稿 `shelf-pacing-1130.html` ③ ④）。

- `strings.ts`：这张卡的全部文案（`core/strings.ts` 已到上限，所以单放一份）。
- `view.ts`：`draftCardView`（草稿 → 卡）；放得下给分段表与「加上以后每天合计」，
  放不下给几种排法。`DAILY_CAP` / `SEGMENT_CAP` 也在这里。
- `panel.ts`：给皮肤的 `drafts` 字段（`ControlFeedView` 里可选）。
- `use-drafts-panel.ts`：把草稿列表翻成卡、记住哪张在忙或刚失败。
- 卡画在总控右栏 feed 末尾（B6b）；接受走 `shelf.draftAccept`，不加了走 `shelf.draftDrop`。
