import type { DragEvent, KeyboardEventHandler, ReactElement, ReactNode } from "react";
import type { SidebarDropMark } from "./sidebar-areas-dnd.js";
import { navStrings } from "../../core/nav/strings.js";
import { askStrings } from "../../core/chat/ask-strings.js";
import { IconAreas, IconChevron } from "./side-icons.js";
import { SidebarNameInput } from "./sidebar-name-input.js";
import { SidebarAreaContextMenu, type SidebarAreaMenuProps } from "./sidebar-area-menu.js";
import { openContextMenuOnKey } from "./sidebar-context-key.js";

export function SidebarAreaHead(props: {
  kind: "pinned" | "area" | "loose";
  label: string;
  areaId?: string | undefined;
  count?: number;
  collapsed?: boolean;
  selected?: boolean;
  today?: boolean;
  waitingFile?: string | null;
  busy?: boolean;
  dropMark?: SidebarDropMark | null;
  menu?: ReactNode;
  contextMenu?: SidebarAreaMenuProps | undefined;
  addMenu?: ReactNode;
  menuOpen?: boolean;
  onToggle?: (() => void) | undefined;
  onOpenWaiting?: ((file: string) => void) | undefined;
  onDragStart?: ((event: DragEvent<HTMLDivElement>) => void) | undefined;
  onDragOver?: ((event: DragEvent<HTMLDivElement>) => void) | undefined;
  onDrop?: ((event: DragEvent<HTMLDivElement>) => void) | undefined;
  onDragEnd?: ((event: DragEvent<HTMLDivElement>) => void) | undefined;
  onKeyDown?: KeyboardEventHandler<HTMLDivElement> | undefined;
  onClick?: (() => void) | undefined;
}): ReactElement {
  const { kind, label, areaId, count = 0, collapsed = false, selected = false } = props;
  const pinned = kind === "pinned";
  const loose = kind === "loose";
  const actions = !pinned && props.onToggle !== undefined;
  const head = (
    <div
      className={
        "bear-side-area-head" +
        (pinned ? " is-pinned" : "") +
        (loose ? " is-loose" : "") +
        (selected ? " is-on" : "")
      }
      data-area-id={areaId}
      data-drop={props.dropMark ?? undefined}
      data-menu-open={props.menuOpen === true ? "true" : undefined}
      data-sidebar-nav={pinned ? undefined : "true"}
      role={pinned ? undefined : "button"}
      tabIndex={pinned ? undefined : 0}
      draggable={kind === "area" && props.onDragStart !== undefined}
      aria-expanded={pinned ? undefined : !collapsed}
      aria-current={selected ? "page" : undefined}
      onDragStart={props.onDragStart}
      onDragOver={props.onDragOver}
      onDrop={props.onDrop}
      onDragEnd={props.onDragEnd}
      onKeyDown={(event) => {
        props.onKeyDown?.(event);
        if (event.defaultPrevented) return;
        if (props.contextMenu !== undefined) openContextMenuOnKey(event);
      }}
      onClick={(event) => {
        const target = event.target as Node;
        if (!event.currentTarget.contains(target)) return;
        if ((target as HTMLElement).closest("button,input") !== null) return;
        props.onClick?.();
      }}
    >
      {kind === "area" && (
        <span className="bear-side-area-icon" aria-hidden="true">
          <IconAreas size={16} />
        </span>
      )}
      <span className="bear-side-area-name" title={kind === "area" ? label : undefined}>{label}</span>
      {!pinned && collapsed && props.waitingFile !== undefined && props.waitingFile !== null && (
        <button
          type="button"
          className="bear-side-ask"
          aria-label={askStrings.waitingDot}
          onClick={(event) => {
            event.stopPropagation();
            props.onOpenWaiting?.(props.waitingFile as string);
          }}
        >
          {askStrings.waitingTag}
        </button>
      )}
      {!pinned && collapsed && props.today === true && (
        <span className="bear-side-dot" aria-label="今天有课" />
      )}
      {!pinned && collapsed && props.busy === true && (
        <span className="bear-side-pulse" aria-label={navStrings.busy} />
      )}
      {!pinned && (
        <span className="bear-side-area-count">{collapsed ? count : ""}</span>
      )}
      {actions && (
        <span className="bear-side-area-actions">
          <button
            type="button"
            className="bear-side-area-action bear-side-area-toggle"
            aria-label={collapsed ? navStrings.expandArea : navStrings.collapseArea}
            onClick={(event) => {
              event.stopPropagation();
              props.onToggle?.();
            }}
          >
            <span className="bear-side-area-chev" data-open={collapsed ? undefined : "true"} aria-hidden="true">
              <IconChevron size={14} />
            </span>
          </button>
          {props.menu}
          {props.addMenu}
        </span>
      )}
    </div>
  );
  if (props.contextMenu === undefined) return head;
  return <SidebarAreaContextMenu {...props.contextMenu}>{head}</SidebarAreaContextMenu>;
}

export function SidebarAreaEditHead({
  icon,
  value,
  placeholder,
  onChange,
  onCommit,
  onCancel,
}: {
  icon: boolean;
  value: string;
  placeholder?: string | undefined;
  onChange(value: string): void;
  onCommit(): void;
  onCancel(): void;
}): ReactElement {
  return (
    <div className="bear-side-area-head is-editing">
      {icon && (
        <span className="bear-side-area-icon" aria-hidden="true">
          <IconAreas size={16} />
        </span>
      )}
      <SidebarNameInput
        value={value}
        label={navStrings.areaNameLabel}
        placeholder={placeholder ?? navStrings.areaNamePlaceholder}
        onChange={onChange}
        onCommit={onCommit}
        onCancel={onCancel}
      />
    </div>
  );
}
