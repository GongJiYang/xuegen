import type { ReactElement } from "react";
import type { ShellProps } from "../contract.js";
import { sidebarView } from "../../core/nav/sidebar-view.js";
import { navStrings } from "../../core/nav/strings.js";
import { useSidebarCollapsed } from "../../core/nav/use-sidebar-collapsed.js";
import { useNavPage, type NavPage } from "../../core/nav/use-nav-page.js";
import { strings } from "../../core/strings.js";
import { BearSidebar } from "./sidebar.js";
import { Shell } from "./shell.js";
import { NavSectionContext } from "./nav-section.js";
import { ToolPanel } from "./tool-panel.js";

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
  if (props.focusMode) return <Shell {...props} />;
  const view = sidebarView(props.tabs, props.sessions);
  const goPage = (next: NavPage): void => {
    if (next !== "session" && !view.todayActive) view.onToday?.();
    setPage(next);
  };
  if (page === "session") {
    return (
      <div className="bear-app" data-side={collapsed ? "collapsed" : "open"}>
        <BearSidebar view={view} page={page} onPage={goPage} collapsed={collapsed} onToggle={toggle} onOpenTool={props.onOpenTool} />
        <NavSectionContext.Provider value={view.todayActive ? "today" : "all"}>
          <Shell
            {...props}
            tabs={null}
            control={null}
            sessionTitle={view.todayActive ? navStrings.today : props.sessionTitle}
          />
        </NavSectionContext.Provider>
      </div>
    );
  }
  return (
    <div className="bear-app" data-side={collapsed ? "collapsed" : "open"} data-page={page}>
      <BearSidebar view={view} page={page} onPage={goPage} collapsed={collapsed} onToggle={toggle} onOpenTool={props.onOpenTool} />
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
    </div>
  );
}
