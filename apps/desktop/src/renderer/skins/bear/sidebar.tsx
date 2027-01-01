import type { ReactElement } from "react";
import type { ToolId } from "../contract.js";
import type { SidebarView } from "../../core/nav/sidebar-view.js";
import { filterFolders, type Folder } from "../../core/nav/folders.js";
import { buildCanvasList, filterCanvasList, selectedEntryKey } from "../../core/nav/canvas-list.js";
import { useSidebarSearch } from "../../core/nav/use-sidebar-search.js";
import type { CreateSubjectApi } from "../../core/nav/use-create-subject.js";
import type { SidebarUpdateOutcome } from "../../core/nav/use-sidebar-layout.js";
import type { PanelTile } from "../../core/board/panel.js";
import type { CanvasListItem } from "@shared/canvas-doc.js";
import type { CanvasType } from "@shared/canvas-types.js";
import type { SidebarLayout, SidebarLayoutOp } from "@shared/sidebar-layout.js";
import type { NavPage } from "../../core/nav/use-nav-page.js";
import { navStrings } from "../../core/nav/strings.js";
import { canvasStrings } from "../../core/canvas/strings.js";
import { useSidebarMore } from "./sidebar-more.js";
import { SidebarRail } from "./sidebar-rail.js";
import { SidebarPanel } from "./sidebar-list.js";
import { useSidebarEntryActions } from "./use-sidebar-entry-actions.js";
import { SidebarMenuScope } from "./sidebar-menu-scope.js";

export function BearSidebar(props: {
  view: SidebarView;
  page: NavPage;
  onPage(page: NavPage): void;
  collapsed: boolean;
  onToggle(): void;
  onOpenTool(tool: ToolId): void;
  tiles: PanelTile[];
  folders: Folder[];
  createSubject: CreateSubjectApi;
  onPickSession(file: string): void;
  onOpenSubject?: (id: string) => void;
  onOpenSubjectPage?: (id: string) => void;
  subjectId?: string | null;
  subjectLayers?: Readonly<Record<string, string>> | null | undefined;
  trashCount?: number;
  canvases?: readonly CanvasListItem[];
  subjectsReady?: boolean;
  layout?: SidebarLayout | null;
  onLayoutOp?: ((op: SidebarLayoutOp) => Promise<SidebarUpdateOutcome>) | undefined;
  onToast?: ((message: string, undo?: () => void) => void) | undefined;
  onClearToast?: (() => void) | undefined;
  canvasId?: string | null;
  onOpenCanvas?: (id: string) => void;
  onCreateCanvas?: ((type?: CanvasType) => Promise<string | null> | void) | undefined;
  onRenameCanvas?: (id: string, title: string) => void;
  onRenameSubject?: (id: string, title: string) => Promise<unknown> | void;
  onTrashCanvas?: (id: string) => void;
  onTrashSubject?: (id: string, name: string) => boolean | void;
  autoRenameKey?: string | null | undefined;
  onAutoRenameStarted?: (() => void) | undefined;
  onChangeCanvasType?: (id: string, type: CanvasType) => void;
}): ReactElement {
  const { view, page, onPage, collapsed, onToggle, onOpenTool, tiles, folders, createSubject, onPickSession, trashCount = 0 } = props;
  const canvases = props.canvases ?? [];
  const search = useSidebarSearch(collapsed, onToggle);
  const filtering = search.query.trim() !== "";
  const entries = buildCanvasList({ canvases, folders, subjectsReady: props.subjectsReady ?? true, layout: props.layout ?? null });
  const selectedKey = selectedEntryKey({ entries, page, canvasId: props.canvasId ?? null, subjectId: props.subjectId ?? null });
  const minorFolders = folders.filter((folder) => folder.key === "past-control" || folder.key === "other");
  const shownMinor = filtering ? filterFolders(minorFolders, search.query) : minorFolders;
  const filteredEntries = filtering
    ? filterCanvasList(entries, search.query, canvasStrings.untitled)
    : entries.map((entry) => ({ entry, chats: [] }));
  const { mainRef, more } = useSidebarMore(collapsed, search.query, entries, folders);
  const openCanvas = (id: string): void => props.onOpenCanvas?.(id);
  const openSubject = (id: string): void => props.onOpenSubject?.(id);
  const openSubjectPage = (id: string): void => props.onOpenSubjectPage?.(id);
  const { closed, perform, actions } = useSidebarEntryActions({
    folders,
    layout: props.layout ?? null,
    handlers: { onPage, onPickSession, onOpenCanvas: openCanvas, onOpenSubject: openSubject },
    onOpenSubjectPage: openSubjectPage,
    onRenameCanvas: (id, title) => props.onRenameCanvas?.(id, title),
    onTrashCanvas: (id) => props.onTrashCanvas?.(id),
    onRenameSubject: props.onRenameSubject,
    onTrashSubject: props.onTrashSubject,
    onChangeCanvasType: (id, type) => props.onChangeCanvasType?.(id, type),
    onLayoutOp: props.onLayoutOp,
    onToast: props.onToast,
    onClearToast: props.onClearToast,
  });
  return (
    <SidebarMenuScope>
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
        folders={folders}
        layout={props.layout ?? null}
        actions={actions}
        selectedKey={selectedKey}
        search={search}
      />
      {!collapsed && (
        <SidebarPanel
          search={search}
          onToggle={onToggle}
          mainRef={mainRef}
          more={more}
          filtering={filtering}
          allEntries={entries}
          entries={filteredEntries}
          folders={folders}
          minorFolders={shownMinor}
          selectedKey={selectedKey}
          page={page}
          trashCount={trashCount}
          cycle={tiles.find((item) => item.key === "cycle")}
          createSubject={createSubject}
          layout={props.layout ?? null}
          subjectLayers={props.subjectLayers ?? null}
          closed={closed}
          perform={perform}
          actions={actions}
          onCreateCanvas={props.onCreateCanvas}
          autoRenameKey={props.autoRenameKey}
          onAutoRenameStarted={props.onAutoRenameStarted}
          onPage={onPage}
          onPickSession={onPickSession}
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
    </SidebarMenuScope>
  );
}
