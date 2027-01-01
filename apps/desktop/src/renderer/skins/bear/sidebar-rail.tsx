import { useMemo, useState, type ReactElement } from "react";
import { Provider as TooltipProvider } from "@animate-ui/react/primitives/radix-ui/tooltip";
import type { ToolId } from "../contract.js";
import type { SidebarView } from "../../core/nav/sidebar-view.js";
import type { SidebarEntry } from "../../core/nav/canvas-list.js";
import type { Folder } from "../../core/nav/folders.js";
import type { SidebarSearch as SidebarSearchState } from "../../core/nav/use-sidebar-search.js";
import type { PanelTile } from "../../core/board/panel.js";
import type { NavPage } from "../../core/nav/use-nav-page.js";
import type { SidebarLayout } from "@shared/sidebar-layout.js";
import { groupSidebar, type SidebarGroupedArea } from "@shared/sidebar-layout.js";
import { LOOSE_AREA_ID } from "../../core/nav/sidebar-closed.js";
import { navStrings } from "../../core/nav/strings.js";
import { canvasStrings } from "../../core/canvas/strings.js";
import { askStrings } from "../../core/chat/ask-strings.js";
import { sidebarBadge } from "./sidebar-badge.js";
import { RailItem, RailTip } from "./sidebar-item.js";
import { SidebarSearch } from "./sidebar-search.js";
import { SidebarRailArea } from "./sidebar-rail-area.js";
import type { EntryActions } from "./sidebar-list-row.js";
import { entryDisplayName } from "../../core/nav/entry-title.js";
import { railTileText } from "../../core/nav/rail-label.js";
import logo from "./assets/xuegen-head.png";
import { IconBook, IconCalendar, IconCanvas, IconGear, IconHome, IconMap, IconRoutine } from "./side-icons.js";

function RailTile({
  entry,
  selected,
  suppressed,
  onOpen,
}: {
  entry: SidebarEntry;
  selected: boolean;
  suppressed: boolean;
  onOpen(entry: SidebarEntry): void;
}): ReactElement {
  const label = entryDisplayName(entry);
  return (
    <RailTip label={label} suppressed={suppressed}>
      <button
        type="button"
        className={"bear-side-tile" + (selected ? " is-on" : "")}
        data-type={entry.type}
        aria-label={label}
        aria-current={selected ? "page" : undefined}
        onClick={() => onOpen(entry)}
      >
        {railTileText(entry.name)}
        {entry.today && <span className="bear-side-tile-dot" aria-label="今天有课" />}
        {entry.waiting !== null && (
          <span className="bear-side-tile-ask" aria-label={askStrings.waitingDot} />
        )}
      </button>
    </RailTip>
  );
}

function SidebarRailBlocks({
  entries,
  folders,
  layout,
  actions,
  selectedKey,
}: {
  entries: readonly SidebarEntry[];
  folders: readonly Folder[];
  layout: SidebarLayout | null;
  actions: EntryActions;
  selectedKey: string | null;
}): ReactElement {
  const grouped = useMemo(() => groupSidebar(entries, layout), [entries, layout]);
  const looseArea: SidebarGroupedArea<SidebarEntry> | null =
    grouped.loose.length === 0
      ? null
      : {
          id: LOOSE_AREA_ID,
          name: navStrings.unclassified,
          entries: [...grouped.loose],
          today: grouped.loose.some((entry) => entry.today === true),
          waiting: grouped.loose.some((entry) => entry.waiting !== null),
          busy: grouped.loose.some((entry) => entry.busy === true),
        };
  const areaBlocks: { area: SidebarGroupedArea<SidebarEntry>; loose: boolean }[] = [
    ...grouped.areas.filter((area) => area.entries.length > 0).map((area) => ({ area, loose: false })),
    ...(looseArea === null ? [] : [{ area: looseArea, loose: true }]),
  ];
  const [openAreaId, setOpenAreaId] = useState<string | null>(null);
  const shownOpenAreaId =
    openAreaId !== null && areaBlocks.some((block) => block.area.id === openAreaId) ? openAreaId : null;
  return (
    <>
      {grouped.pins.map((pin) => (
        <RailTile
          key={pin.entry.key}
          entry={pin.entry}
          selected={selectedKey === pin.entry.key}
          suppressed={shownOpenAreaId !== null}
          onOpen={(entry) => {
            setOpenAreaId(null);
            actions.onOpen(entry);
          }}
        />
      ))}
      {grouped.pins.length > 0 && areaBlocks.length > 0 && (
        <span className="bear-side-rail-sep" aria-hidden="true" />
      )}
      {areaBlocks.map(({ area, loose }) => (
        <SidebarRailArea
          key={area.id}
          area={area}
          loose={loose}
          open={shownOpenAreaId === area.id}
          suppressTooltip={shownOpenAreaId !== null}
          onOpenChange={(next) =>
            setOpenAreaId((current) => (next ? area.id : current === area.id ? null : current))
          }
          selectedKey={selectedKey}
          folders={folders}
          layout={layout}
          actions={actions}
        />
      ))}
    </>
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
  folders: readonly Folder[];
  layout: SidebarLayout | null;
  actions: EntryActions;
  selectedKey: string | null;
  search: SidebarSearchState;
}): ReactElement {
  const { view, page, onPage, collapsed, onToggle, onOpenTool, tiles, entries, folders, layout, actions, selectedKey, search } = props;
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
        {collapsed && (
          <SidebarRailBlocks
            entries={entries}
            folders={folders}
            layout={layout}
            actions={actions}
            selectedKey={selectedKey}
          />
        )}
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
