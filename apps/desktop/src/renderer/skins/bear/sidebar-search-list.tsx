import { useMemo, useRef, useState, type ReactElement } from "react";
import type { SidebarLayout } from "@shared/sidebar-layout.js";
import type { Folder, FolderRow } from "../../core/nav/folders.js";
import type { SidebarEntry } from "../../core/nav/canvas-list.js";
import type { NavPage } from "../../core/nav/use-nav-page.js";
import { canvasStrings } from "../../core/canvas/strings.js";
import { ChatLine, chatTitleOf } from "./sidebar-list-menu.js";
import { SidebarListRow, type EntryActions } from "./sidebar-list-row.js";
import { areaOfKey } from "./sidebar-areas-dnd.js";
import { useMinuteNow } from "./use-minute-now.js";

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
  const [renamingKey, setRenamingKey] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const doneRef = useRef(false);
  const startRename = (entry: SidebarEntry): void => {
    doneRef.current = false;
    setDraft(entry.name);
    setRenamingKey(entry.key);
  };
  const commitRename = (entry: SidebarEntry): void => {
    if (doneRef.current) return;
    doneRef.current = true;
    setRenamingKey(null);
    if (entry.canvasId !== null) actions.onRename(entry.canvasId, draft.trim());
  };
  const cancelRename = (): void => {
    doneRef.current = true;
    setRenamingKey(null);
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
            renaming={renamingKey === entry.key}
            draft={draft}
            onDraftChange={setDraft}
            onCommitRename={() => commitRename(entry)}
            onCancelRename={cancelRename}
            onStartRename={() => startRename(entry)}
            actions={actions}
            areaLabel={areaLabelOf(entry)}
            pinned={layout?.pins.includes(entry.key) === true}
            areaId={areaOfKey(layout, entry.key)}
            areas={layout?.areas ?? []}
          />
          {chats.length > 0 && (
            <div className="bear-side-search-chats">
              {chats.map((chat) => (
                <button
                  key={chat.file}
                  type="button"
                  className={"bear-side-search-chat" + (chat.current ? " is-on" : "")}
                  aria-current={chat.current ? "page" : undefined}
                  title={chatTitleOf(chat, entry.name)}
                  onClick={() => actions.onOpenChat(chat.file)}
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


