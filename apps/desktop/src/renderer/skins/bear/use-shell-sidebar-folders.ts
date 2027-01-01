import type { CanvasListItem } from "@shared/canvas-doc.js";
import type { CourseTodayMap } from "../../core/board/course-today.js";
import { buildFolders } from "../../core/nav/folders.js";
import type { SidebarCourse } from "../../core/nav/sidebar-view.js";
import { useSidebarLayout, type SidebarLayoutState } from "../../core/nav/use-sidebar-layout.js";
import { todayKey } from "../../core/today.js";
import type { SessionsView } from "../contract.js";
import type { ShellCanvasFoldersInput } from "./shell-with-sidebar-canvas.js";
import type { DomainsSink } from "./tiles-context.js";

export function useShellSidebarFolders(input: {
  foldersInput: ShellCanvasFoldersInput;
  sessions: SessionsView;
  courses: readonly SidebarCourse[];
  domains: DomainsSink | null;
  pending: Record<string, string>;
  busyFiles: readonly string[];
  courseToday: CourseTodayMap | null | undefined;
  canvases: readonly CanvasListItem[];
  canvasesLoading: boolean;
  onNotice(message: string): void;
}): { folders: ReturnType<typeof buildFolders>; layoutState: SidebarLayoutState } {
  const { sessions, domains } = input;
  const folderArgs = {
    ...input.foldersInput,
    groups: sessions.groups,
    courses: [...input.courses],
    courseRows: sessions.courses ?? [],
    domains,
    custom: [],
    today: todayKey(),
    pending: input.pending,
    busyFiles: input.busyFiles,
    ...(sessions.courseFiles === undefined ? {} : { courseFiles: sessions.courseFiles }),
    courseLessonSessions: sessions.courseLessonSessions,
    courseToday: input.courseToday ?? null,
    ...(domains?.bookSubjects === undefined ? {} : { bookSubjects: domains.bookSubjects }),
    ...(sessions.courseNames === undefined ? {} : { courseNames: sessions.courseNames }),
    ...(sessions.subjectNames === undefined ? {} : { subjectNames: sessions.subjectNames }),
  };
  const baseFolders = buildFolders(folderArgs);
  const layoutState = useSidebarLayout({
    canvases: input.canvases,
    folders: baseFolders,
    subjectsReady: domains !== null,
    ready: !input.canvasesLoading && domains !== null && sessions.status !== "loading",
    assignedCourses: domains?.domains.flatMap((domain) => domain.courses ?? []) ?? [],
    onNotice: input.onNotice,
  });
  return { folders: buildFolders({ ...folderArgs, layout: layoutState.layout }), layoutState };
}
