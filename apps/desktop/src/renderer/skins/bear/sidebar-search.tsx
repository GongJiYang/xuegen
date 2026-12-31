import type { ReactElement } from "react";
import type { SidebarSearch as SidebarSearchState } from "../../core/nav/use-sidebar-search.js";
import { navStrings } from "../../core/nav/strings.js";
import { RailTip } from "./sidebar-item.js";

export function SidebarSearch({
  collapsed,
  search,
}: {
  collapsed: boolean;
  search: SidebarSearchState;
}): ReactElement {
  return (
    <>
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
        <RailTip label={navStrings.search}>
          <button
            type="button"
            className="bear-side-item bear-side-searchicon"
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
        </RailTip>
      )}
    </>
  );
}
