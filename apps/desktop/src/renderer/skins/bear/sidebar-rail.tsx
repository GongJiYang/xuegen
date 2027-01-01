import type { ReactElement } from "react";
import { Provider as TooltipProvider } from "@animate-ui/react/primitives/radix-ui/tooltip";
import type { ToolId } from "../contract.js";
import type { SidebarView } from "../../core/nav/sidebar-view.js";
import type { SidebarEntry } from "../../core/nav/canvas-list.js";
import type { SidebarSearch as SidebarSearchState } from "../../core/nav/use-sidebar-search.js";
import type { PanelTile } from "../../core/board/panel.js";
import type { NavPage } from "../../core/nav/use-nav-page.js";
import { navStrings } from "../../core/nav/strings.js";
import { canvasStrings } from "../../core/canvas/strings.js";
import { askStrings } from "../../core/chat/ask-strings.js";
import { sidebarBadge } from "./sidebar-badge.js";
import { RailItem, RailTip } from "./sidebar-item.js";
import { SidebarSearch } from "./sidebar-search.js";
import { entryDisplayName } from "../../core/nav/entry-title.js";
import logo from "./assets/xuegen-head.png";
import { IconBook, IconCalendar, IconCanvas, IconGear, IconHome, IconMap, IconRoutine } from "./side-icons.js";

const TILE_COUNT = 6;

function RailTile({
  entry,
  selected,
  onOpen,
}: {
  entry: SidebarEntry;
  selected: boolean;
  onOpen(entry: SidebarEntry): void;
}): ReactElement {
  const label = entryDisplayName(entry);
  const first = Array.from(label)[0] ?? "";
  return (
    <RailTip label={label}>
      <button
        type="button"
        className={"bear-side-tile" + (selected ? " is-on" : "")}
        data-type={entry.type}
        aria-label={label}
        aria-current={selected ? "page" : undefined}
        onClick={() => onOpen(entry)}
      >
        {first}
        {entry.today && <span className="bear-side-tile-dot" aria-label="今天有课" />}
        {entry.waiting !== null && (
          <span className="bear-side-tile-ask" aria-label={askStrings.waitingDot} />
        )}
      </button>
    </RailTip>
  );
}

export function SidebarRail(props: {
  view: SidebarView;
  page: NavPage;
  onPage(page: NavPage): void;
  collapsed: boolean;
  onToggle(): void;
  onOpenTool(tool: ToolId): void;
  tiles: PanelTile[];
  entries: readonly SidebarEntry[];
  selectedKey: string | null;
  onOpenEntry(entry: SidebarEntry): void;
  search: SidebarSearchState;
}): ReactElement {
  const { view, page, onPage, collapsed, onToggle, onOpenTool, tiles, entries, selectedKey, onOpenEntry, search } = props;
  const shownTiles = entries.slice(0, TILE_COUNT);
  return (
    <TooltipProvider delayDuration={0} skipDelayDuration={0}>
      <div className="bear-side-rail">
        <div className="bear-side-brand">
          <img className="bear-side-logo" src={logo} alt="" />
        </div>
        <RailItem
          label={navStrings.today}
          icon={<IconHome />}
          active={page === "session" && view.todayActive}
          badge={sidebarBadge(tiles, "today")}
          asking={view.controlWaiting}
          disabled={view.onToday === null}
          onClick={() => {
            onPage("session");
            view.onToday?.();
          }}
        />
        <RailItem
          label={navStrings.planbook}
          icon={<IconCalendar />}
          active={page === "planbook"}
          badge={sidebarBadge(tiles, "week", "本周 ")}
          onClick={() => onPage("planbook")}
        />
        <RailItem
          label={navStrings.map}
          icon={<IconMap />}
          active={page === "map"}
          onClick={() => onPage("map")}
        />
        <RailItem
          label={navStrings.shelf}
          icon={<IconBook />}
          active={page === "shelf"}
          badge={sidebarBadge(tiles, "shelf")}
          onClick={() => onPage("shelf")}
        />
        <RailItem
          label={navStrings.routine}
          icon={<IconRoutine />}
          active={page === "routine"}
          badge={sidebarBadge(tiles, "routine")}
          onClick={() => onPage("routine")}
        />
        {collapsed && <SidebarSearch collapsed search={search} />}
        {collapsed && (
          <RailItem
            label={canvasStrings.groupTitle}
            icon={<IconCanvas />}
            onClick={onToggle}
          />
        )}
        {collapsed &&
          shownTiles.map((entry) => (
            <RailTile
              key={entry.key}
              entry={entry}
              selected={selectedKey === entry.key}
              onOpen={onOpenEntry}
            />
          ))}
        <span className="bear-side-rail-space" aria-hidden="true" />
        <RailItem
          label={navStrings.skills}
          icon={<IconGear />}
          onClick={() => onOpenTool("skills")}
        />
      </div>
    </TooltipProvider>
  );
}
