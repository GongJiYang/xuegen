import type { KeyboardEvent, ReactElement } from "react";
import type { FolderRow } from "../../core/nav/folders.js";
import type { NavPage } from "../../core/nav/use-nav-page.js";
import { navStrings } from "../../core/nav/strings.js";
import { askStrings } from "../../core/chat/ask-strings.js";
import { IconBook } from "./side-icons.js";
import { moveSidebarFocus } from "./use-sidebar-area-keys.js";

export function SessionRowButton(props: {
  row: FolderRow;
  onPage(page: NavPage): void;
  onPickSession(file: string): void;
  showDate?: boolean;
  fallbackTitle?: string | undefined;
}): ReactElement {
  const { row, onPage, onPickSession } = props;
  const title = props.fallbackTitle ?? row.title;
  return (
    <button
      type="button"
      className={"bear-side-item bear-side-sub" + (row.current ? " is-on" : "")}
      data-sidebar-nav="true"
      aria-current={row.current ? "page" : undefined}
      title={row.title}
      onClick={() => {
        onPage("session");
        onPickSession(row.file);
      }}
      onKeyDown={(event: KeyboardEvent<HTMLButtonElement>) => {
        if (event.key !== "ArrowUp" && event.key !== "ArrowDown") return;
        event.preventDefault();
        moveSidebarFocus(event, event.key === "ArrowDown" ? 1 : -1);
      }}
    >
      {row.lesson !== null ? (
        <>
          <span className="bear-side-lesson">{row.lesson}</span>
          <span className="bear-side-date">{row.date}</span>
          <span className="bear-side-topic">{row.topic}</span>
        </>
      ) : row.book ? (
        <>
          <span className="bear-side-bookicon" aria-hidden="true">
            <IconBook size={12} />
          </span>
          {title}
        </>
      ) : props.showDate ? (
        <>
          <span className="bear-side-date">{row.date}</span>
          <span className="bear-side-topic">{title}</span>
        </>
      ) : (
        title
      )}
      {row.waiting === true && (
        <span className="bear-side-ask" aria-label={askStrings.waitingDot}>
          {askStrings.waitingTag}
        </span>
      )}
      {row.busy && <span className="bear-side-pulse" aria-label={navStrings.busy} />}
    </button>
  );
}
