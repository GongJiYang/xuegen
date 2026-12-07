/** Bear 对话区的空状态：书的会话用书自己的两行，其余照旧用通用文案。 */

import type { ReactElement, ReactNode } from "react";
import type { BookPanelView } from "../../core/shelf-book/book-view.js";
import { bookPanelStrings } from "../../core/shelf-book/panel-strings.js";
import { strings } from "../../core/strings.js";

export function ThreadEmpty({
  book,
  header,
  noModels,
  modelsReason,
}: {
  book: BookPanelView | "loading" | "failed" | null | undefined;
  header: ReactNode;
  noModels: boolean;
  modelsReason: string | null;
}): ReactElement {
  if (book === "loading" || (book !== null && book !== undefined && book !== "failed")) {
    const title =
      book === "loading" ? bookPanelStrings.emptyLoadingTitle : bookPanelStrings.emptyTitle(book.short);
    return (
      <div className="bear-ask-empty">
        <p className="bear-ask-empty-title">{title}</p>
        <p className="bear-ask-empty-note">{bookPanelStrings.emptyNote}</p>
      </div>
    );
  }
  return (
    <p className="bear-empty">
      {header !== null
        ? strings.control.emptyToday
        : noModels && modelsReason
          ? strings.chat.loginHint
          : strings.chat.empty}
    </p>
  );
}
