import type { ReactElement } from "react";
import { Provider as TooltipProvider } from "@animate-ui/react/primitives/radix-ui/tooltip";
import type { ToolId } from "../contract.js";
import type { SidebarView } from "../../core/nav/sidebar-view.js";
import type { Folder } from "../../core/nav/folders.js";
import type { SidebarSearch as SidebarSearchState } from "../../core/nav/use-sidebar-search.js";
import type { PanelTile } from "../../core/board/panel.js";
import type { NavPage } from "../../core/nav/use-nav-page.js";
import { navStrings } from "../../core/nav/strings.js";
import { canvasStrings } from "../../core/canvas/strings.js";
import { sidebarBadge } from "./sidebar-badge.js";
import { RailItem } from "./sidebar-item.js";
import { SidebarSearch } from "./sidebar-search.js";
import { SubjectTiles } from "./sidebar-tiles.js";
import logo from "./assets/xuegen-head.png";
import { IconBook, IconCalendar, IconCanvas, IconGear, IconHome, IconMap, IconRoutine } from "./side-icons.js";

export function SidebarRail(props: {
  view: SidebarView;
  page: NavPage;
  onPage(page: NavPage): void;
  collapsed: boolean;
  onToggle(): void;
  onOpenTool(tool: ToolId): void;
  tiles: PanelTile[];
  subjectTiles: Folder[];
  subjectId: string | null;
  onOpenSubject?: ((id: string) => void) | undefined;
  search: SidebarSearchState;
}): ReactElement {
  const { view, page, onPage, collapsed, onToggle, onOpenTool, tiles, subjectTiles, search } = props;
  return (
    <TooltipProvider delayDuration={0} skipDelayDuration={0}>
      <div className="bear-side-rail">
        <div className="bear-side-brand">
          <img className="bear-side-logo" src={logo} alt="" />
        </div>
        {collapsed ? (
          <SidebarSearch collapsed search={search} />
        ) : (
          <span className="bear-side-rail-slot" aria-hidden="true" />
        )}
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
        {collapsed && (
          <RailItem
            label={canvasStrings.groupTitle}
            icon={<IconCanvas />}
            onClick={onToggle}
          />
        )}
        {collapsed && subjectTiles.length > 0 && (
          <SubjectTiles
            folders={subjectTiles}
            subjectId={props.subjectId}
            onOpenSubject={props.onOpenSubject}
            onToggle={onToggle}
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
