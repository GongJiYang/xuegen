import { useEffect, useRef, useState, type ReactElement, type ReactNode } from "react";
import type { ToolId } from "../contract.js";
import type { SidebarView } from "../../core/nav/sidebar-view.js";
import { filterFolders, type Folder } from "../../core/nav/folders.js";
import { useSidebarSearch } from "../../core/nav/use-sidebar-search.js";
import { FolderView } from "./sidebar-folders.js";
import { SubjectTiles } from "./sidebar-tiles.js";
import type { CustomFoldersApi } from "../../core/nav/use-custom-folders.js";
import type { PanelTile } from "../../core/board/panel.js";
import { strings } from "../../core/strings.js";
import type { NavPage } from "../../core/nav/use-nav-page.js";
import { navStrings } from "../../core/nav/strings.js";
import logo from "./assets/xuegen-head.png";
import { IconBook, IconCalendar, IconCards, IconGear, IconHome, IconPlus } from "./side-icons.js";

function Item(props: {
  label: string;
  icon: ReactNode;
  active?: boolean;
  disabled?: boolean;
  collapsed: boolean;
  badge?: { text: string; warn: boolean; due?: boolean } | undefined;
  onClick?: (() => void) | undefined;
}): ReactElement {
  const { label, icon, active = false, disabled = false, collapsed, badge, onClick } = props;
  return (
    <button
      type="button"
      className={"bear-side-item" + (active ? " is-on" : "")}
      aria-current={active ? "page" : undefined}
      disabled={disabled}
      title={label}
      onClick={onClick}
    >
      <span className="bear-side-glyph" aria-hidden="true">
        {icon}
      </span>
      {!collapsed && <span className="bear-side-text">{label}</span>}
      {!collapsed && badge !== undefined && (
        <span
          className="bear-side-badge"
          data-warn={badge.warn ? "true" : undefined}
          data-due={badge.due ? "true" : undefined}
        >
          {badge.text}
        </span>
      )}
    </button>
  );
}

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
}): ReactElement {
  const { view, page, onPage, collapsed, onToggle, onOpenTool, tiles, folders, customApi, onPickSession } =
    props;
  const [creating, setCreating] = useState(false);
  const [draft, setDraft] = useState("");
  const search = useSidebarSearch(collapsed, onToggle);
  const filtering = search.query.trim() !== "";
  const shown = filtering ? filterFolders(folders, search.query) : folders;
  const minor = shown.filter((folder) => folder.key === "past-control" || folder.key === "other");
  const primary = shown.filter((folder) => folder.key !== "past-control" && folder.key !== "other");
  const subjectTiles = shown.filter(
    (folder) => folder.key.startsWith("subject:") || folder.key.startsWith("course:"),
  );
  const mainRef = useRef<HTMLDivElement>(null);
  const [more, setMore] = useState(false);
  useEffect(() => {
    const main = mainRef.current;
    if (main === null) return;
    const update = (): void => {
      setMore(main.scrollHeight - main.scrollTop - main.clientHeight > 1);
    };
    update();
    main.addEventListener("scroll", update);
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(update);
    observer?.observe(main);
    return () => {
      main.removeEventListener("scroll", update);
      observer?.disconnect();
    };
  }, [collapsed, search.query, folders]);
  const tile = (key: string): PanelTile | undefined => tiles.find((item) => item.key === key);
  // The 卡片 badge still asks for the old Anki key until its own batch moves it;
  // no such tile exists now, so the badge simply stays hidden.
  const badge = (
    key: PanelTile["key"] | "anki",
    prefix = "",
  ): { text: string; warn: boolean; due?: boolean } | undefined => {
    const found = tile(key);
    if (found === undefined) return undefined;
    const suffix = key === "anki" ? "" : strings.panel.tileSuffix[key];
    const count = Number.parseInt(found.value, 10);
    const due = key === "anki" && !Number.isNaN(count) && count !== 0;
    return due
      ? { text: `${prefix}${found.value}${suffix}`, warn: found.warn, due: true }
      : { text: `${prefix}${found.value}${suffix}`, warn: found.warn };
  };
  const cycle = tile("cycle");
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
          className="bear-side-toggle"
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
      {!collapsed && !search.open && (
        <button type="button" className="bear-side-searchrow" aria-label={navStrings.search} onClick={search.toggle}>
          <svg
            width="14"
            height="14"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            aria-hidden="true"
          >
            <circle cx="11" cy="11" r="7" />
            <path d="M20 20l-4-4" />
          </svg>
          <span className="bear-side-searchrow-text">{navStrings.searchRow}</span>
          <kbd className="bear-side-searchrow-key">⌘K</kbd>
        </button>
      )}
      {!collapsed && search.open && (
        <input
          className="bear-side-search"
          placeholder={navStrings.searchPlaceholder}
          value={search.query}
          autoFocus
          onChange={(event) => search.setQuery(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Escape") search.close();
          }}
        />
      )}
      {collapsed && (
        <button
          type="button"
          className="bear-side-item bear-side-searchicon"
          title={navStrings.search}
          aria-label={navStrings.search}
          onClick={search.toggle}
        >
          <svg
            width="16"
            height="16"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            aria-hidden="true"
          >
            <circle cx="11" cy="11" r="7" />
            <path d="M20 20l-4-4" />
          </svg>
        </button>
      )}
      <div className="bear-side-main" ref={mainRef} data-more={more ? "true" : undefined}>
        <Item
          label={navStrings.today}
          icon={<IconHome />}
          active={page === "session" && view.todayActive}
          collapsed={collapsed}
          badge={badge("today")}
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
          badge={badge("week", "本周 ")}
          onClick={() => onPage("planbook")}
        />
        <Item
          label={navStrings.shelf}
          icon={<IconBook />}
          active={page === "shelf"}
          collapsed={collapsed}
          badge={badge("shelf")}
          onClick={() => onPage("shelf")}
        />
        <Item
          label={navStrings.cards}
          icon={<IconCards />}
          active={page === "cards"}
          collapsed={collapsed}
          badge={badge("anki", "Anki ")}
          onClick={() => onPage("cards")}
        />
        {collapsed && subjectTiles.length > 0 && (
          <SubjectTiles folders={subjectTiles} onOpenSubject={props.onOpenSubject} onToggle={onToggle} />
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
        {!collapsed && filtering && shown.length === 0 && (
          <p className="bear-side-empty">{navStrings.noMatch}</p>
        )}
        {!collapsed && creating && (
          <input
            className="bear-side-folder-input"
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
            />
          ))}
        {!collapsed && minor.length > 0 && (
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
              />
            ))}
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
