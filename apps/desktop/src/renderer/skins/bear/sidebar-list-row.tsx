import { useState, type ReactElement } from "react";
import type { CanvasType } from "@shared/canvas-types.js";
import type { Folder } from "../../core/nav/folders.js";
import type { SidebarEntry } from "../../core/nav/canvas-list.js";
import { agoLabel } from "../../core/nav/canvas-list.js";
import { navStrings } from "../../core/nav/strings.js";
import { canvasStrings, canvasTypeName } from "../../core/canvas/strings.js";
import { askStrings } from "../../core/chat/ask-strings.js";
import { IconBookOpen, IconCanvas } from "./side-icons.js";
import { SidebarListMenu } from "./sidebar-list-menu.js";

export interface EntryActions {
  onOpen(entry: SidebarEntry): void;
  onOpenWaiting(file: string): void;
  onOpenChat(file: string): void;
  onOpenSubjectPage(id: string): void;
  onRename(id: string, title: string): void;
  onTrash(id: string): void;
  onChangeType(id: string, type: CanvasType): void;
}

export function entryDisplayName(entry: SidebarEntry): string {
  return entry.name === "" ? canvasStrings.untitled : entry.name;
}

export function entryLessonLabel(folder: Folder | undefined): string {
  const today = folder?.todayRows?.[0] ?? folder?.today ?? null;
  return today === null ? "" : today.label;
}

export function entryTitle(entry: SidebarEntry, folder: Folder | undefined): string {
  const parts = [entryDisplayName(entry), canvasTypeName(entry.type)];
  const lesson = entryLessonLabel(folder);
  if (lesson !== "") parts.push(lesson);
  return parts.join(" · ");
}

export function SidebarListRow({
  entry,
  folder,
  selected,
  now,
  renaming,
  draft,
  onDraftChange,
  onCommitRename,
  onCancelRename,
  onStartRename,
  actions,
}: {
  entry: SidebarEntry;
  folder: Folder | undefined;
  selected: boolean;
  now: number;
  renaming: boolean;
  draft: string;
  onDraftChange(value: string): void;
  onCommitRename(): void;
  onCancelRename(): void;
  onStartRename(): void;
  actions: EntryActions;
}): ReactElement {
  const [menuOpen, setMenuOpen] = useState(false);
  const displayName = entryDisplayName(entry);
  if (renaming) {
    return (
      <div
        className={"bear-side-row is-renaming" + (selected ? " is-on" : "")}
        data-key={entry.key}
        data-type={entry.type}
      >
        <input
          className="bear-input bear-input--sm bear-side-row-input"
          value={draft}
          autoFocus
          onChange={(event) => onDraftChange(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              event.preventDefault();
              onCommitRename();
              return;
            }
            if (event.key === "Escape") {
              event.preventDefault();
              onCancelRename();
            }
          }}
          onBlur={onCommitRename}
        />
      </div>
    );
  }
  return (
    <div
      className={"bear-side-row" + (selected ? " is-on" : "")}
      data-key={entry.key}
      data-type={entry.type}
      data-menu-open={menuOpen ? "true" : undefined}
    >
      <button
        type="button"
        className="bear-side-row-main"
        title={entryTitle(entry, folder)}
        aria-current={selected ? "page" : undefined}
        onClick={() => actions.onOpen(entry)}
      >
        <span className="bear-side-row-icon" aria-hidden="true">
          {entry.type === "book" ? <IconBookOpen size={16} /> : <IconCanvas size={16} />}
        </span>
        <span className="bear-side-row-name">{displayName}</span>
      </button>
      <span className="bear-side-row-tail">
        {entry.waiting !== null && (
          <button
            type="button"
            className="bear-side-ask"
            aria-label={askStrings.waitingDot}
            onClick={() => actions.onOpenWaiting(entry.waiting as string)}
          >
            {askStrings.waitingTag}
          </button>
        )}
        {entry.busy && <span className="bear-side-pulse" aria-label={navStrings.busy} />}
        {entry.today && <span className="bear-side-dot" aria-label="今天有课" />}
        <span className="bear-side-row-swap">
          {entry.broken ? (
            <span className="bear-side-row-broken">{canvasStrings.broken}</span>
          ) : (
            <span className="bear-side-row-ago">{agoLabel(entry.usedAt, now)}</span>
          )}
          <SidebarListMenu
            entry={entry}
            onOpenChange={setMenuOpen}
            onOpenChat={actions.onOpenChat}
            onOpenSubjectPage={actions.onOpenSubjectPage}
            onRename={onStartRename}
            onSwitchType={(type) => {
              if (entry.canvasId !== null) actions.onChangeType(entry.canvasId, type);
            }}
            onTrash={() => {
              if (entry.canvasId !== null) actions.onTrash(entry.canvasId);
            }}
          />
        </span>
      </span>
    </div>
  );
}
