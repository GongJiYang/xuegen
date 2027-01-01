import { useMemo, type KeyboardEvent, type ReactElement } from "react";
import type { SidebarLayout } from "@shared/sidebar-layout.js";
import type { Folder, FolderRow } from "../../core/nav/folders.js";
import type { SidebarEntry } from "../../core/nav/canvas-list.js";
import type { NavPage } from "../../core/nav/use-nav-page.js";
import { canvasStrings } from "../../core/canvas/strings.js";
import { ChatLine, chatTitleOf } from "./sidebar-list-menu.js";
import { SidebarListRow, type EntryActions } from "./sidebar-list-row.js";
import { areaOfKey } from "./sidebar-areas-dnd.js";
import { useMinuteNow } from "./use-minute-now.js";
import { canRenameEntry, useSidebarEntryRename } from "./use-sidebar-entry-rename.js";
import { moveSidebarFocus } from "./use-sidebar-area-keys.js";

export interface EntryOpenHandlers {
  onPage(page: NavPage): void;
  onPickSession(file: string): void;
  onOpenCanvas(id: string): void;
  onOpenSubject(id: string): void;
}

export function openSidebarEntry(
  entry: SidebarEntry,
  folder: Folder | undefined,
  handlers: EntryOpenHandlers,
): void {
  switch (entry.open) {
    case "canvas":
      if (entry.canvasId !== null) handlers.onOpenCanvas(entry.canvasId);
      return;
    case "subject":
      if (entry.subjectId !== null) handlers.onOpenSubject(entry.subjectId);
      return;
    case "lesson": {
      const today = folder?.todayRows?.[0] ?? folder?.today ?? null;
      if (today === null) return;
      if (today.when !== "learning") handlers.onPage("session");
      today.open();
      return;
    }
    case "chat": {
      const latest = entry.chats[0];
      if (latest === undefined) return;
      handlers.onPage("session");
      handlers.onPickSession(latest.file);
      return;
    }
    case "none":
      return;
  }
}

export function SidebarList({
  entries,
  folders,
  selectedKey,
  actions,
  layout,
  areaLabelOf,
}: {
  entries: readonly { entry: SidebarEntry; chats: FolderRow[] }[];
  folders: readonly Folder[];
  selectedKey: string | null;
  actions: EntryActions;
  layout: SidebarLayout | null;
  areaLabelOf(entry: SidebarEntry): string;
}): ReactElement {
  const folderByKey = useMemo(() => new Map(folders.map((folder) => [folder.key, folder])), [folders]);
  const now = useMinuteNow();
  const rename = useSidebarEntryRename(actions);
  const rowKeyDown = (event: KeyboardEvent<HTMLDivElement>, entry: SidebarEntry): void => {
    const control = event.target instanceof HTMLElement ? event.target.closest("button") : null;
    if (control !== null && control.dataset.sidebarNav !== "true") return;
    if (event.key === "ArrowUp" || event.key === "ArrowDown") {
      event.preventDefault();
      moveSidebarFocus(event, event.key === "ArrowDown" ? 1 : -1);
      return;
    }
    if (event.key === "F2") {
      if (!canRenameEntry(entry)) return;
      event.preventDefault();
      rename.startRename(entry);
      return;
    }
    if (event.key === "Enter" && event.target === event.currentTarget) {
      event.preventDefault();
      event.currentTarget.querySelector<HTMLButtonElement>(".bear-side-row-main")?.click();
    }
  };
  const chatKeyDown = (event: KeyboardEvent<HTMLButtonElement>): void => {
    if (event.key !== "ArrowUp" && event.key !== "ArrowDown") return;
    event.preventDefault();
    moveSidebarFocus(event, event.key === "ArrowDown" ? 1 : -1);
  };
  return (
    <div className="bear-side-list" role="list" aria-label={canvasStrings.groupTitle}>
      {entries.map(({ entry, chats }) => (
        <div className="bear-side-list-item" key={entry.key} role="listitem">
          <SidebarListRow
            entry={entry}
            folder={folderByKey.get(entry.key)}
            selected={selectedKey === entry.key}
            now={now}
            renaming={rename.renamingKey === entry.key}
            draft={rename.draft}
            onDraftChange={rename.setDraft}
            onCommitRename={() => rename.commitRename(entry)}
            onCancelRename={rename.cancelRename}
            onStartRename={() => rename.startRename(entry)}
            actions={actions}
            areaLabel={areaLabelOf(entry)}
            pinned={layout?.pins.includes(entry.key) === true}
            areaId={areaOfKey(layout, entry.key)}
            areas={layout?.areas ?? []}
            onKeyDown={(event) => rowKeyDown(event, entry)}
          />
          {chats.length > 0 && (
            <div className="bear-side-search-chats">
              {chats.map((chat) => (
                <button
                  key={chat.file}
                  type="button"
                  className={"bear-side-search-chat" + (chat.current ? " is-on" : "")}
                  data-sidebar-nav="true"
                  aria-current={chat.current ? "page" : undefined}
                  title={chatTitleOf(chat, entry.name)}
                  onClick={() => actions.onOpenChat(chat.file)}
                  onKeyDown={chatKeyDown}
                >
                  <ChatLine row={chat} subjectName={entry.name} />
                </button>
              ))}
            </div>
          )}
        </div>
      ))}
    </div>
  );
}


