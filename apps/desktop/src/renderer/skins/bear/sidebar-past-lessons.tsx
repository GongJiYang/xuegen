import { useState, type ReactElement } from "react";
import type { FolderRow } from "../../core/nav/folders.js";
import type { NavPage } from "../../core/nav/use-nav-page.js";
import { navStrings } from "../../core/nav/strings.js";
import { askStrings } from "../../core/chat/ask-strings.js";
import { strings } from "../../core/strings.js";
import { IconChevron } from "./side-icons.js";
import { SessionRowButton } from "./sidebar-session-row.js";

export function PastLessons(props: {
  rows: FolderRow[];
  subjectName: string;
  filtering?: boolean | undefined;
  onPage(page: NavPage): void;
  onPickSession(file: string): void;
}): ReactElement | null {
  const { rows, subjectName, onPage, onPickSession } = props;
  const [open, setOpen] = useState(props.filtering === true || rows.some((row) => row.current));
  const [showAll, setShowAll] = useState(false);
  if (rows.length === 0) return null;
  const shown = showAll ? rows : rows.slice(0, 3);
  const waiting = rows.some((row) => row.waiting === true);
  const busy = rows.some((row) => row.busy);
  const titleOf = (row: FolderRow): string | undefined =>
    row.title === strings.actions.open || row.title === strings.actions.resume ? subjectName : undefined;
  return (
    <>
      <button
        type="button"
        className="bear-side-item bear-side-sub bear-side-past-head"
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
        <span className="bear-side-past-label">{navStrings.pastLessons(rows.length)}</span>
        {!open && waiting && (
          <span className="bear-side-ask" aria-label={askStrings.waitingDot}>
            {askStrings.waitingTag}
          </span>
        )}
        {!open && busy && <span className="bear-side-pulse" aria-label={navStrings.busy} />}
      </button>
      {open && (
        <div className="bear-side-past-kids">
          {shown.map((row) => (
            <SessionRowButton
              key={row.file}
              row={row}
              onPage={onPage}
              onPickSession={onPickSession}
              showDate
              fallbackTitle={titleOf(row)}
            />
          ))}
          {rows.length > 3 && (
            <button
              type="button"
              className="bear-link bear-link--soft bear-side-more"
              onClick={() => setShowAll((value) => !value)}
            >
              {showAll ? navStrings.less : navStrings.older(rows.length - 3)}
            </button>
          )}
        </div>
      )}
    </>
  );
}
