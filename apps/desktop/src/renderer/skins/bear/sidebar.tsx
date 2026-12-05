import type { ReactElement } from "react";
import type { ToolId } from "../contract.js";
import type { SidebarView } from "../../core/nav/sidebar-view.js";
import type { PanelTile } from "../../core/board/panel.js";
import { strings } from "../../core/strings.js";
import type { NavPage } from "../../core/nav/use-nav-page.js";
import { navStrings } from "../../core/nav/strings.js";
import logo from "./assets/xuegen-head.png";

function Item(props: {
  label: string;
  glyph: string;
  active?: boolean;
  disabled?: boolean;
  collapsed: boolean;
  badge?: { text: string; warn: boolean } | undefined;
  onClick?: (() => void) | undefined;
}): ReactElement {
  const { label, glyph, active = false, disabled = false, collapsed, badge, onClick } = props;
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
        {glyph}
      </span>
      {!collapsed && <span className="bear-side-text">{label}</span>}
      {!collapsed && badge !== undefined && (
        <span className="bear-side-badge" data-warn={badge.warn ? "true" : undefined}>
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
}): ReactElement {
  const { view, page, onPage, collapsed, onToggle, onOpenTool, tiles } = props;
  const tile = (key: PanelTile["key"]): PanelTile | undefined => tiles.find((item) => item.key === key);
  const badge = (key: PanelTile["key"], prefix = ""): { text: string; warn: boolean } | undefined => {
    const found = tile(key);
    if (found === undefined) return undefined;
    return { text: `${prefix}${found.value}${strings.panel.tileSuffix[key]}`, warn: found.warn };
  };
  const cycle = tile("cycle");
  return (
    <nav className="bear-side" data-collapsed={collapsed ? "true" : undefined} aria-label={navStrings.label}>
      <div className="bear-side-brand">
        <img className="bear-side-logo" src={logo} alt="" />
        {!collapsed && <b className="bear-side-name">{navStrings.brand}</b>}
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
      <div className="bear-side-main">
        <Item
          label={navStrings.today}
          glyph="◉"
          active={page === "session" && view.todayActive}
          collapsed={collapsed}
          badge={badge("today")}
          disabled={view.onToday === null}
          onClick={() => {
            onPage("session");
            view.onToday?.();
          }}
        />
        <Item label={navStrings.planbook} glyph="▦" active={page === "planbook"} collapsed={collapsed} badge={badge("week", "本周 ")} onClick={() => onPage("planbook")} />
        <Item label={navStrings.shelf} glyph="❒" active={page === "shelf"} collapsed={collapsed} badge={badge("shelf")} onClick={() => onPage("shelf")} />
        <Item label={navStrings.domain} glyph="◇" active={page === "domain"} collapsed={collapsed} onClick={() => onPage("domain")} />
        <Item label={navStrings.cards} glyph="▤" active={page === "cards"} collapsed={collapsed} badge={badge("anki", "Anki ")} onClick={() => onPage("cards")} />
        {view.courses.length > 0 && !collapsed && <div className="bear-side-group">{navStrings.courses}</div>}
        {!collapsed &&
          view.courses.map((course) => (
            <button
              key={course.key}
              type="button"
              className={`bear-side-item bear-side-course${page === "session" && course.active ? " is-on" : ""}`}
              aria-current={page === "session" && course.active ? "page" : undefined}
              onClick={() => {
                onPage("session");
                course.open();
              }}
              title={course.label}
            >
              <span className="bear-side-glyph" aria-hidden="true">
                ·
              </span>
              <span className="bear-side-text">{course.label}</span>
              {course.busy && <span className="bear-side-busy">{navStrings.busy}</span>}
            </button>
          ))}
      </div>
      {!collapsed && cycle !== undefined && (
        <div className="bear-side-cycle">
          <b>{cycle.value}</b> {cycle.sub}
        </div>
      )}
      <div className="bear-side-foot">
        <Item label={navStrings.skills} glyph="⚙" collapsed={collapsed} onClick={() => onOpenTool("skills")} />
      </div>
    </nav>
  );
}
