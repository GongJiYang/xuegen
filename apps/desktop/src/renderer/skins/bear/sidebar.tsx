import { useState, type ReactElement } from "react";
import type { ToolId } from "../contract.js";
import type { SidebarView } from "../../core/nav/sidebar-view.js";
import { filterFolders, type Folder } from "../../core/nav/folders.js";
import { buildCanvasList, filterCanvasList, selectedEntryKey, type SidebarEntry } from "../../core/nav/canvas-list.js";
import { useSidebarSearch } from "../../core/nav/use-sidebar-search.js";
import type { CustomFoldersApi } from "../../core/nav/use-custom-folders.js";
import type { CreateSubjectApi } from "../../core/nav/use-create-subject.js";
import type { PanelTile } from "../../core/board/panel.js";
import type { CanvasListItem } from "@shared/canvas-doc.js";
import type { CanvasType } from "@shared/canvas-types.js";
import type { SidebarLayout } from "@shared/sidebar-layout.js";
import type { NavPage } from "../../core/nav/use-nav-page.js";
import { navStrings } from "../../core/nav/strings.js";
import { canvasStrings } from "../../core/canvas/strings.js";
import { useSidebarMore } from "./sidebar-more.js";
import { SidebarRail } from "./sidebar-rail.js";
import { SidebarPanel, openSidebarEntry } from "./sidebar-list.js";

export function BearSidebar(props: {
  view: SidebarView;
  page: NavPage;
  onPage(page: NavPage): void;
  collapsed: boolean;
  onToggle(): void;
  onOpenTool(tool: ToolId): void;
  tiles: PanelTile[];
  folders: Folder[];
  customApi: CustomFoldersApi;
  createSubject: CreateSubjectApi;
  onPickSession(file: string): void;
  onOpenSubject?: (id: string) => void;
  onOpenSubjectPage?: (id: string) => void;
  subjectId?: string | null;
  trashCount?: number;
  canvases?: readonly CanvasListItem[];
  subjectsReady?: boolean;
  layout?: SidebarLayout | null;
  canvasId?: string | null;
  onOpenCanvas?: (id: string) => void;
  onCreateCanvas?: (type?: CanvasType) => void;
  onRenameCanvas?: (id: string, title: string) => void;
  onTrashCanvas?: (id: string) => void;
  onChangeCanvasType?: (id: string, type: CanvasType) => void;
}): ReactElement {
  const { view, page, onPage, collapsed, onToggle, onOpenTool, tiles, folders, customApi, createSubject, onPickSession, trashCount = 0 } = props;
  const canvases = props.canvases ?? [];
  const [creating, setCreating] = useState(false);
  const search = useSidebarSearch(collapsed, onToggle);
  const filtering = search.query.trim() !== "";
  const entries = buildCanvasList({ canvases, folders, subjectsReady: props.subjectsReady ?? true, layout: props.layout ?? null });
  const selectedKey = selectedEntryKey({ entries, page, canvasId: props.canvasId ?? null, subjectId: props.subjectId ?? null });
  const customFolders = folders.filter((folder) => folder.key.startsWith("custom:"));
  const minorFolders = folders.filter((folder) => folder.key === "past-control" || folder.key === "other");
  const shownCustom = filtering ? filterFolders(customFolders, search.query) : customFolders;
  const shownMinor = filtering ? filterFolders(minorFolders, search.query) : minorFolders;
  const filteredEntries = filtering
    ? filterCanvasList(entries, search.query, canvasStrings.untitled)
    : entries.map((entry) => ({ entry, chats: [] }));
  const { mainRef, more } = useSidebarMore(collapsed, search.query, entries, folders);
  const folderByKey = new Map(folders.map((folder) => [folder.key, folder]));
  const openCanvas = (id: string): void => props.onOpenCanvas?.(id);
  const openSubject = (id: string): void => props.onOpenSubject?.(id);
  const openSubjectPage = (id: string): void => props.onOpenSubjectPage?.(id);
  const openEntry = (entry: SidebarEntry): void =>
    openSidebarEntry(entry, folderByKey.get(entry.key), { onPage, onPickSession, onOpenCanvas: openCanvas, onOpenSubject: openSubject });
  return (
    <nav className="bear-side" data-collapsed={collapsed ? "true" : undefined} aria-label={navStrings.label}>
      <SidebarRail
        view={view}
        page={page}
        onPage={onPage}
        collapsed={collapsed}
        onToggle={onToggle}
        onOpenTool={onOpenTool}
        tiles={tiles}
        entries={entries}
        selectedKey={selectedKey}
        onOpenEntry={openEntry}
        search={search}
      />
      {!collapsed && (
        <SidebarPanel
          search={search}
          onToggle={onToggle}
          mainRef={mainRef}
          more={more}
          filtering={filtering}
          entries={filteredEntries}
          folders={folders}
          customFolders={shownCustom}
          minorFolders={shownMinor}
          selectedKey={selectedKey}
          page={page}
          trashCount={trashCount}
          cycle={tiles.find((item) => item.key === "cycle")}
          createSubject={createSubject}
          customApi={customApi}
          creating={creating}
          onCreating={setCreating}
          onCreateCanvas={(type) => props.onCreateCanvas?.(type)}
          onPage={onPage}
          onPickSession={onPickSession}
          onOpenCanvas={openCanvas}
          onOpenSubject={openSubject}
          onOpenSubjectPage={openSubjectPage}
          onRenameCanvas={(id, title) => props.onRenameCanvas?.(id, title)}
          onTrashCanvas={(id) => props.onTrashCanvas?.(id)}
          onChangeCanvasType={(id, type) => props.onChangeCanvasType?.(id, type)}
        />
      )}
      {collapsed && (
        <div className="bear-side-chrome">
          <button
            type="button"
            className="bear-side-toggle bear-btn bear-btn-icon"
            aria-label={navStrings.expand}
            title="⌘B"
            onClick={onToggle}
          >
            ◧
          </button>
        </div>
      )}
    </nav>
  );
}
