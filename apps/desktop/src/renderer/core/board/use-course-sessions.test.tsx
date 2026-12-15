/**
 * Course-session actions: which session a course opens in, and claiming a
 * newly created course. The controller and board resource are test doubles; the
 * production types only describe the parts these actions use.
 */

import { useEffect, useState, type ReactElement } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, render } from "@testing-library/react";
import { DEFAULT_DESKTOP_SETTINGS, type ChatMessage, type DesktopSettings } from "@shared/protocol.js";
import type { CourseSummary } from "@shared/data-protocol.js";
import type { ChatController } from "../chat/useChat.js";
import { studyPrompt, type ResumePoint } from "../today.js";
import type { SettingsPatch } from "../settings/use-settings.js";
import type { CoursesResource } from "./use-courses.js";
import { dateKey } from "./use-calendar.js";
import { verifyMessage } from "./use-shell-panels.js";
import {
  alreadyAsked,
  resolveActiveCourse,
  useCourseSessions,
  type CourseSessionActions,
} from "./use-course-sessions.js";

describe("resolveActiveCourse", () => {
  it("prefers the course the user just chose", () => {
    expect(resolveActiveCourse("algebra", { geometry: "a.jsonl" }, "a.jsonl")).toBe("algebra");
  });

  it("maps an open session file back to its course", () => {
    expect(resolveActiveCourse(null, { geometry: "a.jsonl" }, "a.jsonl")).toBe("geometry");
  });

  it("is null for a free chat or an unknown file", () => {
    expect(resolveActiveCourse(null, { geometry: "a.jsonl" }, null)).toBeNull();
    expect(resolveActiveCourse(null, { geometry: "a.jsonl" }, "other.jsonl")).toBeNull();
  });
});

function readyCourses(value: CourseSummary[]): CoursesResource {
  return {
    state: { status: "ready", value },
    reload: vi.fn(),
    mutate: vi.fn(),
  } as unknown as CoursesResource;
}

/**
 * @param history What `openedHistory()` answers: the transcript the last
 *   `history` event carried. Empty by default, like a controller that never saw
 *   one.
 */
function fakeController(
  sessionFile: string | null = "/home/sessions/new.jsonl",
  messages: ChatMessage[] = [],
  history: ChatMessage[] = [],
) {
  const controller = {
    sessionFile,
    messages,
    preface: null as string | null,
    openedHistory: vi.fn(() => history),
    send: vi.fn(),
    sendCommand: vi.fn(),
    setPreface: vi.fn((text: string | null) => {
      controller.preface = text;
    }),
    sendPreface: vi.fn(),
    setRefreshNote: vi.fn(),
    openSession: vi.fn().mockResolvedValue(sessionFile),
    newSession: vi.fn(),
    continueSession: vi.fn(),
    // The guard passes the switch straight through unless a test replaces it.
    guardSwitch: vi.fn((run: () => void) => run()),
  };
  return controller as unknown as ChatController & {
    send: ReturnType<typeof vi.fn>;
    sendCommand: ReturnType<typeof vi.fn>;
    setPreface: ReturnType<typeof vi.fn>;
    openSession: ReturnType<typeof vi.fn>;
    guardSwitch: ReturnType<typeof vi.fn>;
  };
}

let actions: CourseSessionActions | null = null;

function Harness({
  controller,
  courses,
  update,
  setActiveCourse,
  settings = DEFAULT_DESKTOP_SETTINGS,
  resume = null,
  activeCourse = null,
  requestFocus = () => undefined,
}: {
  controller: ChatController;
  courses: CoursesResource;
  update: (patch: SettingsPatch) => void;
  setActiveCourse: (slug: string | null) => void;
  settings?: DesktopSettings;
  resume?: ResumePoint | null;
  activeCourse?: string | null;
  requestFocus?: () => void;
}) {
  const current = useCourseSessions(
    controller,
    settings,
    update,
    courses,
    resume,
    activeCourse,
    setActiveCourse,
    requestFocus,
  );
  useEffect(() => {
    actions = current;
  });
  return null;
}

afterEach(() => {
  actions = null;
  vi.useRealTimers();
  vi.restoreAllMocks();
});

function applyPatch(current: DesktopSettings, input: SettingsPatch): DesktopSettings {
  const patch = typeof input === "function" ? input(current) : input;
  return { ...current, ...patch };
}

function patchesOf(update: ReturnType<typeof vi.fn>, base: DesktopSettings = DEFAULT_DESKTOP_SETTINGS): Partial<DesktopSettings>[] {
  return update.mock.calls.map(([input]) => {
    const patch = typeof input === "function" ? input(base) : input;
    return patch;
  });
}

describe("useCourseSessions", () => {
  it("opens the course's remembered session, remembers a new file, and sends", async () => {
    const controller = fakeController("/home/sessions/opened.jsonl");
    const update = vi.fn();
    const setActiveCourse = vi.fn();
    render(
      <Harness
        controller={controller}
        courses={readyCourses([])}
        update={update}
        setActiveCourse={setActiveCourse}
      />,
    );

    await act(async () => {
      actions?.handleStartSession("algebra", "开始今天的学习");
      await Promise.resolve();
    });

    expect(setActiveCourse).toHaveBeenCalledWith("algebra");
    expect(controller.openSession).toHaveBeenCalledWith(null, { kind: "course", slug: "algebra" });
    expect(patchesOf(update)).toContainEqual({
      courseSessions: { algebra: "/home/sessions/opened.jsonl" },
    });
    expect(controller.send).toHaveBeenCalledWith("开始今天的学习");
  });

  it("only sends when already in that course's session", async () => {
    const controller = fakeController();
    const update = vi.fn();
    const setActiveCourse = vi.fn();
    function ActiveHarness() {
      const current = useCourseSessions(
        controller,
        DEFAULT_DESKTOP_SETTINGS,
        update,
        readyCourses([]),
        null,
        "algebra",
        setActiveCourse,
        () => undefined,
      );
      useEffect(() => {
        actions = current;
      });
      return null;
    }
    render(<ActiveHarness />);

    act(() => {
      actions?.handleStartSession("algebra", "继续");
    });

    expect(controller.send).toHaveBeenCalledWith("继续");
    expect(controller.openSession).not.toHaveBeenCalled();
    expect(setActiveCourse).not.toHaveBeenCalled();
  });

  it("claims the newly created course when the refreshed list arrives", async () => {
    const controller = fakeController("/home/sessions/fresh.jsonl");
    const update = vi.fn();
    const setActiveCourse = vi.fn();
    const { rerender } = render(
      <Harness
        controller={controller}
        courses={readyCourses([])}
        update={update}
        setActiveCourse={setActiveCourse}
      />,
    );

    await act(async () => {
      actions?.handleNewCourse({
        title: "代数",
        material: "",
        reading: "guided",
        startDate: "2026-11-04",
        endDate: "2026-12-02",
        rest: "sun",
      });
      await Promise.resolve();
    });
    expect(controller.sendCommand).toHaveBeenCalledTimes(1);
    expect(controller.send).not.toHaveBeenCalled();
    // Creating a course writes wiki/courses/*.md, which is plan-level work: the
    // new session must open with the 总控 role or the guard would block it.
    expect(controller.openSession).toHaveBeenCalledWith(null, { kind: "control" });

    const created = [{ slug: "algebra", title: "代数" }] as unknown as CourseSummary[];
    await act(async () => {
      rerender(
        <Harness
          controller={controller}
          courses={readyCourses(created)}
          update={update}
          setActiveCourse={setActiveCourse}
        />,
      );
      await Promise.resolve();
    });

    expect(setActiveCourse).toHaveBeenCalledWith("algebra");
    expect(patchesOf(update)).toContainEqual({
      courseSessions: { algebra: "/home/sessions/fresh.jsonl" },
    });
  });
});

describe("useCourseSessions — opening card", () => {
  const studyCourse = {
    slug: "ctm",
    title: "CTM 7 周",
    weekLabel: "W3",
    week: {
      done: 1,
      total: 3,
      tasks: [
        { label: "读 1.1", done: true },
        { label: "读 1.2", done: false },
      ],
    },
    overall: { done: 0, total: 0 },
    lastRecord: { date: "2026-11-03", seq: "01" },
    nextSession: "2.1",
    styleHint: null,
    archived: false,
    archivedOn: null,
  } as CourseSummary;

  it("sets the card the instant 开始学习 is clicked, before sending", async () => {
    const controller = fakeController();
    controller.openSession.mockReturnValue(new Promise(() => undefined));
    render(
      <Harness
        controller={controller}
        courses={readyCourses([studyCourse])}
        update={vi.fn()}
        setActiveCourse={vi.fn()}
      />,
    );

    act(() => {
      actions?.handleStudy(studyCourse);
    });

    expect(actions?.intro).toEqual({
      card: {
        title: "CTM 7 周",
        lastDate: "2026-11-03",
        lastDone: "读 1.1",
        next: "2.1",
        week: { done: 1, total: 3 },
      },
      beforeIndex: 0,
      start: null,
    });
    expect(controller.send).not.toHaveBeenCalled();
  });

  it("stages the opening prompt instead of sending on 开始学习", async () => {
    const controller = fakeController("/home/sessions/new.jsonl");
    render(
      <Harness
        controller={controller}
        courses={readyCourses([studyCourse])}
        update={vi.fn()}
        setActiveCourse={vi.fn()}
      />,
    );

    await act(async () => {
      actions?.handleStudy(studyCourse);
      await Promise.resolve();
    });

    expect(controller.send).not.toHaveBeenCalled();
    expect(controller.sendCommand).not.toHaveBeenCalled();
    expect(controller.setPreface).toHaveBeenCalledWith(studyPrompt(studyCourse));
    expect(actions?.intro?.start?.label).toBe("开始上课");
  });

  it("clears the card when no course is active any more", async () => {
    const controller = fakeController();
    let setActiveCourse: ((slug: string | null) => void) | null = null;
    function StateHarness() {
      const [activeCourse, setChosenCourse] = useState<string | null>(null);
      useEffect(() => {
        setActiveCourse = setChosenCourse;
      }, []);
      const current = useCourseSessions(
        controller,
        DEFAULT_DESKTOP_SETTINGS,
        vi.fn(),
        readyCourses([studyCourse]),
        null,
        activeCourse,
        setChosenCourse,
        () => undefined,
      );
      useEffect(() => {
        actions = current;
      });
      return null;
    }
    render(<StateHarness />);

    await act(async () => {
      actions?.handleStudy(studyCourse);
      await Promise.resolve();
    });
    expect(actions?.intro).not.toBeNull();

    await act(async () => {
      setActiveCourse?.(null);
      await Promise.resolve();
    });
    expect(actions?.intro).toBeNull();
  });

  it("clears the card on 新会话", async () => {
    const controller = fakeController();
    render(
      <Harness
        controller={controller}
        courses={readyCourses([studyCourse])}
        update={vi.fn()}
        setActiveCourse={vi.fn()}
      />,
    );

    await act(async () => {
      actions?.handleStudy(studyCourse);
      await Promise.resolve();
    });
    expect(actions?.intro).not.toBeNull();

    act(() => {
      actions?.handleNewSession();
    });
    expect(actions?.intro).toBeNull();
  });
});

describe("useCourseSessions — returning to a course", () => {
  const today = "2026-11-04";
  const course = {
    slug: "ctm",
    title: "CTM 7 周",
    weekLabel: "W3",
    week: { done: 0, total: 0, tasks: [] },
    overall: { done: 0, total: 0 },
    lastRecord: null,
    nextSession: "2.1",
    styleHint: null,
    archived: false,
    archivedOn: null,
  } as CourseSummary;

  function settingsWith(courseStartedOn: Record<string, string>): DesktopSettings {
    return {
      ...DEFAULT_DESKTOP_SETTINGS,
      courseStartedOn,
      courseSessions: { ctm: "/home/sessions/ctm.jsonl" },
    };
  }

  it("switches without sending when the course was opened today and 学根 has answered", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 10, 4, 9));
    const controller = fakeController("/home/sessions/ctm.jsonl", [
      { id: "a1", role: "assistant", markdown: "今天读 2.1", streaming: false, toolCalls: [] },
    ]);
    const setActiveCourse = vi.fn();
    render(
      <Harness
        controller={controller}
        courses={readyCourses([course])}
        update={vi.fn()}
        setActiveCourse={setActiveCourse}
        settings={settingsWith({ ctm: today })}
      />,
    );

    await act(async () => {
      actions?.handleStudy(course);
      await Promise.resolve();
    });

    expect(setActiveCourse).toHaveBeenCalledWith("ctm");
    expect(controller.openSession).toHaveBeenCalledWith("/home/sessions/ctm.jsonl", { kind: "course", slug: "ctm" });
    expect(controller.send).not.toHaveBeenCalled();
    expect(actions?.intro).toBeNull();
  });

  it("stages the opening again when today's session has no answer from 学根", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 10, 4, 9));
    // The opening failed (network, quota, an error turn): the day is recorded but
    // the transcript holds only the learner's own opening message.
    const controller = fakeController("/home/sessions/ctm.jsonl", [
      { id: "u1", role: "user", markdown: "开始今天的 CTM 7 周", streaming: false, toolCalls: [] },
      {
        id: "a1",
        role: "assistant",
        markdown: "",
        streaming: false,
        toolCalls: [],
        errorMessage: "连接中断：模型返回错误。",
      },
    ]);
    render(
      <Harness
        controller={controller}
        courses={readyCourses([course])}
        update={vi.fn()}
        setActiveCourse={vi.fn()}
        settings={settingsWith({ ctm: today })}
      />,
    );

    await act(async () => {
      actions?.handleStudy(course);
      await Promise.resolve();
    });

    expect(controller.openSession).toHaveBeenCalledWith("/home/sessions/ctm.jsonl", { kind: "course", slug: "ctm" });
    expect(controller.send).not.toHaveBeenCalled();
    expect(controller.setPreface).toHaveBeenCalledWith(expect.stringContaining("开始今天的"));
    expect(actions?.intro?.start?.label).toBe("开始上课");
  });

  it("only focuses the composer when already in that course", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 10, 4, 9));
    const controller = fakeController();
    const requestFocus = vi.fn();
    render(
      <Harness
        controller={controller}
        courses={readyCourses([course])}
        update={vi.fn()}
        setActiveCourse={vi.fn()}
        settings={settingsWith({ ctm: today })}
        activeCourse="ctm"
        requestFocus={requestFocus}
      />,
    );

    act(() => {
      actions?.handleStudy(course);
    });

    expect(requestFocus).toHaveBeenCalledTimes(1);
    expect(controller.send).not.toHaveBeenCalled();
    expect(controller.openSession).not.toHaveBeenCalled();
  });

  it("stages the opening and records the day", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 10, 4, 9));
    const controller = fakeController("/home/sessions/new.jsonl");
    const update = vi.fn();
    render(
      <Harness
        controller={controller}
        courses={readyCourses([course])}
        update={update}
        setActiveCourse={vi.fn()}
        settings={{ ...DEFAULT_DESKTOP_SETTINGS, courseSessions: { ctm: "/home/sessions/old.jsonl" } }}
      />,
    );

    await act(async () => {
      actions?.handleStudy(course);
      await Promise.resolve();
    });

    // The day's first lesson does not reuse yesterday's session.
    expect(controller.openSession).toHaveBeenCalledWith(null, { kind: "course", slug: "ctm" });
    expect(controller.send).not.toHaveBeenCalled();
    expect(controller.setPreface).toHaveBeenCalledWith(expect.stringContaining("开始今天的"));
    expect(patchesOf(update)).toContainEqual(
      expect.objectContaining({ courseStartedOn: { ctm: today } }),
    );
    expect(patchesOf(update)).toContainEqual(
      expect.objectContaining({ courseSessions: { ctm: "/home/sessions/new.jsonl" } }),
    );
  });

  it("opens a fresh session for the day's first lesson even when that course is active", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 10, 4, 9));
    const controller = fakeController("/home/sessions/new.jsonl");
    render(
      <Harness
        controller={controller}
        courses={readyCourses([course])}
        update={vi.fn()}
        setActiveCourse={vi.fn()}
        activeCourse="ctm"
        settings={{ ...DEFAULT_DESKTOP_SETTINGS, courseSessions: { ctm: "/home/sessions/old.jsonl" }, courseStartedOn: { ctm: "2026-11-03" } }}
      />,
    );

    await act(async () => {
      actions?.handleStudy(course);
      await Promise.resolve();
    });

    expect(controller.openSession).toHaveBeenCalledWith(null, { kind: "course", slug: "ctm" });
    expect(controller.send).not.toHaveBeenCalled();
    expect(controller.setPreface).toHaveBeenCalledWith(expect.stringContaining("开始今天的"));
  });

  it("stages the opening when today's course has no recorded session", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 10, 4, 9));
    const controller = fakeController();
    render(
      <Harness
        controller={controller}
        courses={readyCourses([course])}
        update={vi.fn()}
        setActiveCourse={vi.fn()}
        settings={{ ...DEFAULT_DESKTOP_SETTINGS, courseStartedOn: { ctm: today } }}
      />,
    );

    await act(async () => {
      actions?.handleStudy(course);
      await Promise.resolve();
    });

    expect(controller.send).not.toHaveBeenCalled();
    expect(controller.setPreface).toHaveBeenCalledWith(expect.stringContaining("开始今天的"));
    expect(actions?.intro).not.toBeNull();
  });

  it("stages the opening and records the day for 继续学习", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 10, 4, 9));
    const controller = fakeController("/home/sessions/new.jsonl");
    const update = vi.fn();
    render(
      <Harness
        controller={controller}
        courses={readyCourses([course])}
        update={update}
        setActiveCourse={vi.fn()}
        resume={{ course, nextSession: "2.1" }}
      />,
    );

    await act(async () => {
      actions?.handleResume();
      await Promise.resolve();
    });

    expect(controller.send).not.toHaveBeenCalled();
    expect(controller.setPreface).toHaveBeenCalledWith(expect.stringContaining("继续"));
    expect(actions?.intro?.start?.label).toBe("接着上次");
    expect(patchesOf(update)).toContainEqual(
      expect.objectContaining({ courseStartedOn: { ctm: today } }),
    );
  });
});

describe("useCourseSessions — opening click lock", () => {
  const course = {
    slug: "ctm",
    title: "CTM 7 周",
    weekLabel: "W3",
    week: { done: 0, total: 0, tasks: [] },
    overall: { done: 0, total: 0 },
    lastRecord: null,
    nextSession: "2.1",
    styleHint: null,
    archived: false,
    archivedOn: null,
  } as CourseSummary;
  const other = { ...course, slug: "algebra", title: "代数" } as CourseSummary;

  it("opens only one session when 开课 is clicked twice in a row", () => {
    const controller = fakeController();
    // Keep the open in flight so the second click lands inside the gap
    // between `openSession` returning and `courseStartedOn` being written.
    controller.openSession.mockReturnValue(new Promise(() => undefined));
    const requestFocus = vi.fn();
    render(
      <Harness
        controller={controller}
        courses={readyCourses([course])}
        update={vi.fn()}
        setActiveCourse={vi.fn()}
        requestFocus={requestFocus}
      />,
    );

    act(() => {
      actions?.handleStudy(course);
      actions?.handleStudy(course);
    });

    expect(controller.openSession).toHaveBeenCalledTimes(1);
    // The blocked click behaves like clicking the already-open course.
    expect(requestFocus).toHaveBeenCalledTimes(1);
  });

  it("releases the lock when the open fails so the course can be clicked again", async () => {
    const controller = fakeController();
    controller.openSession.mockRejectedValueOnce(new Error("open failed"));
    render(
      <Harness
        controller={controller}
        courses={readyCourses([course])}
        update={vi.fn()}
        setActiveCourse={vi.fn()}
      />,
    );

    await act(async () => {
      actions?.handleStudy(course);
      await Promise.resolve();
    });
    await act(async () => {
      actions?.handleStudy(course);
      await Promise.resolve();
    });

    expect(controller.openSession).toHaveBeenCalledTimes(2);
  });

  it("does not block a different course while one is opening", () => {
    const controller = fakeController();
    controller.openSession.mockReturnValue(new Promise(() => undefined));
    render(
      <Harness
        controller={controller}
        courses={readyCourses([course, other])}
        update={vi.fn()}
        setActiveCourse={vi.fn()}
      />,
    );

    act(() => {
      actions?.handleStudy(course);
      actions?.handleStudy(other);
    });

    expect(controller.openSession).toHaveBeenCalledTimes(2);
    expect(controller.openSession).toHaveBeenCalledWith(null, { kind: "course", slug: "ctm" });
    expect(controller.openSession).toHaveBeenCalledWith(null, { kind: "course", slug: "algebra" });
  });

  it("falls back to the normal rule once the open resolves", async () => {
    const controller = fakeController("/home/sessions/new.jsonl");
    render(
      <Harness
        controller={controller}
        courses={readyCourses([course])}
        update={vi.fn()}
        setActiveCourse={vi.fn()}
      />,
    );

    await act(async () => {
      actions?.handleStudy(course);
      await Promise.resolve();
    });
    // The settings prop is a test double that never applies the update, so
    // `openingAction` still answers send-opening; the lock must not block it.
    await act(async () => {
      actions?.handleStudy(course);
      await Promise.resolve();
    });

    expect(controller.openSession).toHaveBeenCalledTimes(2);
  });
});

describe("useCourseSessions — session-switch guard", () => {
  const today = "2026-11-04";
  const course = {
    slug: "ctm",
    title: "CTM 7 周",
    weekLabel: "W3",
    week: { done: 0, total: 0, tasks: [] },
    overall: { done: 0, total: 0 },
    lastRecord: null,
    nextSession: "2.1",
    styleHint: null,
    archived: false,
    archivedOn: null,
  } as CourseSummary;

  /** A controller whose guard holds the switch instead of running it. */
  function guardedController(sessionFile: string | null = "/home/sessions/new.jsonl") {
    const controller = fakeController(sessionFile);
    const held: (() => void)[] = [];
    controller.guardSwitch = vi.fn((run: () => void) => {
      held.push(run);
    });
    return { controller, held };
  }

  it("开课 goes through guardSwitch, not straight to openSession", () => {
    const { controller, held } = guardedController();
    render(
      <Harness
        controller={controller}
        courses={readyCourses([course])}
        update={vi.fn()}
        setActiveCourse={vi.fn()}
      />,
    );

    act(() => {
      actions?.handleStudy(course);
    });

    expect(controller.guardSwitch).toHaveBeenCalledTimes(1);
    expect(controller.openSession).not.toHaveBeenCalled();
    expect(controller.send).not.toHaveBeenCalled();

    // The guard releasing the run performs the whole switch-and-send.
    act(() => {
      held[0]?.();
    });
    expect(controller.openSession).toHaveBeenCalledWith(null, { kind: "course", slug: "ctm" });
  });

  it("回到这节课 goes through guardSwitch too", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 10, 4, 9));
    const { controller, held } = guardedController("/home/sessions/ctm.jsonl");
    render(
      <Harness
        controller={controller}
        courses={readyCourses([course])}
        update={vi.fn()}
        setActiveCourse={vi.fn()}
        settings={{
          ...DEFAULT_DESKTOP_SETTINGS,
          courseStartedOn: { ctm: today },
          courseSessions: { ctm: "/home/sessions/ctm.jsonl" },
        }}
      />,
    );

    act(() => {
      actions?.handleStudy(course);
    });

    expect(controller.guardSwitch).toHaveBeenCalledTimes(1);
    expect(controller.openSession).not.toHaveBeenCalled();

    act(() => {
      held[0]?.();
    });
    expect(controller.openSession).toHaveBeenCalledWith("/home/sessions/ctm.jsonl", {
      kind: "course",
      slug: "ctm",
    });
  });

  it("新会话 goes through guardSwitch", () => {
    const { controller, held } = guardedController();
    render(
      <Harness
        controller={controller}
        courses={readyCourses([course])}
        update={vi.fn()}
        setActiveCourse={vi.fn()}
      />,
    );

    act(() => {
      actions?.handleNewSession();
    });

    expect(controller.guardSwitch).toHaveBeenCalledTimes(1);
    expect(controller.newSession).not.toHaveBeenCalled();

    act(() => {
      held[0]?.();
    });
    expect(controller.newSession).toHaveBeenCalledTimes(1);
  });
});

describe("alreadyAsked", () => {
  function user(markdown: string): ChatMessage {
    return { id: `u-${markdown.slice(0, 8)}`, role: "user", markdown, streaming: false, toolCalls: [] };
  }
  function assistant(markdown: string): ChatMessage {
    return { id: "a1", role: "assistant", markdown, streaming: false, toolCalls: [] };
  }
  const verify = "核实第三周\n⟦xuegen:verify|ctm|CTM 7 周⟧";

  it("is true for the same kind and slug", () => {
    expect(alreadyAsked([user(verify)], verify)).toBe(true);
  });

  it("is false for the same kind on another course", () => {
    expect(alreadyAsked([user("核实第三周\n⟦xuegen:verify|algebra|代数⟧")], verify)).toBe(false);
  });

  it("is false for another kind on the same course", () => {
    const opened = "开始今天的 CTM 7 周\n⟦xuegen:open|ctm|CTM 7 周⟧";
    expect(alreadyAsked([user(opened)], verify)).toBe(false);
  });

  it("is false when the text carries no marker", () => {
    expect(alreadyAsked([user(verify)], "继续")).toBe(false);
  });

  it("ignores messages that are not the learner's", () => {
    expect(alreadyAsked([assistant(verify)], verify)).toBe(false);
  });
});

describe("useCourseSessions — no resending an identical request", () => {
  const course = {
    slug: "ctm",
    title: "CTM 7 周",
    weekLabel: "W3",
    week: { done: 0, total: 0, tasks: [] },
    overall: { done: 0, total: 0 },
    lastRecord: null,
    nextSession: "2.1",
    styleHint: null,
    archived: false,
    archivedOn: null,
  } as CourseSummary;

  /** The session-file stamp for a local day at local noon, in the file-name format. */
  function stampFor(localDay: string): string {
    const [year, month, day] = localDay.split("-").map(Number);
    const iso = new Date(year ?? 2000, (month ?? 1) - 1, day ?? 1, 12, 0, 0).toISOString();
    return `/home/sessions/${iso.replace(/[:.]/g, "-")}_abc.jsonl`;
  }

  const verify = "核实第三周\n⟦xuegen:verify|ctm|CTM 7 周⟧";
  const opened = "开始今天的 CTM 7 周\n⟦xuegen:open|ctm|CTM 7 周⟧";

  function message(id: string, role: "user" | "assistant", markdown: string): ChatMessage {
    return { id, role, markdown, streaming: false, toolCalls: [] };
  }

  it("switches to today's remembered session without sending when it already holds the verify", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 10, 4, 9));
    const file = stampFor(dateKey(new Date()));
    const history = [
      message("u1", "user", verify),
      message("a1", "assistant", "第三周对得上"),
    ];
    const controller = fakeController(file, history, history);
    const setActiveCourse = vi.fn();
    render(
      <Harness
        controller={controller}
        courses={readyCourses([course])}
        update={vi.fn()}
        setActiveCourse={setActiveCourse}
        settings={{ ...DEFAULT_DESKTOP_SETTINGS, courseSessions: { ctm: file } }}
      />,
    );

    await act(async () => {
      actions?.handleStartSession("ctm", verify);
      await Promise.resolve();
    });

    expect(controller.openSession).toHaveBeenCalledWith(file, { kind: "course", slug: "ctm" });
    expect(setActiveCourse).toHaveBeenCalledWith("ctm");
    expect(controller.send).not.toHaveBeenCalled();
  });

  it("sends when today's remembered session does not hold that request yet", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 10, 4, 9));
    const file = stampFor(dateKey(new Date()));
    const history = [
      message("u1", "user", opened),
      message("a1", "assistant", "今天读 2.1"),
    ];
    const controller = fakeController(file, history, history);
    render(
      <Harness
        controller={controller}
        courses={readyCourses([course])}
        update={vi.fn()}
        setActiveCourse={vi.fn()}
        settings={{ ...DEFAULT_DESKTOP_SETTINGS, courseSessions: { ctm: file } }}
      />,
    );

    await act(async () => {
      actions?.handleStartSession("ctm", verify);
      await Promise.resolve();
    });

    expect(controller.openSession).toHaveBeenCalledWith(file, { kind: "course", slug: "ctm" });
    expect(controller.send).toHaveBeenCalledTimes(1);
    expect(controller.send).toHaveBeenCalledWith(verify);
  });

  it("reads the switched session's history synchronously, not the lagging messages", async () => {
    // The real window (batch-no-resend-2): 学根 posts `history` during the switch
    // and `session-opened` right after; React has not re-rendered, so
    // `controller.messages` is still the cleared transcript of the old session.
    // Reading it made `alreadyAsked` always false and sent the 核实 twice.
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 10, 4, 9));
    const file = stampFor(dateKey(new Date()));
    const controller = fakeController(file, [], [
      message("u1", "user", verify),
      message("a1", "assistant", "第三周对得上"),
    ]);
    render(
      <Harness
        controller={controller}
        courses={readyCourses([course])}
        update={vi.fn()}
        setActiveCourse={vi.fn()}
        settings={{ ...DEFAULT_DESKTOP_SETTINGS, courseSessions: { ctm: file } }}
      />,
    );

    await act(async () => {
      actions?.handleStartSession("ctm", verify);
      await Promise.resolve();
    });

    expect(controller.openSession).toHaveBeenCalledWith(file, { kind: "course", slug: "ctm" });
    expect(controller.send).not.toHaveBeenCalled();
  });

  it("does not send the opening again when it is already in that course's session", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 10, 4, 9));
    // Remembered file from today: the course's session is already open, so the
    // click takes the "already in that course" branch instead of reopening.
    const file = stampFor(dateKey(new Date()));
    const controller = fakeController(file, [message("u1", "user", opened)]);
    render(
      <Harness
        controller={controller}
        courses={readyCourses([course])}
        update={vi.fn()}
        setActiveCourse={vi.fn()}
        activeCourse="ctm"
        settings={{ ...DEFAULT_DESKTOP_SETTINGS, courseSessions: { ctm: file } }}
      />,
    );

    act(() => {
      actions?.handleStartSession("ctm", opened);
    });

    expect(controller.send).not.toHaveBeenCalled();
    expect(controller.openSession).not.toHaveBeenCalled();
  });

  it("remembers the file the course session actually landed in", async () => {
    const planned = "/home/sessions/planned.jsonl";
    const written = "/home/sessions/written.jsonl";
    const update = vi.fn();
    const settings = { ...DEFAULT_DESKTOP_SETTINGS, courseSessions: { ctm: planned } };
    const harness = (controller: ChatController): ReactElement => (
      <Harness
        controller={controller}
        courses={readyCourses([])}
        update={update}
        setActiveCourse={vi.fn()}
        settings={settings}
        activeCourse="ctm"
      />
    );
    const view = render(harness(fakeController(planned)));
    expect(update).not.toHaveBeenCalled();

    view.rerender(
      harness(
        fakeController(written, [
          { id: "a1", role: "assistant", markdown: "今天读 2.1", streaming: false, toolCalls: [] },
        ]),
      ),
    );
    await act(async () => {
      await Promise.resolve();
    });

    expect(patchesOf(update)).toContainEqual({ courseSessions: { ctm: written } });
  });

  it("does not remember a new empty session file without content or an opening request", async () => {
    const planned = "/home/sessions/planned.jsonl";
    const empty = "/home/sessions/empty.jsonl";
    const update = vi.fn();
    const settings = { ...DEFAULT_DESKTOP_SETTINGS, courseSessions: { ctm: planned } };
    const harness = (controller: ChatController): ReactElement => (
      <Harness
        controller={controller}
        courses={readyCourses([])}
        update={update}
        setActiveCourse={vi.fn()}
        settings={settings}
        activeCourse="ctm"
      />
    );
    const view = render(harness(fakeController(planned)));

    view.rerender(harness(fakeController(empty)));
    await act(async () => {
      await Promise.resolve();
    });

    expect(update).not.toHaveBeenCalled();
  });

  it("does not take the session it is switching away from as the course's file", async () => {
    const free = "/home/sessions/free.jsonl";
    const update = vi.fn();
    const controller = fakeController(free);
    const harness = (activeCourse: string | null): ReactElement => (
      <Harness
        controller={controller}
        courses={readyCourses([])}
        update={update}
        setActiveCourse={vi.fn()}
        activeCourse={activeCourse}
      />
    );
    const view = render(harness(null));

    view.rerender(harness("ctm"));
    await act(async () => {
      await Promise.resolve();
    });

    expect(update).not.toHaveBeenCalled();
  });
});

describe("useCourseSessions — switch-only fallback", () => {
  const today = "2026-11-04";
  const course = {
    slug: "ctm",
    title: "CTM 7 周",
    weekLabel: "W3",
    week: { done: 0, total: 0, tasks: [] },
    overall: { done: 0, total: 0 },
    lastRecord: null,
    nextSession: "2.1",
    styleHint: null,
    archived: false,
    archivedOn: null,
  } as CourseSummary;

  it("keeps the remembered mapping, shows the opening card and stages the preface when the agent opens another file", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 10, 4, 9));
    const known = "/home/sessions/missing.jsonl";
    const opened = "/home/sessions/fallback.jsonl";
    const controller = fakeController(opened);
    controller.openSession.mockResolvedValue(opened);
    const update = vi.fn();
    render(
      <Harness
        controller={controller}
        courses={readyCourses([course])}
        update={update}
        setActiveCourse={vi.fn()}
        settings={{ ...DEFAULT_DESKTOP_SETTINGS, courseSessions: { ctm: known }, courseStartedOn: { ctm: today } }}
      />,
    );

    await act(async () => {
      actions?.handleStudy(course);
      await Promise.resolve();
    });

    expect(controller.openSession).toHaveBeenCalledWith(known, { kind: "course", slug: "ctm" });
    expect(update).not.toHaveBeenCalledWith(expect.anything());
    expect(controller.setPreface).toHaveBeenCalledWith(studyPrompt(course));
    expect(actions?.intro?.start?.label).toBe("开始上课");
  });

  it("remembers the opened file only after the staged opening is sent", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 10, 4, 9));
    const known = "/home/sessions/missing.jsonl";
    const opened = "/home/sessions/fallback.jsonl";
    const controller = fakeController(opened);
    controller.openSession.mockResolvedValue(opened);
    let current: DesktopSettings = {
      ...DEFAULT_DESKTOP_SETTINGS,
      courseSessions: { ctm: known },
      courseStartedOn: { ctm: today },
    };
    const update = vi.fn((input: SettingsPatch) => {
      current = applyPatch(current, input);
    });
    render(
      <Harness
        controller={controller}
        courses={readyCourses([course])}
        update={update}
        setActiveCourse={vi.fn()}
        settings={current}
      />,
    );

    await act(async () => {
      actions?.handleStudy(course);
      await Promise.resolve();
    });
    expect(update).not.toHaveBeenCalled();

    act(() => {
      actions?.intro?.start?.run();
    });

    expect(controller.sendPreface).toHaveBeenCalledTimes(1);
    expect(current.courseSessions).toEqual({ ctm: opened });
  });

  it("keeps both changes when another settings update lands before the open continuation", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 10, 4, 9));
    const controller = fakeController("/home/sessions/new.jsonl");
    let resolveOpen: (file: string) => void = () => undefined;
    controller.openSession.mockReturnValue(
      new Promise<string>((resolve) => {
        resolveOpen = resolve;
      }),
    );
    let current: DesktopSettings = {
      ...DEFAULT_DESKTOP_SETTINGS,
      courseSessions: { ctm: "/home/sessions/old.jsonl" },
    };
    const update = vi.fn((input: SettingsPatch) => {
      current = applyPatch(current, input);
    });
    render(
      <Harness
        controller={controller}
        courses={readyCourses([course])}
        update={update}
        setActiveCourse={vi.fn()}
        settings={current}
      />,
    );

    act(() => {
      actions?.handleStudy(course);
    });
    act(() => {
      update((latest) => ({ controlSessions: { ...latest.controlSessions, C1: "/home/sessions/control.jsonl" } }));
    });
    await act(async () => {
      resolveOpen("/home/sessions/new.jsonl");
      await Promise.resolve();
    });

    expect(current.courseSessions).toEqual({ ctm: "/home/sessions/new.jsonl" });
    expect(current.controlSessions).toEqual({ C1: "/home/sessions/control.jsonl" });
  });

  it("keeps normal switch-only behavior when the agent opens the remembered file", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 10, 4, 9));
    const known = "/home/sessions/ctm.jsonl";
    const controller = fakeController(known, [
      { id: "a1", role: "assistant", markdown: "今天读 2.1", streaming: false, toolCalls: [] },
    ]);
    const update = vi.fn();
    render(
      <Harness
        controller={controller}
        courses={readyCourses([course])}
        update={update}
        setActiveCourse={vi.fn()}
        settings={{ ...DEFAULT_DESKTOP_SETTINGS, courseSessions: { ctm: known }, courseStartedOn: { ctm: today } }}
      />,
    );

    await act(async () => {
      actions?.handleStudy(course);
      await Promise.resolve();
    });

    expect(controller.openSession).toHaveBeenCalledWith(known, { kind: "course", slug: "ctm" });
    expect(update).not.toHaveBeenCalled();
    expect(controller.setPreface).not.toHaveBeenCalled();
    expect(actions?.intro).toBeNull();
  });

  it("opening without a message, switching away and coming back by tab keeps the mapping and shows the card", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 10, 4, 9));
    const started = "/home/sessions/started.jsonl";
    const fallback = "/home/sessions/fallback.jsonl";
    const controller = fakeController(started);
    controller.openSession.mockResolvedValueOnce(started).mockResolvedValueOnce(fallback);
    let settings: DesktopSettings = DEFAULT_DESKTOP_SETTINGS;
    function StateHarness() {
      const [currentSettings, setSettings] = useState<DesktopSettings>(DEFAULT_DESKTOP_SETTINGS);
      const [activeCourse, setActiveCourse] = useState<string | null>(null);
      useEffect(() => {
        settings = currentSettings;
      });
      const update = (input: SettingsPatch) => {
        setSettings((current) => applyPatch(current, input));
      };
      const current = useCourseSessions(
        controller,
        currentSettings,
        update,
        readyCourses([course]),
        null,
        activeCourse,
        setActiveCourse,
        () => undefined,
      );
      useEffect(() => {
        actions = current;
      });
      return null;
    }
    render(<StateHarness />);

    await act(async () => {
      actions?.handleStudy(course);
      await Promise.resolve();
    });
    expect(settings.courseSessions).toEqual({ ctm: started });
    expect(controller.send).not.toHaveBeenCalled();

    await act(async () => {
      actions?.handleNewSession();
      await Promise.resolve();
    });
    controller.setPreface.mockClear();

    await act(async () => {
      actions?.openCourseTab("ctm");
      await Promise.resolve();
    });

    expect(controller.openSession).toHaveBeenLastCalledWith(started, { kind: "course", slug: "ctm" });
    expect(settings.courseSessions).toEqual({ ctm: started });
    expect(controller.setPreface).toHaveBeenCalledWith(studyPrompt(course));
    expect(actions?.intro?.start?.label).toBe("开始上课");
  });
});

describe("useCourseSessions — verifiedOn", () => {
  const today = "2026-11-04";
  const course = {
    slug: "ctm",
    title: "CTM 7 周",
    weekLabel: "W3",
    week: { done: 0, total: 0, tasks: [] },
    overall: { done: 0, total: 0 },
    lastRecord: null,
    nextSession: "2.1",
    styleHint: null,
    archived: false,
    archivedOn: null,
  } as CourseSummary;

  /** The session-file stamp for a local day at local noon, in the file-name format. */
  function stampFor(localDay: string): string {
    const [year, month, day] = localDay.split("-").map(Number);
    const iso = new Date(year ?? 2000, (month ?? 1) - 1, day ?? 1, 12, 0, 0).toISOString();
    return `/home/sessions/${iso.replace(/[:.]/g, "-")}_abc.jsonl`;
  }

  const verify = verifyMessage("ctm", "CTM 7 周");
  const opened = "开始今天的 CTM 7 周\n⟦xuegen:open|ctm|CTM 7 周⟧";

  function message(id: string, role: "user" | "assistant", markdown: string): ChatMessage {
    return { id, role, markdown, streaming: false, toolCalls: [] };
  }

  it("records the day when the 周核实 goes out in the switched session", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 10, 4, 9));
    const file = stampFor(dateKey(new Date()));
    const controller = fakeController(file);
    const update = vi.fn();
    render(
      <Harness
        controller={controller}
        courses={readyCourses([course])}
        update={update}
        setActiveCourse={vi.fn()}
        settings={{ ...DEFAULT_DESKTOP_SETTINGS, courseSessions: { ctm: file } }}
      />,
    );

    await act(async () => {
      actions?.handleStartSession("ctm", verify);
      await Promise.resolve();
    });

    expect(controller.send).toHaveBeenCalledWith(verify);
    expect(patchesOf(update)).toContainEqual(expect.objectContaining({ verifiedOn: { ctm: today } }));
  });

  it("records the day when the 周核实 goes out in the already-open session", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 10, 4, 9));
    const file = stampFor(dateKey(new Date()));
    const controller = fakeController(file);
    const update = vi.fn();
    render(
      <Harness
        controller={controller}
        courses={readyCourses([course])}
        update={update}
        setActiveCourse={vi.fn()}
        activeCourse="ctm"
        settings={{ ...DEFAULT_DESKTOP_SETTINGS, courseSessions: { ctm: file } }}
      />,
    );

    act(() => {
      actions?.handleStartSession("ctm", verify);
    });

    expect(controller.send).toHaveBeenCalledWith(verify);
    expect(patchesOf(update)).toContainEqual({ verifiedOn: { ctm: today } });
  });

  it("does not record the day for a plain opening message", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 10, 4, 9));
    const file = stampFor(dateKey(new Date()));
    const controller = fakeController(file);
    const update = vi.fn();
    render(
      <Harness
        controller={controller}
        courses={readyCourses([course])}
        update={update}
        setActiveCourse={vi.fn()}
        settings={{ ...DEFAULT_DESKTOP_SETTINGS, courseSessions: { ctm: file } }}
      />,
    );

    await act(async () => {
      actions?.handleStartSession("ctm", opened);
      await Promise.resolve();
    });

    expect(controller.send).toHaveBeenCalledWith(opened);
    expect(patchesOf(update)).not.toContainEqual(
      expect.objectContaining({ verifiedOn: expect.anything() }),
    );
  });

  it("only switches when today's session already holds that 核实, but still records the day", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 10, 4, 9));
    const file = stampFor(dateKey(new Date()));
    const history = [
      message("u1", "user", verify),
      message("a1", "assistant", "第三周对得上"),
    ];
    const controller = fakeController(file, history, history);
    const update = vi.fn();
    render(
      <Harness
        controller={controller}
        courses={readyCourses([course])}
        update={update}
        setActiveCourse={vi.fn()}
        settings={{ ...DEFAULT_DESKTOP_SETTINGS, courseSessions: { ctm: file } }}
      />,
    );

    await act(async () => {
      actions?.handleStartSession("ctm", verify);
      await Promise.resolve();
    });

    expect(controller.send).not.toHaveBeenCalled();
    expect(patchesOf(update)).toContainEqual(expect.objectContaining({ verifiedOn: { ctm: today } }));
  });

  it("records the day once in the already-open session even when the 核实 is already there", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 10, 4, 9));
    const file = stampFor(dateKey(new Date()));
    const history = [message("u1", "user", verify), message("a1", "assistant", "第三周对得上")];
    const controller = fakeController(file, history, history);
    const update = vi.fn();
    const settings = { ...DEFAULT_DESKTOP_SETTINGS, courseSessions: { ctm: file } };
    const { rerender } = render(
      <Harness
        controller={controller}
        courses={readyCourses([course])}
        update={update}
        setActiveCourse={vi.fn()}
        activeCourse="ctm"
        settings={settings}
      />,
    );

    act(() => {
      actions?.handleStartSession("ctm", verify);
    });
    expect(controller.send).not.toHaveBeenCalled();
    expect(patchesOf(update)).toContainEqual({ verifiedOn: { ctm: today } });

    update.mockClear();
    rerender(
      <Harness
        controller={controller}
        courses={readyCourses([course])}
        update={update}
        setActiveCourse={vi.fn()}
        activeCourse="ctm"
        settings={{ ...settings, verifiedOn: { ctm: today } }}
      />,
    );
    act(() => {
      actions?.handleStartSession("ctm", verify);
    });
    expect(update).not.toHaveBeenCalled();
  });
});
