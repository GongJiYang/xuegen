import { useMemo, useState, type ReactElement } from "react";
import type { ShellProps } from "../contract.js";
import { sidebarView } from "../../core/nav/sidebar-view.js";
import { buildFolders } from "../../core/nav/folders.js";
import { useCustomFolders } from "../../core/nav/use-custom-folders.js";
import { navStrings } from "../../core/nav/strings.js";
import { todayKey } from "../../core/today.js";
import { useSidebarCollapsed } from "../../core/nav/use-sidebar-collapsed.js";
import { useNavPage, type NavPage } from "../../core/nav/use-nav-page.js";
import { useFollowSession } from "../../core/nav/use-follow-session.js";
import { strings } from "../../core/strings.js";
import { BearSidebar } from "./sidebar.js";
import { Shell } from "./shell.js";
import { NavSectionContext } from "./nav-section.js";
import { ToolPanel } from "./tool-panel.js";
import type { PanelTile } from "../../core/board/panel.js";
import { TodayCardContext } from "./today-context.js";
import { DomainsSinkContext, TilesSinkContext, type DomainsSink } from "./tiles-context.js";
import { ComposerModelContext } from "./composer-model.js";

/** 页面化后侧栏这些页在标题栏上的名字（session 不算一页标题）。 */
const PAGE_TITLES: Record<Exclude<NavPage, "session">, string> = {
  planbook: navStrings.planbook,
  shelf: navStrings.shelf,
  domain: navStrings.domain,
  cards: navStrings.cards,
};

/** 总控改版的 Bear 外壳：在现有 Shell 外多一条可收起的侧栏，并把侧栏页铺满中间。 */
export function ShellWithSidebar(props: ShellProps): ReactElement {
  const [collapsed, toggle] = useSidebarCollapsed();
  const [page, setPage] = useNavPage();
  const [tiles, setTiles] = useState<PanelTile[]>([]);
  const [domains, setDomains] = useState<DomainsSink | null>(null);
  const customApi = useCustomFolders();
  const view = sidebarView(props.tabs, props.sessions);
  useFollowSession(view.todayActive, page, setPage);
  const folders = buildFolders({
    groups: props.sessions.groups,
    courses: view.courses,
    courseRows: props.sessions.courses ?? [],
    domains,
    custom: customApi.folders,
    today: todayKey(),
  });
  const model = useMemo(
    () => ({ models: props.models, current: props.currentModel, onSelect: props.onSelectModel }),
    [props.models, props.currentModel, props.onSelectModel],
  );
  const wrap = (node: ReactElement): ReactElement => (
    <ComposerModelContext.Provider value={model}>{node}</ComposerModelContext.Provider>
  );
  if (props.focusMode) {
    return wrap(
      <DomainsSinkContext.Provider value={setDomains}>
        <Shell {...props} />
      </DomainsSinkContext.Provider>,
    );
  }
  const goPage = (next: NavPage): void => {
    if (next !== "session" && !view.todayActive) view.onToday?.();
    setPage(next);
  };
  if (page === "session") {
    const todayCard = view.todayActive ? (
      <NavSectionContext.Provider value="today">{props.planbook}</NavSectionContext.Provider>
    ) : null;
    return wrap(
      <DomainsSinkContext.Provider value={setDomains}>
      <div className="bear-app" data-side={collapsed ? "collapsed" : "open"} data-today={todayCard !== null ? "" : undefined}>
        <BearSidebar view={view} page={page} onPage={goPage} collapsed={collapsed} onToggle={toggle} onOpenTool={props.onOpenTool} tiles={tiles} folders={folders} customApi={customApi} onPickSession={props.sessions.onPick} />
        <TilesSinkContext.Provider value={setTiles}>
          <TodayCardContext.Provider value={todayCard}>
            <NavSectionContext.Provider value={view.todayActive ? "today" : "all"}>
              <Shell
                {...props}
                tabs={null}
                control={null}
                sessionTitle={view.todayActive ? navStrings.today : props.sessionTitle}
                {...(view.todayActive ? { chatOpen: true } : {})}
              />
            </NavSectionContext.Provider>
          </TodayCardContext.Provider>
        </TilesSinkContext.Provider>
      </div>
      </DomainsSinkContext.Provider>,
    );
  }
  return wrap(
    <DomainsSinkContext.Provider value={setDomains}>
    <div className="bear-app" data-side={collapsed ? "collapsed" : "open"} data-page={page}>
      <BearSidebar view={view} page={page} onPage={goPage} collapsed={collapsed} onToggle={toggle} onOpenTool={props.onOpenTool} tiles={tiles} folders={folders} customApi={customApi} onPickSession={props.sessions.onPick} />
      <TilesSinkContext.Provider value={setTiles}>
        <NavSectionContext.Provider value={page}>
          <Shell
            {...props}
            tabs={null}
            control={null}
            sessionTitle={PAGE_TITLES[page]}
            chatOpen={false}
            onToggleChat={() => goPage("session")}
            planbook={
              view.todayActive ? (
                page === "cards" ? (
                  <ToolPanel tool="cards" panels={props.panels} />
                ) : (
                  <>
                    {props.planbook}
                    {page === "shelf" && (
                      <>
                        <h3 className="bear-page-sub">{navStrings.shelfProgress}</h3>
                        <ToolPanel tool="reading" panels={props.panels} />
                      </>
                    )}
                  </>
                )
              ) : (
                <p className="bear-page-loading">{strings.panel.blockLoading}</p>
              )
            }
          />
        </NavSectionContext.Provider>
      </TilesSinkContext.Provider>
    </div>
    </DomainsSinkContext.Provider>,
  );
}
