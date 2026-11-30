# shelf-week — 书房「这周每天读多少页」

总控「书房」块顶上的 7 根小柱（设计稿 `docs/desktop/mockups/shelf-pacing-1130.html` ①）：
每天一根，柱子里按书叠段，虚线上是每天上限，点一根出那天的明细。

数据来自 `shelf.week`（`bookshelf.mjs week --json`，类型在 `src/shared/shelf-draft.ts` 的
`ShelfWeek`）。

- `strings.ts`：这张图的全部文案（`core/strings.ts` 已到 300 行上限，所以单放一份）。
- `view.ts`：`shelfWeekView(week, today)`（周 → 柱、图例、一句话总结）。柱子高度按
  `max(cap, 这周最大的一天)` 缩放，`capAt` 同一条比例，皮肤直接乘 px 用。
- `panel.ts`：给皮肤的 `shelfWeek` 字段（`ControlPanelProps` 里可选）。
- `view.test.ts`：真实库 11-30 那周的期望值，逐条钉住缩放、颜色、叠段、明细、总结。

颜色跟书走，不跟名次走：这周出现过的书按 `slug` 升序，前 4 本依次 1、2、3、4，
第 5 本起合成一段「其他」（0）。同一天里 color 0 的几本只出一段。

纯函数：不读时钟（`today` 由调用方给，来自 `use-control-panel` 的 `todayKey()`），
不 import React / 皮肤 / client，皮肤只画结果。
