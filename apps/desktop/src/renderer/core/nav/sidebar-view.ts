import type { SessionsView, SessionTabsView } from "../../skins/contract.js";

export interface SidebarCourse {
  key: string;
  label: string;
  active: boolean;
  busy: boolean;
  open: () => void;
}

export interface SidebarView {
  todayActive: boolean;
  onToday: (() => void) | null;
  courses: SidebarCourse[];
}

/** 侧栏的课程列表：标题栏标签在前，今天没有标签的课程补在后面。 */
export function sidebarView(tabs: SessionTabsView | null, sessions: SessionsView): SidebarView {
  const items = tabs?.items ?? [];
  const courses: SidebarCourse[] = [];

  for (const tab of items) {
    if (tab.key === "control") continue;
    const key = tab.key;
    courses.push({
      key,
      label: tab.label,
      active: tab.active,
      busy: tab.busy,
      open: () => tabs?.onPick(key),
    });
  }

  if (sessions.onOpenCourse !== undefined && sessions.courses !== undefined) {
    const labelled = new Set(items.map((tab) => tab.key));
    for (const row of sessions.courses) {
      if (row.group !== "cycle") continue;
      if (labelled.has(`course:${row.slug}`)) continue;
      const slug = row.slug;
      courses.push({
        key: `open:${slug}`,
        label: row.label,
        active: false,
        busy: false,
        open: () => sessions.onOpenCourse?.(slug),
      });
    }
  }

  const control = items.find((tab) => tab.key === "control");
  return {
    todayActive: control?.active ?? false,
    onToday: tabs === null ? null : () => tabs.onPick("control"),
    courses,
  };
}
