# shelf-book

书房里「打开 →」打开的那本书的会话（shelf-1206 ②）：一本书一个会话，一直用同一个，不按天换。

- `use-book-session.ts`：`useBookSession`，读设置里的 `bookSessions` 重开会话；新开的书第一句话套上书的上下文与 `⟦xuegen:book|…⟧` 标记。
- `book.ts`：`bookOf(messages)`，从会话第一条带标记的用户消息认出书。
- `strings.ts`：按钮、标记标签、输入框 placeholder 和第一句的上下文模板。
