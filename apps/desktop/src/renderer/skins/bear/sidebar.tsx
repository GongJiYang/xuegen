import { useState, type ReactElement } from "react";
import type { ToolId } from "../contract.js";
import type { SidebarView } from "../../core/nav/sidebar-view.js";
import { filterFolders, type Folder } from "../../core/nav/folders.js";
import { useSidebarSearch } from "../../core/nav/use-sidebar-search.js";
import { FolderView } from "./sidebar-folders.js";
import type { CustomFoldersApi } from "../../core/nav/use-custom-folders.js";
import type { CreateSubjectApi } from "../../core/nav/use-create-subject.js";
import { SidebarSubjectInput } from "./sidebar-subject-input.js";
import type { PanelTile } from "../../core/board/panel.js";
import type { CanvasListItem } from "@shared/canvas-doc.js";
import type { CanvasType } from "@shared/canvas-types.js";
import type { NavPage } from "../../core/nav/use-nav-page.js";
import { navStrings } from "../../core/nav/strings.js";
import { strings } from "../../core/strings.js";
import { filterCanvases, SidebarCanvases } from "./sidebar-canvases.js";
import { SidebarSearch } from "./sidebar-search.js";
import { trashStrings } from "../../core/nav/trash-strings.js";
import { useSidebarMore } from "./sidebar-more.js";
import { SidebarRail } from "./sidebar-rail.js";
import { IconPlus } from "./side-icons.js";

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
  subjectId?: string | null;
  trashCount?: number;
  canvases?: readonly CanvasListItem[];
  canvasId?: string | null;
  onOpenCanvas?: (id: string) => void;
  onCreateCanvas?: () => void;
  onRenameCanvas?: (id: string, title: string) => void;
  onTrashCanvas?: (id: string) => void;
  onChangeCanvasType?: (id: string, type: CanvasType) => void;
}): ReactElement {
  const { view, page, onPage, collapsed, onToggle, onOpenTool, tiles, folders, customApi, onPickSession, trashCount = 0 } = props;
  const canvases = props.canvases ?? [];
  const [creating, setCreating] = useState(false);
  const { createSubject } = props;
  const search = useSidebarSearch(collapsed, onToggle);
  const filtering = search.query.trim() !== "";
  const shown = filtering ? filterFolders(folders, search.query) : folders;
  const canvasList = filtering ? filterCanvases(canvases, search.query) : canvases;
  const minor = shown.filter((folder) => folder.key === "past-control" || folder.key === "other");
  const primary = shown.filter((folder) => folder.key !== "past-control" && folder.key !== "other");
  const subjectTiles = shown.filter(
    (folder) => folder.key.startsWith("subject:") || folder.key.startsWith("course:"),
  );
  const { mainRef, more } = useSidebarMore(collapsed, search.query, folders);
  const cycle = tiles.find((item) => item.key === "cycle");
  const renderFolder = (folder: Folder): ReactElement => (
    <FolderView
      key={filtering ? `${folder.key}:search` : folder.key}
      folder={folder}
      defaultOpen={filtering || folder.today !== null || folder.rows.some((row) => row.current)}
      onPage={onPage}
      onPickSession={onPickSession}
      customApi={customApi}
      onOpenSubject={props.onOpenSubject}
      subjectId={props.subjectId ?? null}
      filtering={filtering}
    />
  );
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
        subjectTiles={subjectTiles}
        subjectId={props.subjectId ?? null}
        onOpenSubject={props.onOpenSubject}
        search={search}
      />
      {!collapsed && (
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
            <SidebarCanvases
              canvases={canvasList}
              canvasId={props.canvasId ?? null}
              active={page === "canvas"}
              onOpen={(id) => props.onOpenCanvas?.(id)}
              onCreate={() => props.onCreateCanvas?.()}
              onRename={(id, title) => props.onRenameCanvas?.(id, title)}
              onTrash={(id) => props.onTrashCanvas?.(id)}
              onChangeType={(id, type) => props.onChangeCanvasType?.(id, type)}
            />
            <div className="bear-side-group">
              <span className="bear-side-group-label">{navStrings.subjects}</span>
              <button
                type="button"
                className="bear-side-newfolder"
                aria-label={navStrings.newFolderLabel}
                title={navStrings.newFolderLabel}
                onClick={() => {
                  createSubject?.clearError();
                  setCreating(true);
                }}
              >
                <IconPlus size={14} />
              </button>
            </div>
            {filtering && shown.length === 0 && canvasList.length === 0 && (
              <p className="bear-side-empty">{navStrings.noMatch}</p>
            )}
            {creating && (
              <SidebarSubjectInput createSubject={createSubject} onDone={() => setCreating(false)} />
            )}
            {primary.map(renderFolder)}
            <div className="bear-side-minor">
              {minor.map(renderFolder)}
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
