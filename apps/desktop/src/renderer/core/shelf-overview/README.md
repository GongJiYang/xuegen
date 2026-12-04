# shelf-overview — 书房弹框的整本书进度表

一本书的全部进度：上面「三行对照」——主课讲 / 课后读 / 自己读各一行，短条或小方块加一句话（按星期读
书只一行「按星期读」，设计稿 `docs/desktop/mockups/shelf-overview-1130.html` 方案 B）；下面逐节一行
的表格、不读的页与去向、按书切换的标签（`batch6-shelf.html` ④ 6–8）。

数据来自 `shelf.overview`（`skills/reading/shelf-overview.mjs`，类型在 `src/shared/shelf-overview.ts`）。

- `strings.ts`：这张表的全部文案（`core/strings.ts` 已到 300 行上限，所以单放一份）。
- `summary.ts`：三行对照（`summaryOf`）。
- `view.ts`：`shelfOverviewView`（一本书 → 整张表）、`bookTabs`（按书切换的分组与标签）、`pickBook`。
- `use-shelf-overview.ts`：取数据、按书切换（`shelf.overview`，没书就不发请求）。
- `panel.ts`：给皮肤的 `shelfOverview` 字段（`ReadingPanelProps` 里可选）。
- `view.test.ts`：一份合成书页的期望值，逐条钉住三行对照、格、说明行、切换。

纯函数：不读时钟（今天取 `overview.today`）、不 import React / 皮肤 / client，皮肤只画结果。
