import type { ReactElement } from "react";
import type { ToolId } from "../contract.js";
import type { SidebarView } from "../../core/nav/sidebar-view.js";
import type { NavPage } from "../../core/nav/use-nav-page.js";
import { navStrings } from "../../core/nav/strings.js";
import logo from "./assets/xuegen-head.png";

function Item(props: {
  label: string;
  glyph: string;
  active?: boolean;
  disabled?: boolean;
  collapsed: boolean;
  onClick?: (() => void) | undefined;
}): ReactElement {
  const { label, glyph, active = false, disabled = false, collapsed, onClick } = props;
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
}): ReactElement {
  const { view, page, onPage, collapsed, onToggle, onOpenTool } = props;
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
          disabled={view.onToday === null}
          onClick={() => {
            onPage("session");
            view.onToday?.();
          }}
        />
        <Item label={navStrings.planbook} glyph="▦" active={page === "planbook"} collapsed={collapsed} onClick={() => onPage("planbook")} />
        <Item label={navStrings.shelf} glyph="❒" active={page === "shelf"} collapsed={collapsed} onClick={() => onPage("shelf")} />
        <Item label={navStrings.domain} glyph="◇" active={page === "domain"} collapsed={collapsed} onClick={() => onPage("domain")} />
        <Item label={navStrings.cards} glyph="▤" active={page === "cards"} collapsed={collapsed} onClick={() => onPage("cards")} />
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
      <div className="bear-side-foot">
        <Item label={navStrings.skills} glyph="⚙" collapsed={collapsed} onClick={() => onOpenTool("skills")} />
      </div>
    </nav>
  );
}
