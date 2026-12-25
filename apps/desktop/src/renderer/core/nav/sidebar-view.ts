import type { SessionsView, SessionTabsView } from "../../skins/contract.js";

export interface SidebarCourse {
  key: string;
  label: string;
  active: boolean;
  busy: boolean;
  open: (lesson?: string) => void;
}

export interface SidebarView {
  todayActive: boolean;
  onToday: (() => void) | null;
  courses: SidebarCourse[];
  /** #196: 今天的总控会话在等答话（侧栏「总控」行画蓝点）。 */
  controlWaiting: boolean;
}

/**
 * #196: pending 里有总控会话就亮。
 *
 * `controlFiles`（`settings.controlSessions` 的值）是权威来源：会话列表只覆盖当前
 * 工作区，一条刚开始的总控会话要等它重拉才出现，光看 groups 会漏掉；标成总控的
 * 行（列表已经拉到了）也算。
 */
function controlWaitingOf(
  groups: SessionsView["groups"],
  controlFiles: readonly string[],
  pending: Record<string, string>,
): boolean {
  const files = Object.keys(pending);
  if (files.length === 0) return false;
  if (files.some((file) => controlFiles.includes(file))) return true;
  return groups.some((group) =>
    group.rows.some((row) => row.kind === "control" && pending[row.file] !== undefined),
  );
}

/** 侧栏的课程列表：标题栏标签在前，今天没有标签的课程补在后面。 */
export function sidebarView(
  tabs: SessionTabsView | null,
  sessions: SessionsView,
  pending: Record<string, string> = {},
): SidebarView {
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
      open: (lesson) => {
        if (lesson !== undefined && key.startsWith("course:")) {
          sessions.onOpenCourse?.(key.slice("course:".length), lesson);
          return;
        }
        tabs?.onPick(key);
      },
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
        open: (lesson) => {
          if (lesson === undefined) sessions.onOpenCourse?.(slug);
          else sessions.onOpenCourse?.(slug, lesson);
        },
      });
    }
  }

  const control = items.find((tab) => tab.key === "control");
  return {
    todayActive: control?.active ?? false,
    onToday: tabs === null ? null : () => tabs.onPick("control"),
    courses,
    controlWaiting: controlWaitingOf(sessions.groups, sessions.controlFiles ?? [], pending),
  };
}
