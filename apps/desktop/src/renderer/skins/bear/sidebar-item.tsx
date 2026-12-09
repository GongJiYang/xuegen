/**
 * One navigation row in the Bear sidebar, split out of `sidebar.tsx` to keep
 * that file within its line cap (#196).
 */

import type { ReactElement, ReactNode } from "react";
import { askStrings } from "../../core/chat/ask-strings.js";

export function Item(props: {
  label: string;
  icon: ReactNode;
  active?: boolean;
  disabled?: boolean;
  collapsed: boolean;
  badge?: { text: string; warn: boolean; due?: boolean } | undefined;
  dot?: boolean;
  onClick?: (() => void) | undefined;
}): ReactElement {
  const { label, icon, active = false, disabled = false, collapsed, badge, dot = false, onClick } = props;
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
      {dot && <span className="bear-side-dot" aria-label={askStrings.waitingDot} />}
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
