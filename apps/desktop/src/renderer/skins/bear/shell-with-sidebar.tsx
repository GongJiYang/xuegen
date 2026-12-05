import type { ReactElement } from "react";
import type { ShellProps } from "../contract.js";
import { sidebarView } from "../../core/nav/sidebar-view.js";
import { navStrings } from "../../core/nav/strings.js";
import { useSidebarCollapsed } from "../../core/nav/use-sidebar-collapsed.js";
import { BearSidebar } from "./sidebar.js";
import { Shell } from "./shell.js";

/** 总控改版的 Bear 外壳：在现有 Shell 外多一条可收起的侧栏。 */
export function ShellWithSidebar(props: ShellProps): ReactElement {
  const [collapsed, toggle] = useSidebarCollapsed();
  if (props.focusMode) return <Shell {...props} />;
  const view = sidebarView(props.tabs, props.sessions);
  return (
    <div className="bear-app" data-side={collapsed ? "collapsed" : "open"}>
      <BearSidebar view={view} collapsed={collapsed} onToggle={toggle} onOpenTool={props.onOpenTool} />
      <Shell
        {...props}
        tabs={null}
        control={null}
        sessionTitle={view.todayActive ? navStrings.today : props.sessionTitle}
      />
    </div>
  );
}
