import { useState, type KeyboardEvent, type ReactElement } from "react";
import type { Folder, FolderToday } from "../../core/nav/folders.js";
import type { NavPage } from "../../core/nav/use-nav-page.js";
import { navStrings } from "../../core/nav/strings.js";
import { askStrings } from "../../core/chat/ask-strings.js";
import { IconChevron } from "./side-icons.js";
import { SessionRowButton } from "./sidebar-session-row.js";
import { moveSidebarFocus } from "./use-sidebar-area-keys.js";

function whenLabel(today: FolderToday): string {
  if (today.when === "today") return navStrings.todayRow;
  if (today.when === "tomorrow") return navStrings.tomorrowRow;
  if (today.when === "learning") return navStrings.learningRow;
  return (today.date ?? "").slice(5);
}

export function FolderView(props: {
  folder: Folder;
  defaultOpen: boolean;
  onPage(page: NavPage): void;
  onPickSession(file: string): void;
}): ReactElement {
  const { folder, defaultOpen, onPage, onPickSession } = props;
  const [open, setOpen] = useState(defaultOpen);
  const [showAll, setShowAll] = useState(false);
  const currentIndex = folder.rows.findIndex((row) => row.current);
  const firstRows = showAll ? folder.rows : folder.rows.slice(0, 3);
  const current = currentIndex >= 3 && !showAll ? folder.rows[currentIndex] : undefined;
  const rows = current === undefined ? firstRows : [...firstRows, current];
  const headSelected = !open && currentIndex >= 0;

  return (
    <div className="bear-side-folder" data-key={folder.key}>
      <div className="bear-side-folder-headrow">
        <button
          type="button"
          className="bear-side-caret-btn"
          aria-label="展开 / 收起"
          aria-expanded={open}
          onClick={() => setOpen((value) => !value)}
        >
          <span
            className="bear-side-glyph bear-side-caret"
            data-open={open ? "true" : undefined}
            aria-hidden="true"
          >
            <IconChevron size={14} />
          </span>
        </button>
        <button
          type="button"
          className={"bear-side-item bear-side-folder-head" + (headSelected ? " is-on" : "")}
          data-sidebar-nav="true"
          title={folder.name}
          aria-current={headSelected ? "page" : undefined}
          onClick={() => setOpen((value) => !value)}
          onKeyDown={(event: KeyboardEvent<HTMLButtonElement>) => {
            if (event.key !== "ArrowUp" && event.key !== "ArrowDown") return;
            event.preventDefault();
            moveSidebarFocus(event, event.key === "ArrowDown" ? 1 : -1);
          }}
        >
          <span className="bear-side-text">{folder.name}</span>
          {folder.waiting ? (
            <span className="bear-side-ask" aria-label={askStrings.waitingDot}>
              {askStrings.waitingTag}
            </span>
          ) : (
            folder.dot === "today" && <span className="bear-side-dot" aria-label="今天有课" />
          )}
        </button>
      </div>
      {open && (
        <div className="bear-side-folder-kids">
          {(folder.todayRows ?? (folder.today === null ? [] : [folder.today])).map((today, index) => (
            <button
              key={`${today.full}-${today.label}-${index}`}
              type="button"
              className={"bear-side-item bear-side-sub bear-side-today" + (today.active ? " is-on" : "")}
              title={today.full}
              onClick={() => {
                if (today.when !== "learning") onPage("session");
                today.open();
              }}
            >
              {today.label !== "" && (
                <>
                  {today.when !== "none" && (
                    <span className="bear-side-when">{whenLabel(today)}</span>
                  )}
                  <span className="bear-side-topic is-today">
                    {[today.label, today.topic].filter((part) => part !== "").join(" ")}
                  </span>
                </>
              )}
              {today.busy ? (
                <span className="bear-side-busy">{navStrings.busy}</span>
              ) : (
                <span className={"bear-side-go" + (today.label === "" ? " bear-side-go-solo" : "")}>
                  {today.when === "learning" ? navStrings.continueLearning : today.started ? navStrings.continueLesson : navStrings.startLesson}
                </span>
              )}
              {today.busy && <span className="bear-side-pulse" aria-label={navStrings.busy} />}
            </button>
          ))}
          {rows.map((row) => (
            <SessionRowButton key={row.file} row={row} onPage={onPage} onPickSession={onPickSession} />
          ))}
          {folder.rows.length > 3 && (
            <button type="button" className="bear-link bear-link--soft bear-side-more" onClick={() => setShowAll((value) => !value)}>
              {showAll ? navStrings.less : navStrings.older(folder.rows.length - 3)}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
