import { useEffect, useMemo, useRef, useState, type ReactElement, type RefObject } from "react";
import type { CanvasType } from "@shared/canvas-types.js";
import type { PanelTile } from "../../core/board/panel.js";
import type { CreateSubjectApi } from "../../core/nav/use-create-subject.js";
import type { CustomFoldersApi } from "../../core/nav/use-custom-folders.js";
import type { SidebarSearch as SidebarSearchState } from "../../core/nav/use-sidebar-search.js";
import type { Folder, FolderRow } from "../../core/nav/folders.js";
import type { SidebarEntry } from "../../core/nav/canvas-list.js";
import type { NavPage } from "../../core/nav/use-nav-page.js";
import { navStrings } from "../../core/nav/strings.js";
import { canvasStrings } from "../../core/canvas/strings.js";
import { strings } from "../../core/strings.js";
import { trashStrings } from "../../core/nav/trash-strings.js";
import { FolderView } from "./sidebar-folders.js";
import { SidebarSearch } from "./sidebar-search.js";
import { SidebarSubjectInput } from "./sidebar-subject-input.js";
import { SidebarNewMenu } from "./sidebar-new-menu.js";
import { ChatLine, chatTitleOf } from "./sidebar-list-menu.js";
import { SidebarListRow, type EntryActions } from "./sidebar-list-row.js";
import { SESSION_MIME } from "./sidebar-session-row.js";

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

export function useMinuteNow(): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(timer);
  }, []);
  return now;
}

export function SidebarList({
  entries,
  folders,
  selectedKey,
  onPage,
  onPickSession,
  onOpenCanvas,
  onOpenSubject,
  onOpenSubjectPage,
  onRenameCanvas,
  onTrashCanvas,
  onChangeCanvasType,
  onMoveSession,
}: {
  entries: readonly { entry: SidebarEntry; chats: FolderRow[] }[];
  folders: readonly Folder[];
  selectedKey: string | null;
  onPage(page: NavPage): void;
  onPickSession(file: string): void;
  onOpenCanvas(id: string): void;
  onOpenSubject(id: string): void;
  onOpenSubjectPage(id: string): void;
  onRenameCanvas(id: string, title: string): void;
  onTrashCanvas(id: string): void;
  onChangeCanvasType(id: string, type: CanvasType): void;
  onMoveSession?(file: string, id: string | null): void;
}): ReactElement {
  const now = useMinuteNow();
  const folderByKey = useMemo(() => new Map(folders.map((folder) => [folder.key, folder])), [folders]);
  const [renamingKey, setRenamingKey] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const doneRef = useRef(false);

  const actions: EntryActions = {
    onOpen: (entry) => openSidebarEntry(entry, folderByKey.get(entry.key), { onPage, onPickSession, onOpenCanvas, onOpenSubject }),
    onOpenWaiting: (file) => { onPage("session"); onPickSession(file); },
    onOpenChat: (file) => { onPage("session"); onPickSession(file); },
    onOpenSubjectPage,
    onRename: onRenameCanvas,
    onTrash: onTrashCanvas,
    onChangeType: onChangeCanvasType,
  };

  const startRename = (entry: SidebarEntry): void => {
    doneRef.current = false; setDraft(entry.name); setRenamingKey(entry.key);
  };

  const commitRename = (entry: SidebarEntry): void => {
    if (doneRef.current) return;
    doneRef.current = true; setRenamingKey(null);
    if (entry.canvasId !== null) onRenameCanvas(entry.canvasId, draft.trim());
  };

  const cancelRename = (): void => { doneRef.current = true; setRenamingKey(null); };

  return (
    <div
      className="bear-side-list"
      role="list"
      aria-label="画布"
      onDragOver={(event) => event.preventDefault()}
      onDrop={(event) => {
        event.preventDefault();
        const file = event.dataTransfer.getData(SESSION_MIME);
        if (file !== "") onMoveSession?.(file, null);
      }}
    >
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
          />
          {chats.length > 0 && (
            <div className="bear-side-search-chats">
              {chats.map((chat) => (
                <button
                  key={chat.file}
                  type="button"
                  className={"bear-side-search-chat" + (chat.current ? " is-on" : "")}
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

export function SidebarPanel({
  search,
  onToggle,
  mainRef,
  more,
  filtering,
  entries,
  folders,
  customFolders,
  minorFolders,
  selectedKey,
  page,
  trashCount,
  cycle,
  createSubject,
  customApi,
  creating,
  onCreating,
  onCreateCanvas,
  onPage,
  onPickSession,
  onOpenCanvas,
  onOpenSubject,
  onOpenSubjectPage,
  onRenameCanvas,
  onTrashCanvas,
  onChangeCanvasType,
}: {
  search: SidebarSearchState;
  onToggle(): void;
  mainRef: RefObject<HTMLDivElement | null>;
  more: boolean;
  filtering: boolean;
  entries: readonly { entry: SidebarEntry; chats: FolderRow[] }[];
  folders: readonly Folder[];
  customFolders: readonly Folder[];
  minorFolders: readonly Folder[];
  selectedKey: string | null;
  page: NavPage;
  trashCount: number;
  cycle: PanelTile | undefined;
  createSubject: CreateSubjectApi;
  customApi: CustomFoldersApi;
  creating: boolean;
  onCreating(value: boolean): void;
  onCreateCanvas(type: CanvasType): void;
  onPage(page: NavPage): void;
  onPickSession(file: string): void;
  onOpenCanvas(id: string): void;
  onOpenSubject(id: string): void;
  onOpenSubjectPage(id: string): void;
  onRenameCanvas(id: string, title: string): void;
  onTrashCanvas(id: string): void;
  onChangeCanvasType(id: string, type: CanvasType): void;
}): ReactElement {
  const renderFolder = (folder: Folder): ReactElement => (
    <FolderView key={filtering ? `${folder.key}:search` : folder.key} folder={folder} defaultOpen={filtering || folder.today !== null || folder.rows.some((row) => row.current)} onPage={onPage} onPickSession={onPickSession} customApi={customApi} />
  );
  return (
    <div className="bear-side-panel">
      <div className="bear-side-chrome">
        <button
          type="button"
          className="bear-side-toggle bear-btn bear-btn-icon"
          aria-label={navStrings.collapse}
          title="⌘B"
          onClick={onToggle}
        >
          ◧
        </button>
      </div>
      <SidebarSearch collapsed={false} search={search} />
      <div className="bear-side-main" ref={mainRef} data-more={more ? "true" : undefined}>
        <div className="bear-side-head">
          <span className="bear-side-head-title">{canvasStrings.groupTitle}</span>
          <SidebarNewMenu
            onPick={(type) => {
              if (type === "book") {
                createSubject.clearError();
                onCreating(true);
                return;
              }
              onCreateCanvas("note");
            }}
          />
        </div>
        {creating && (
          <SidebarSubjectInput createSubject={createSubject} onDone={() => onCreating(false)} />
        )}
        {customFolders.map(renderFolder)}
        <SidebarList
          entries={entries}
          folders={folders}
          selectedKey={selectedKey}
          onPage={onPage}
          onPickSession={onPickSession}
          onOpenCanvas={onOpenCanvas}
          onOpenSubject={onOpenSubject}
          onOpenSubjectPage={onOpenSubjectPage}
          onRenameCanvas={onRenameCanvas}
          onTrashCanvas={onTrashCanvas}
          onChangeCanvasType={onChangeCanvasType}
          onMoveSession={customApi.move}
        />
        {filtering && entries.length === 0 && customFolders.length === 0 && minorFolders.length === 0 && (
          <p className="bear-side-empty">{navStrings.noMatch}</p>
        )}
        <div className="bear-side-minor">
          {minorFolders.map(renderFolder)}
          <button
            type="button"
            className={"bear-side-item bear-side-sub bear-side-trash" + (page === "trash" ? " is-on" : "")}
            title={trashStrings.title}
            onClick={() => onPage("trash")}
          >
            {trashStrings.nav(trashCount)}
          </button>
        </div>
      </div>
      {cycle !== undefined &&
        cycle.value !== "" &&
        cycle.value !== strings.panel.tileNoCycle && (
          <div className="bear-side-cycle">
            <b>{cycle.value}</b> {cycle.sub}
          </div>
        )}
    </div>
  );
}
