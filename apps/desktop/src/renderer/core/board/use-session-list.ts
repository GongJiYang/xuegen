/**
 * The session list: loads transcript summaries and owns the popover state.
 *
 * Summaries are fetched once per session file (so the calendar's 「这天的会话」
 * already has data) and again whenever the list opens, so a session started
 * while it was closed shows up. Grouping is the pure `sessionGroups`; this
 * hook only does IO and owns `open`. 其他位置的会话 (`sessions.others`) are fetched
 * only while the list is open and never reach the calendar.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { CycleLesson, SessionMeta, SubjectInfo } from "@shared/data-protocol.js";
import type { DesktopSettings } from "@shared/protocol.js";
import type { SessionsView } from "../../skins/contract.js";
import type { ChatController } from "../chat/useChat.js";
import * as client from "../client.js";
import { useVaultReload } from "./reload-registry.js";
import {
  mergeLessons,
  previousMonth,
  roleOfRow,
  sessionGroups,
  type SessionListContext,
} from "./session-list.js";
import { bookShorts } from "./cycle-today.js";
import { otherSessions } from "../other-sessions/view.js";
import { openCourses } from "./open-courses.js";
import { isOldSession } from "./session-freshness.js";
import { todayKey } from "../today.js";
import type { CoursesResource } from "./use-courses.js";
import type { CycleResource } from "./use-cycle.js";
import type { CourseTodayMap } from "./course-today.js";

export interface SessionListController {
  /** The Shell's `sessions` view; `groups` also feeds the calendar's `daySessions`. */
  view: SessionsView;
  /** Open the list (the ⋯ menu's 「会话列表」 and the `/会话列表` command). */
  requestOpen(): void;
}

/** The summaries' load state, matching `SessionsView.status` (the error detail is not shown). */
type MetasState = { status: "loading" | "error" } | { status: "ready"; value: SessionMeta[] };

export function useSessionList(
  controller: ChatController,
  settings: DesktopSettings,
  setActiveCourse: (slug: string | null) => void,
  cycle: CycleResource,
  courses: CoursesResource,
  onNew: () => void,
  /** Open a course's today session — the same as 「开课 →」 on the 总控 card. */
  onOpenCourse: (slug: string, lesson?: string) => void,
  /** `course.today`：今天这节 / 下一节（#492）；null 时照旧看周期日。 */
  courseToday: CourseTodayMap | null = null,
  subjectList: readonly SubjectInfo[] | null = null,
): SessionListController {
  const [open, setOpen] = useState(false);
  const [metas, setMetas] = useState<MetasState>({ status: "loading" });
  const [others, setOthers] = useState<{ label: string; sessions: SessionMeta[] }[]>([]);
  const [olderLessons, setOlderLessons] = useState<Record<string, CycleLesson[]> | null>(null);
  const [liveBookShorts, setLiveBookShorts] = useState<Record<string, string>>({});
  const shelfLoaded = useRef(false);
  const [version, setVersion] = useState(0);
  useVaultReload(() => setVersion((current) => current + 1));
  const file = controller.sessionFile;
  const streaming = controller.streaming;
  const wasStreaming = useRef(streaming);
  useEffect(() => {
    const ended = wasStreaming.current && !streaming;
    wasStreaming.current = streaming;
    if (!ended) return;
    void Promise.resolve().then(() => setVersion((current) => current + 1));
  }, [streaming]);
  const olderMonth = useMemo(() => previousMonth(todayKey().slice(0, 7)), []);

  // A lesson pinned near a month's edge may be planned in the previous month;
  // load that month too so a pin can find its content regardless of date.
  useEffect(() => {
    const run = { cancelled: false };
    void client.data({ kind: "cycle.month", month: olderMonth }).then((result) => {
      if (run.cancelled) return;
      setOlderLessons(result.ok ? result.data.lessons : {});
    });
    return () => {
      run.cancelled = true;
    };
  }, [olderMonth]);

  // Fetch on the first run, whenever the session file changes, and whenever
  // the list opens. setState fires only from the promise/microtask, never
  // synchronously inside the effect (the project's lint rule).
  const fetched = useRef<{ file: string | null; open: boolean; version: number } | null>(null);
  useEffect(() => {
    const was = fetched.current;
    fetched.current = { file, open, version };
    if (was !== null && file === was.file && version === was.version && !(open && !was.open)) return;
    if (!file) {
      void Promise.resolve().then(() => setMetas({ status: "ready", value: [] }));
      return;
    }
    const run = { cancelled: false };
    void client.data({ kind: "sessions.list", current: file }).then((result) => {
      if (run.cancelled) return;
      setMetas(result.ok ? { status: "ready", value: result.data } : { status: "error" });
    });
    return () => {
      run.cancelled = true;
    };
  }, [file, open, version]);

  useEffect(() => {
    if (shelfLoaded.current && !open) return;
    shelfLoaded.current = true;
    const run = { cancelled: false };
    void client.data({ kind: "shelf.list" }).then((result) => {
      if (run.cancelled) return;
      setLiveBookShorts(bookShorts(result.ok ? result.data : null));
    });
    return () => {
      run.cancelled = true;
    };
  }, [open]);

  useEffect(() => {
    if (!open || !file) return;
    const run = { cancelled: false };
    void client.data({ kind: "sessions.others", current: file }).then((result) => {
      if (!run.cancelled && result.ok) setOthers(result.data);
    });
    return () => {
      run.cancelled = true;
    };
  }, [file, open]);

  const ctx = useMemo<SessionListContext>(() => {
    const month = cycle.month.state.status === "ready" ? cycle.month.state.value : null;
    const titles =
      courses.state.status === "ready"
        ? Object.fromEntries(courses.state.value.map((course) => [course.slug, course.title]))
        : {};
    return {
      current: file,
      today: todayKey(),
      tzOffsetMinutes: new Date().getTimezoneOffset(),
      controlFiles: Object.values(settings.controlSessions),
      courseSessions: settings.courseSessions,
      courseLessonSessions: settings.courseLessonSessions,
      bookSessions: settings.bookSessions,
      bookShorts: settings.bookShorts,
      liveBookShorts,
      // The cycle's short names win; a course never in the cycle keeps its title.
      courseNames: { ...titles, ...(month?.names ?? {}) },
      lessons: olderLessons === null ? (month?.lessons ?? {}) : mergeLessons(olderLessons, month?.lessons ?? {}),
      subjectNames: month?.subjects ?? {},
      ...(subjectList === null
        ? {}
        : {
            subjects: subjectList.map((subject) => ({
              id: subject.slug,
              title: subject.title,
              courses: subject.courses,
              former: subject.former ?? [],
            })),
          }),
    };
  }, [
    file,
    cycle.month.state,
    courses.state,
    settings.controlSessions,
    settings.courseSessions,
    settings.courseLessonSessions,
    settings.bookSessions,
    settings.bookShorts,
    liveBookShorts,
    olderLessons,
    subjectList,
  ]);

  const groups = useMemo(() => {
    if (metas.status !== "ready") return [];
    return sessionGroups(metas.value, ctx);
  }, [metas, ctx]);

  const otherView = useMemo(() => {
    const listed = new Set(metas.status === "ready" ? metas.value.map((meta) => meta.file) : []);
    const rest = others
      .map((folder) => ({ ...folder, sessions: folder.sessions.filter((meta) => !listed.has(meta.file)) }))
      .filter((folder) => folder.sessions.length > 0);
    return otherSessions(rest, ctx);
  }, [others, ctx, metas]);

  const onPick = useCallback(
    (picked: string) => {
      const row = [...groups, ...otherView.groups]
        .flatMap((group) => group.rows)
        .find((item) => item.file === picked);
      const activeSlug =
        row?.kind === "course" &&
        row.slug !== null &&
        !isOldSession(row.file, todayKey(), new Date().getTimezoneOffset())
          ? row.slug
          : null;
      controller.guardSwitch(() => {
        setActiveCourse(activeSlug);
        void controller.openSession(picked, roleOfRow(row));
      });
      setOpen(false);
    },
    [groups, otherView, controller, setActiveCourse],
  );

  const courseRows = useMemo(
    () =>
      openCourses(
        cycle.today.state.status === "ready" ? cycle.today.state.value : null,
        courses.state.status === "ready" ? courses.state.value : [],
        cycle.tomorrow.state.status === "ready" ? cycle.tomorrow.state.value : null,
        courseToday,
      ),
    [cycle.today.state, cycle.tomorrow.state, courses.state, courseToday],
  );

  const reload = useCallback(() => setVersion((current) => current + 1), []);

  const view = useMemo<SessionsView>(
    () => ({
      open,
      onOpenChange: setOpen,
      current: file,
      onReload: reload,
      status: metas.status === "ready" ? "ready" : metas.status === "error" ? "error" : "loading",
      groups,
      others: otherView,
      onPick,
      controlFiles: ctx.controlFiles,
      courseFiles: ctx.courseSessions,
      courseNames: ctx.courseNames,
      subjectNames: ctx.subjectNames,
      courseLessonSessions: settings.courseLessonSessions,
      onNew: () => {
        onNew();
        setOpen(false);
      },
      courses: courseRows,
      onOpenCourse: (slug, lesson) => {
        setOpen(false);
        if (lesson === undefined) onOpenCourse(slug);
        else onOpenCourse(slug, lesson);
      },
    }),
    [open, metas.status, groups, otherView, onPick, ctx, onNew, courseRows, onOpenCourse, file, reload, settings.courseLessonSessions],
  );

  const requestOpen = useCallback(() => setOpen(true), []);
  return { view, requestOpen };
}
