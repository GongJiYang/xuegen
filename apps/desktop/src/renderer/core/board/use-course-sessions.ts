/**
 * Per-course sessions: which course is active, and the actions that switch it.
 *
 * Each course studies in its own transcript so courses never share a context.
 * Each day's first lesson opens a fresh transcript; the rest of that day
 * returns to it. The active course is either the one the user just started (`chosen`) or, after
 * a relaunch that resumed a session, the course whose remembered file is the one
 * now open.
 *
 * `activeCourse` must be known before `useChat` is created (the style is resolved
 * from it) while the open file is only known *after* `useChat` exists. `App`
 * therefore keeps the two bits of state, calls the pure {@link
 * resolveActiveCourse} to derive the course, then hands the controller to
 * {@link useCourseSessions} for the actions.
 *
 * A course opened today whose session never got an answer from 学根 is not a
 * started lesson: switching back to it sends its opening again, so a failed
 * opening does not lock the course out for the rest of the day.
 */

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { CourseSummary } from "@shared/data-protocol.js";
import type { DesktopSettings } from "@shared/protocol.js";
import type { ChatController } from "../chat/useChat.js";
import { splitActionMarker } from "../chat/action-marker.js";
import { hasAnswer } from "../chat/has-answer.js";
import { findNewCourseSlug } from "./course-claim.js";
import type { CourseIntro, CourseIntroState } from "./course-intro.js";
import { introStrings } from "./intro-strings.js";
import { newCoursePrompt, type NewCourseRequest } from "./course-prompts.js";
import { startedTodayMap } from "./opening-action.js";
import { planCourseOpening, type CourseOpenLesson } from "./course-opening.js";
import { alreadyAsked, resolveActiveCourse, shouldRestageOpening } from "./course-session-match.js";
import { startsFresh } from "./session-freshness.js";
import { todayKey, type ResumePoint } from "../today.js";
import type { CoursesResource } from "./use-courses.js";
import { useCourseSessionFile } from "./use-course-session-file.js";
import { usePendingCourseFile } from "./use-pending-course-file.js";
import { startSessionPatch } from "./course-session-patch.js";
import type { SettingsPatch } from "../settings/use-settings.js";
import type { CourseTodayMap } from "./course-today.js";
import { useCourseOpeners } from "./course-open.js";

/** State `App` keeps across skin switches: the chosen course and the open file. */
export interface ActiveCourseState {
  activeCourse: string | null;
  openSessionFile: string | null;
  setActiveCourse(slug: string | null): void;
  setOpenSessionFile(file: string | null): void;
}

/** Own the chosen-course/open-file state and derive the active course. */
export function useActiveCourse(settings: DesktopSettings): ActiveCourseState {
  const [chosenCourse, setActiveCourse] = useState<string | null>(null);
  const [openSessionFile, setOpenSessionFile] = useState<string | null>(null);
  const activeCourse = resolveActiveCourse(chosenCourse, settings.courseSessions, openSessionFile);
  return { activeCourse, openSessionFile, setActiveCourse, setOpenSessionFile };
}

/** A 「新课程」 request waiting for the course file to appear in the list. */
interface PendingNewCourse {
  request: NewCourseRequest;
  /** The fresh session the request was sent in, to remember for the new slug. */
  sessionFile: string;
  /** Course slugs before the request, so the new one can be told apart. */
  before: string[];
}

export interface CourseSessionActions {
  activeCourse: string | null;
  /** Courses opened today, as `{ slug: true }`, for the button labels. */
  startedToday: Record<string, boolean>;
  /** The local card shown while the agent reads the course file, or null. */
  intro: CourseIntroState | null;
  /** 「开始学习」/「回到这门课」: the day's first click starts today's lesson in a fresh session; later clicks switch back. */
  handleStudy(course: CourseSummary, lessonId?: string): void;
  /** 「继续学习」/「回到这门课」: resume the most recent course the same way. */
  handleResume(): void;
  openCourseTab(slug: string): void;
  /**
   * Study a course in its own session. Already in that course's session: just
   * send. Otherwise switch to the course's remembered session (or a fresh one),
   * remember the file, then send.
   */
  handleStartSession(slug: string, text: string): void;
  /** Continue a course in a fresh session today (after a 存档), sending `text`. */
  handleContinueFresh(slug: string, text: string): void;
  handleNewCourse(request: NewCourseRequest): void;
  handleNewSession(): void;
}

/** The course-session actions, bound to the already-created controller. */
export function useCourseSessions(
  controller: ChatController,
  settings: DesktopSettings,
  update: (patch: SettingsPatch) => void,
  courses: CoursesResource,
  resume: ResumePoint | null,
  activeCourse: string | null,
  setActiveCourse: (slug: string | null) => void,
  requestFocus: () => void,
  /** `course.today`：开课 / 接着上的课次与日期只认它（#492）。 */
  courseToday: CourseTodayMap | null = null,
): CourseSessionActions {
  const pendingNewCourse = useRef<PendingNewCourse | null>(null);
  // Courses whose `openSession` call is still in flight. A ref (not state) so a
  // second click in the same render pass sees the lock: `courseStartedOn` and
  // `activeCourse` only update after the promise resolves, which is exactly the
  // window in which a double click would start a duplicate session.
  const opening = useRef<Set<string>>(new Set());
  const [intro, setIntro] = useState<CourseIntroState | null>(null);
  // The opening card belongs to a course session: once no course is active
  // (陪读, a 自由 session, 总控), it must not hang over the next transcript.
  const previousActiveCourse = useRef(activeCourse);
  useEffect(() => {
    const previous = previousActiveCourse.current;
    previousActiveCourse.current = activeCourse;
    // Only a course ending clears the card; on the first render there is no
    // card yet, and starting a course sets its own card.
    // Through a microtask so this effect never sets state synchronously (the
    // project lint rule).
    if (previous !== null && activeCourse === null) {
      void Promise.resolve().then(() => setIntro(null));
    }
  }, [activeCourse]);
  const startedToday = startedTodayMap(settings.courseStartedOn, todayKey());
  // The latest transcript length, kept in a ref so the promise continuation
  // below reads the switched session's history instead of the stale closure.
  const messagesLength = useRef(controller.messages.length);
  // Whether 学根 has answered in the open session, read by the promise
  // continuation below (which must see the switched session's transcript, not
  // this render's).
  const answeredRef = useRef(hasAnswer(controller.messages));
  // Layout effect (not passive) so the refs already hold the switched session's
  // history by the time `openSession` resolves. Keyed on the messages themselves
  // (not just their count) so a turn that does not change the count still updates
  // "has 学根 answered".
  useLayoutEffect(() => {
    messagesLength.current = controller.messages.length;
    answeredRef.current = hasAnswer(controller.messages);
  }, [controller.messages]);

  const { isPending: isPendingCourseFile, stage: stagePendingCourse, clear: clearPendingCourse, remember: rememberPendingCourse } =
    usePendingCourseFile(controller, activeCourse, update);
  useCourseSessionFile(controller, settings, update, activeCourse, isPendingCourseFile);

  const startSession = useCallback(
    (
      slug: string,
      text: string,
      card: CourseIntro | null,
      startedOn: string | null,
      command = false,
      fresh = false,
      lessonId: string | null = null,
    ) => {
      const lessonDay = startedOn ?? todayKey();
      if (controller.disabled) return;
      // A click while this course's session is still opening starts no second
      // session: nothing is sent and no card is shown for the dropped click.
      if (opening.current.has(slug)) return;
      clearPendingCourse();
      // An opening (card !== null) is staged, not sent: the card's 开始上课
      // button sends it, or the learner's next words carry it. Anything else is
      // a course-management request (改计划, 周核实): send it right away.
      const deliver = (message: string, sessionFile?: string | null): void => {
        if (card !== null) {
          controller.setPreface(message, sessionFile);
        } else if (command) controller.sendCommand(message);
        else controller.send(message);
      };
      // A remembered session from an earlier day is stale: 改计划 / 周核实 open a fresh one too.
      // No remembered file is not stale — the open session then belongs to this run.
      const remembered = settings.courseSessions[slug];
      const stale =
        remembered !== undefined &&
        startsFresh(slug, settings.courseSessions, todayKey(), new Date().getTimezoneOffset());
      const freshNow = fresh || stale;
      if (activeCourse === slug && !freshNow) {
        if (card) setIntro({ card, beforeIndex: controller.messages.length });
        // Clicked again while this course is already open: the request is in
        // this very transcript, so sending it again would redo the work.
        if (!alreadyAsked(controller.messages, text)) deliver(text);
        if (startedOn) {
          update((current) => ({ courseStartedOn: { ...current.courseStartedOn, [slug]: startedOn } }));
        }
        return;
      }
      // The day's first lesson starts a fresh session, so 学根 reads the course
      // file anew instead of answering from an older session's memory.
      const known = freshNow ? null : (settings.courseSessions[slug] ?? null);
      // A running answer asks first: everything the switch changes (card,
      // active course, the open lock) happens inside the guarded run, so
      // 「等它说完」 leaves all of it untouched.
      controller.guardSwitch(() => {
        if (card) setIntro({ card, beforeIndex: controller.messages.length });
        setActiveCourse(slug);
        opening.current.add(slug);
        void controller
          .openSession(known, { kind: "course", slug })
          .then((opened) => {
            opening.current.delete(slug);
            // Switching to the session remembered from earlier today: if it
            // already holds this request, only switch — 学根 already answered it.
            // Read `openedHistory()`, not `controller.messages`: the latter only
            // catches up on the next render, so here it still holds the cleared
            // transcript of the session we just left (batch-no-resend-2).
            const alreadyInSession = known !== null && alreadyAsked(controller.openedHistory(), text);
            const write = { slug, opened, known, startedOn, lessonId, day: lessonDay };
            if ((opened !== null && opened !== known) || startedOn) {
              update((current) => startSessionPatch(current, write) ?? {});
            }
            if (card) {
              // The switched session's history is in place now; put the card after
              // it, still before the prompt that is about to be sent.
              setIntro((current) =>
                current?.card === card ? { card, beforeIndex: messagesLength.current } : current,
              );
            }
            if (alreadyInSession) return;
            deliver(text, opened);
          })
          .catch(() => {
            // `openSession` resolves null rather than rejecting, but if it ever
            // does reject the lock must still be released or this course could
            // never be opened again.
            opening.current.delete(slug);
          });
      });
    },
    [
      activeCourse,
      controller,
      settings.courseSessions,
      update,
      setActiveCourse,
      clearPendingCourse,
    ],
  );

  /**
   * Switch back to a course opened today. When `retryText` is given and the
   * switched session holds no answer from 学根 yet, its opening is sent again: a
   * click that recorded the day but whose opening failed must not lock the day
   * out.
   */
  const switchOnly = useCallback(
    (
      slug: string,
      retryText: string | null,
      card: CourseIntro | null,
      fallbackText: string | null = retryText,
      options?: { file?: string | null; lesson?: { id: string; day: string } | null },
    ) => {
      if (controller.disabled && (retryText !== null || fallbackText !== null)) return;
      const known = options?.file ?? settings.courseSessions[slug] ?? null;
      const lesson = options?.lesson ?? null;
      // No remembered file: nothing switches, the open session just becomes
      // this course's — no guard needed.
      if (!known) {
        setIntro(null);
        setActiveCourse(slug);
        return;
      }
      controller.guardSwitch(() => {
        setIntro(null);
        setActiveCourse(slug);
        void controller.openSession(known, { kind: "course", slug }).then((opened) => {
          if (opened === null) return;
          if (opened !== known) {
            const text = retryText ?? fallbackText;
            if (text === null) return;
            controller.setPreface(text, opened);
            if (card) setIntro({ card, beforeIndex: messagesLength.current });
            stagePendingCourse(slug, opened, messagesLength.current, lesson ?? undefined);
            return;
          }
          if (settings.courseSessions[slug] !== known) {
            update((current) => ({ courseSessions: { ...current.courseSessions, [slug]: known } }));
          }
          if (retryText === null) return;
          const liveHistory = controller.openedHistory();
          const liveMessages = controller.sessionFile === opened && liveHistory.length === 0;
          const history = liveMessages ? controller.messages : liveHistory;
          const streaming = history.some((message) => message.streaming) || (liveMessages && controller.streaming === true);
          if (shouldRestageOpening(history, retryText, answeredRef.current, streaming)) {
            controller.setPreface(retryText, opened);
            if (card) setIntro({ card, beforeIndex: messagesLength.current });
          }
        });
      });
    },
    [controller, settings.courseSessions, stagePendingCourse, setActiveCourse, update],
  );

  const openCourse = useCallback(
    (slug: string, fallbackText: string, card: CourseIntro, lesson: CourseOpenLesson) => {
      const today = todayKey();
      const plan = planCourseOpening(settings, slug, today, activeCourse, controller.sessionFile, lesson);
      if (plan.action === "focus-only") {
        requestFocus();
        return;
      }
      if (plan.action === "send-opening" && opening.current.has(slug)) {
        requestFocus();
        return;
      }
      if (plan.action === "switch-only" && plan.targetFile !== null) {
        switchOnly(slug, fallbackText, card, fallbackText, {
          file: plan.targetFile,
          lesson: plan.namedLesson === null ? null : { id: plan.namedLesson, day: today },
        });
        return;
      }
      startSession(slug, fallbackText, card, today, false, true, lesson.record);
    },
    [activeCourse, controller, requestFocus, settings, startSession, switchOnly],
  );

  const handleStartSession = useCallback((slug: string, text: string) => startSession(slug, text, null, null), [startSession]);
  const handleContinueFresh = useCallback((slug: string, text: string) => startSession(slug, text, null, null, false, true), [startSession]);
  const { handleStudy, handleResume, openCourseTab } = useCourseOpeners({
    openCourse,
    switchOnly,
    courses,
    resume,
    courseToday,
  });

  const handleNewCourse = useCallback(
    (request: NewCourseRequest) => {
      if (controller.disabled) return;
      // Without a loaded list there is no "before" to compare with; claiming
      // would mistake an existing course for the new one, so skip the claim.
      const before =
        courses.state.status === "ready" ? courses.state.value.map((course) => course.slug) : null;
      // Creating a course is plan-level work (it writes wiki/courses/*.md), so
      // the session opens with the 总控 role. The claim below only remembers the
      // file; the first lesson reopens it as that course's session (see
      // startSession), which is when the course role applies.
      controller.guardSwitch(() => {
        setIntro(null);
        setActiveCourse(null);
        void controller.openSession(null, { kind: "control" }).then((opened) => {
          if (!opened) return;
          if (before) pendingNewCourse.current = { request, sessionFile: opened, before };
          controller.sendCommand(newCoursePrompt(request));
        });
      });
    },
    [courses.state, controller, setActiveCourse],
  );

  // Claim the course a 「新课程」 request created: the first slug that was not in
  // the list before the request. The settings write goes through a microtask so
  // this effect never sets state synchronously (the project lint rule).
  useEffect(() => {
    const pending = pendingNewCourse.current;
    if (!pending || courses.state.status !== "ready") return;
    const slug = findNewCourseSlug(pending.before, courses.state.value);
    if (!slug) return;
    pendingNewCourse.current = null;
    void Promise.resolve().then(() => {
      setActiveCourse(slug);
      update((current) => ({
        courseSessions: { ...current.courseSessions, [slug]: pending.sessionFile },
      }));
    });
  }, [courses.state, update, setActiveCourse]);

  const handleNewSession = useCallback(() => {
    controller.guardSwitch(() => {
      setIntro(null);
      setActiveCourse(null);
      controller.newSession();
    });
  }, [controller, setActiveCourse]);

  // Only show 开始上课 while an opening is actually staged for this session; the
  // button sends exactly that staged preface.
  const introView = useMemo(
    () =>
      intro === null
        ? null
        : {
            ...intro,
            start:
              controller.preface === null
                ? null
                : {
                    label: splitActionMarker(controller.preface).action === "resume" ? introStrings.resume : introStrings.start,
                    run: () => {
                      controller.sendPreface();
                      rememberPendingCourse();
                    },
                    disabled: controller.disabled,
                  },
          },
    [intro, controller, rememberPendingCourse],
  );

  return {
    activeCourse,
    startedToday,
    intro: introView,
    handleStudy,
    handleResume,
    openCourseTab,
    handleStartSession,
    handleContinueFresh,
    handleNewCourse,
    handleNewSession,
  };
}
