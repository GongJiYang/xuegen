# shelf-book

书房里「打开 →」打开的那本书的会话（shelf-1206 ②）：一本书一个会话，一直用同一个，不按天换。

- `use-book-session.ts`：`useBookSession`，读设置里的 `bookSessions` 重开会话；新开的书第一句话套上书的上下文与 `⟦xuegen:book|…⟧` 标记。
- `book.ts`：`bookOf(messages)`，从会话第一条带标记的用户消息认出书。
- `book-view.ts`：`bookPanelView(outline)`，把 `shelf.outline` 转成右栏的分段 / 目录视图；跟课读的书只用目录。
- `panel-strings.ts`：右栏（分段 | 要点）的文案。
- `use-book-panel.ts`：`useBookPanel(current)`，读 `shelf.outline`、按需取一条要点，并把「问这段」暂存在草稿里交给输入框。
- `strings.ts`：按钮、标记标签、输入框 placeholder 和第一句的上下文模板。
