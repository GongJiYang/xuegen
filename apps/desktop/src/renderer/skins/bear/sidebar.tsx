import { useState, type ReactElement } from "react";
import type { ToolId } from "../contract.js";
import type { SidebarView } from "../../core/nav/sidebar-view.js";
import { filterFolders, type Folder } from "../../core/nav/folders.js";
import { useSidebarSearch } from "../../core/nav/use-sidebar-search.js";
import { FolderView } from "./sidebar-folders.js";
import { Item } from "./sidebar-item.js";
import { SubjectTiles } from "./sidebar-tiles.js";
import type { CustomFoldersApi } from "../../core/nav/use-custom-folders.js";
import type { PanelTile } from "../../core/board/panel.js";
import type { CanvasListItem } from "@shared/canvas-doc.js";
import type { NavPage } from "../../core/nav/use-nav-page.js";
import { navStrings } from "../../core/nav/strings.js";
import { canvasStrings } from "../../core/canvas/strings.js";
import { filterCanvases, SidebarCanvases } from "./sidebar-canvases.js";
import { SidebarSearch } from "./sidebar-search.js";
import { trashStrings } from "../../core/nav/trash-strings.js";
import { sidebarBadge } from "./sidebar-badge.js";
import { useSidebarMore } from "./sidebar-more.js";
import logo from "./assets/xuegen-head.png";
import { IconBook, IconCalendar, IconCanvas, IconGear, IconHome, IconMap, IconPlus, IconRoutine } from "./side-icons.js";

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
}): ReactElement {
  const { view, page, onPage, collapsed, onToggle, onOpenTool, tiles, folders, customApi, onPickSession, trashCount = 0 } = props;
  const canvases = props.canvases ?? [];
  const [creating, setCreating] = useState(false);
  const [draft, setDraft] = useState("");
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
  const create = (): void => {
    customApi.create(draft);
    setDraft("");
    setCreating(false);
  };
  return (
    <nav className="bear-side" data-collapsed={collapsed ? "true" : undefined} aria-label={navStrings.label}>
      <div className="bear-side-chrome">
        <button
          type="button"
          className="bear-side-toggle bear-btn bear-btn-icon"
          aria-label={collapsed ? navStrings.expand : navStrings.collapse}
          title="⌘B"
          onClick={onToggle}
        >
          ◧
        </button>
      </div>
      <div className="bear-side-brand">
        <img className="bear-side-logo" src={logo} alt="" />
        {!collapsed && <b className="bear-side-name">{navStrings.brand}</b>}
      </div>
      <SidebarSearch collapsed={collapsed} search={search} />
      <div className="bear-side-main" ref={mainRef} data-more={more ? "true" : undefined}>
        <Item
          label={navStrings.today}
          icon={<IconHome />}
          active={page === "session" && view.todayActive}
          collapsed={collapsed}
          badge={sidebarBadge(tiles, "today")}
          asking={view.controlWaiting}
          disabled={view.onToday === null}
          onClick={() => {
            onPage("session");
            view.onToday?.();
          }}
        />
        <Item
          label={navStrings.planbook}
          icon={<IconCalendar />}
          active={page === "planbook"}
          collapsed={collapsed}
          badge={sidebarBadge(tiles, "week", "本周 ")}
          onClick={() => onPage("planbook")}
        />
        <Item
          label={navStrings.map}
          icon={<IconMap />}
          active={page === "map"}
          collapsed={collapsed}
          onClick={() => onPage("map")}
        />
        <Item
          label={navStrings.shelf}
          icon={<IconBook />}
          active={page === "shelf"}
          collapsed={collapsed}
          badge={sidebarBadge(tiles, "shelf")}
          onClick={() => onPage("shelf")}
        />
        <Item
          label={navStrings.routine}
          icon={<IconRoutine />}
          active={page === "routine"}
          collapsed={collapsed}
          badge={sidebarBadge(tiles, "routine")}
          onClick={() => onPage("routine")}
        />
        {!collapsed && (
          <SidebarCanvases
            canvases={canvasList}
            canvasId={props.canvasId ?? null}
            active={page === "canvas"}
            onOpen={(id) => props.onOpenCanvas?.(id)}
            onCreate={() => props.onCreateCanvas?.()}
            onRename={(id, title) => props.onRenameCanvas?.(id, title)}
            onTrash={(id) => props.onTrashCanvas?.(id)}
          />
        )}
        {collapsed && (
          <Item
            label={canvasStrings.groupTitle}
            icon={<IconCanvas />}
            collapsed={collapsed}
            onClick={onToggle}
          />
        )}
        {collapsed && subjectTiles.length > 0 && (
          <SubjectTiles folders={subjectTiles} subjectId={props.subjectId ?? null} onOpenSubject={props.onOpenSubject} onToggle={onToggle} />
        )}
        {!collapsed && (
          <div className="bear-side-group">
            <span className="bear-side-group-label">{navStrings.subjects}</span>
            <button
              type="button"
              className="bear-side-newfolder"
              aria-label={navStrings.newFolderLabel}
              title={navStrings.newFolderLabel}
              onClick={() => setCreating(true)}
            >
              <IconPlus size={14} />
            </button>
          </div>
        )}
        {!collapsed && filtering && shown.length === 0 && canvasList.length === 0 && (
          <p className="bear-side-empty">{navStrings.noMatch}</p>
        )}
        {!collapsed && creating && (
          <input
            className="bear-input bear-input--sm bear-side-folder-input"
            placeholder={navStrings.folderNamePlaceholder}
            value={draft}
            autoFocus
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter") create();
              if (event.key === "Escape") setCreating(false);
            }}
            onBlur={() => setCreating(false)}
          />
        )}
        {!collapsed &&
          primary.map((folder) => (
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
          ))}
        {!collapsed && (
          <div className="bear-side-minor">
            {minor.map((folder) => (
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
            ))}
            <button
              type="button"
              className={"bear-side-item bear-side-sub bear-side-trash" + (page === "trash" ? " is-on" : "")}
              title={trashStrings.title}
              onClick={() => onPage("trash")}
            >
              {trashStrings.nav(trashCount)}
            </button>
          </div>
        )}
      </div>
      {!collapsed && cycle !== undefined && (
        <div className="bear-side-cycle">
          <b>{cycle.value}</b> {cycle.sub}
        </div>
      )}
      <div className="bear-side-foot">
        <Item
          label={navStrings.skills}
          icon={<IconGear />}
          collapsed={collapsed}
          onClick={() => onOpenTool("skills")}
        />
      </div>
    </nav>
  );
}
