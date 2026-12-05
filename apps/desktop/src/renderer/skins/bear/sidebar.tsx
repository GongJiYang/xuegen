import type { ReactElement } from "react";
import type { ToolId } from "../contract.js";
import type { SidebarView } from "../../core/nav/sidebar-view.js";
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
  collapsed: boolean;
  onToggle(): void;
  onOpenTool(tool: ToolId): void;
}): ReactElement {
  const { view, collapsed, onToggle, onOpenTool } = props;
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
          active={view.todayActive}
          collapsed={collapsed}
          disabled={view.onToday === null}
          onClick={view.onToday ?? undefined}
        />
        <Item label={navStrings.planbook} glyph="▦" collapsed={collapsed} onClick={() => onOpenTool("progress")} />
        <Item label={navStrings.shelf} glyph="❒" collapsed={collapsed} onClick={() => onOpenTool("reading")} />
        <Item label={navStrings.cards} glyph="▤" collapsed={collapsed} onClick={() => onOpenTool("cards")} />
        {view.courses.length > 0 && !collapsed && <div className="bear-side-group">{navStrings.courses}</div>}
        {!collapsed &&
          view.courses.map((course) => (
            <button
              key={course.key}
              type="button"
              className={`bear-side-item bear-side-course${course.active ? " is-on" : ""}`}
              aria-current={course.active ? "page" : undefined}
              onClick={course.open}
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
