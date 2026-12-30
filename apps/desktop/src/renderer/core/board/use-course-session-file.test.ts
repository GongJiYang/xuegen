import { afterEach, describe, expect, it, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { DEFAULT_DESKTOP_SETTINGS, type ChatMessage, type DesktopSettings } from "@shared/protocol.js";
import type { CourseSummary } from "@shared/data-protocol.js";
import type { CourseTodayLesson } from "@shared/course-today.js";
import type { ChatController } from "../chat/useChat.js";
import { withActionMarker } from "../chat/action-marker.js";
import { compactStrings } from "../course-compact/strings.js";
import type { SettingsPatch } from "../settings/use-settings.js";
import { studyPrompt } from "../today.js";
import { useCourseSessionFile } from "./use-course-session-file.js";

function stampFor(localDay: string, hour = 12): string {
  const [year, month, day] = localDay.split("-").map(Number);
  const iso = new Date(year ?? 2000, (month ?? 1) - 1, day ?? 1, hour, 0, 0).toISOString();
  return `/sessions/${iso.replace(/[:.]/g, "-")}_abc.jsonl`;
}

function assistant(id: string): ChatMessage {
  return { id, role: "assistant", markdown: "读完了", streaming: false, toolCalls: [] };
}

function user(markdown: string): ChatMessage {
  return { id: `u-${markdown}`, role: "user", markdown, streaming: false, toolCalls: [] };
}

const course = {
  slug: "ctm",
  title: "CTM",
  weekLabel: null,
  week: { done: 0, total: 0, tasks: [] },
  overall: { done: 0, total: 0 },
  lastRecord: null,
  nextSession: null,
  styleHint: null,
  archived: false,
  archivedOn: null,
} as CourseSummary;

const D6: CourseTodayLesson = {
  id: "D6",
  date: "2026-12-15",
  plannedDate: "2026-12-15",
  kind: "new",
  content: "第 6 课",
  material: "书",
  doneWhen: "能复述",
  done: false,
};

const openedD6 = withActionMarker(studyPrompt(course, D6), "open", course);
const aheadD7 = withActionMarker(compactStrings.aheadPrompt("D7"), "ahead");

function patchOf(update: ReturnType<typeof vi.fn>, settings: DesktopSettings): Partial<DesktopSettings> | undefined {
  const input = update.mock.calls[0]?.[0];
  return typeof input === "function" ? input(settings) : input;
}

function controller(sessionFile: string | null, messages: ChatMessage[]) {
  return {
    sessionFile,
    messages,
    preface: null,
    streaming: false,
  } as unknown as ChatController & { sessionFile: string | null; messages: ChatMessage[] };
}

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("useCourseSessionFile", () => {
  it("does not rewrite courseSessions when a session from an earlier day opens", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 11, 15, 9));
    const todayFile = stampFor("2026-12-15");
    const oldFile = stampFor("2026-12-10");
    const settings: DesktopSettings = {
      ...DEFAULT_DESKTOP_SETTINGS,
      courseSessions: { ctm: todayFile },
    };
    const update = vi.fn<(patch: SettingsPatch) => void>();
    const chat = controller(todayFile, [assistant("a1")]);
    const { rerender } = renderHook(() => useCourseSessionFile(chat, settings, update, "ctm"));
    chat.sessionFile = oldFile;
    chat.messages = [assistant("a2")];
    rerender();
    await act(async () => {
      await Promise.resolve();
    });
    expect(update).not.toHaveBeenCalled();
  });

  it("does not rewrite courseSessions for a canvas cards session", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 11, 15, 9));
    const earlier = stampFor("2026-12-15", 12);
    const cards = "/home/sessions/cards.jsonl";
    const settings: DesktopSettings = {
      ...DEFAULT_DESKTOP_SETTINGS,
      courseSessions: { ctm: earlier },
      courseLessonSessions: { ctm: { day: "2026-12-15", lessons: { D6: earlier } } },
    };
    const update = vi.fn<(patch: SettingsPatch) => void>();
    const chat = controller(earlier, []);
    const { rerender } = renderHook(() => useCourseSessionFile(chat, settings, update, "ctm"));
    chat.sessionFile = cards;
    chat.messages = [
      user(withActionMarker("起草", "cards", { slug: "ctm", title: "CTM" })),
      assistant("a1"),
    ];
    rerender();
    await act(async () => {
      await Promise.resolve();
    });
    expect(update).not.toHaveBeenCalled();
  });

  it("remembers a session started today once it has messages", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 11, 15, 9));
    const earlier = stampFor("2026-12-15", 12);
    const newer = stampFor("2026-12-15", 13);
    const settings: DesktopSettings = {
      ...DEFAULT_DESKTOP_SETTINGS,
      courseSessions: { ctm: earlier },
    };
    const update = vi.fn<(patch: SettingsPatch) => void>();
    const chat = controller(earlier, []);
    const { rerender } = renderHook(() => useCourseSessionFile(chat, settings, update, "ctm"));
    chat.sessionFile = newer;
    chat.messages = [assistant("a1")];
    rerender();
    await act(async () => {
      await Promise.resolve();
    });
    expect(update).toHaveBeenCalledTimes(1);
    const input = update.mock.calls[0]?.[0];
    const patch = typeof input === "function" ? input(settings) : input;
    expect(patch).toEqual({ courseSessions: { ctm: newer } });
  });

  it("updates the lesson mapping in the same patch when the session file changes", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 11, 15, 9));
    const aFile = "/home/sessions/a.jsonl";
    const bFile = "/home/sessions/b.jsonl";
    const settings: DesktopSettings = {
      ...DEFAULT_DESKTOP_SETTINGS,
      courseSessions: { ctm: aFile },
      courseLessonSessions: { ctm: { day: "2026-12-15", lessons: { D6: aFile } } },
    };
    const update = vi.fn<(patch: SettingsPatch) => void>();
    const chat = controller(aFile, []);
    const { rerender } = renderHook(() => useCourseSessionFile(chat, settings, update, "ctm"));
    chat.sessionFile = bFile;
    chat.messages = [user(openedD6), assistant("a1")];
    rerender();
    await act(async () => {
      await Promise.resolve();
    });
    expect(patchOf(update, settings)).toEqual({
      courseSessions: { ctm: bFile },
      courseLessonSessions: { ctm: { day: "2026-12-15", lessons: { D6: bFile } } },
    });
  });

  it("records the lesson from the staged preface before 开始上课 is clicked", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 11, 15, 9));
    const bFile = "/home/sessions/b.jsonl";
    const settings: DesktopSettings = { ...DEFAULT_DESKTOP_SETTINGS };
    const update = vi.fn<(patch: SettingsPatch) => void>();
    const chat = controller(null, []);
    const { rerender } = renderHook(() => useCourseSessionFile(chat, settings, update, "ctm"));
    chat.sessionFile = bFile;
    chat.preface = openedD6;
    rerender();
    await act(async () => {
      await Promise.resolve();
    });
    expect(patchOf(update, settings)).toEqual({
      courseSessions: { ctm: bFile },
      courseLessonSessions: { ctm: { day: "2026-12-15", lessons: { D6: bFile } } },
    });
  });

  it("records both the course and the lesson when the file arrives after openSession returned null", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 11, 15, 9));
    const bFile = "/home/sessions/b.jsonl";
    const settings: DesktopSettings = { ...DEFAULT_DESKTOP_SETTINGS, courseStartedOn: { ctm: "2026-12-15" } };
    const update = vi.fn<(patch: SettingsPatch) => void>();
    const chat = controller(null, []);
    const { rerender } = renderHook(() => useCourseSessionFile(chat, settings, update, "ctm"));
    chat.sessionFile = bFile;
    chat.messages = [user(openedD6), assistant("a1")];
    rerender();
    await act(async () => {
      await Promise.resolve();
    });
    expect(patchOf(update, settings)).toEqual({
      courseSessions: { ctm: bFile },
      courseLessonSessions: { ctm: { day: "2026-12-15", lessons: { D6: bFile } } },
    });
  });

  it("records an ahead lesson into the current session", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 11, 15, 9));
    const d6 = "/home/sessions/d6.jsonl";
    const settings: DesktopSettings = {
      ...DEFAULT_DESKTOP_SETTINGS,
      courseSessions: { ctm: d6 },
      courseLessonSessions: { ctm: { day: "2026-12-15", lessons: { D6: d6 } } },
    };
    const update = vi.fn<(patch: SettingsPatch) => void>();
    const chat = controller(d6, [user(openedD6), assistant("a1"), user(aheadD7), assistant("a2")]);
    renderHook(() => useCourseSessionFile(chat, settings, update, "ctm"));
    await act(async () => {
      await Promise.resolve();
    });
    expect(patchOf(update, settings)).toEqual({
      courseLessonSessions: { ctm: { day: "2026-12-15", lessons: { D6: d6, D7: d6 } } },
    });
  });

  it("does not overwrite an ahead lesson that already has its own session today", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 11, 15, 9));
    const d6 = "/home/sessions/d6.jsonl";
    const d7 = "/home/sessions/d7.jsonl";
    const settings: DesktopSettings = {
      ...DEFAULT_DESKTOP_SETTINGS,
      courseSessions: { ctm: d6 },
      courseLessonSessions: { ctm: { day: "2026-12-15", lessons: { D6: d6, D7: d7 } } },
    };
    const update = vi.fn<(patch: SettingsPatch) => void>();
    const chat = controller(d6, [user(openedD6), assistant("a1"), user(aheadD7), assistant("a2")]);
    renderHook(() => useCourseSessionFile(chat, settings, update, "ctm"));
    await act(async () => {
      await Promise.resolve();
    });
    expect(update).not.toHaveBeenCalled();
  });

  it.each(["d7", "d8"])("keeps D7's own session when switching from %s back to the D6 session that went ahead to D7", async (from) => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 11, 15, 9));
    const lessons = { D6: "/home/sessions/d6.jsonl", D7: "/home/sessions/d7.jsonl", D8: "/home/sessions/d8.jsonl" };
    const settings: DesktopSettings = {
      ...DEFAULT_DESKTOP_SETTINGS,
      courseSessions: { ctm: lessons.D6 },
      courseLessonSessions: { ctm: { day: "2026-12-15", lessons } },
    };
    const update = vi.fn<(patch: SettingsPatch) => void>();
    const chat = controller(`/home/sessions/${from}.jsonl`, [assistant("a0")]);
    const { rerender } = renderHook(() => useCourseSessionFile(chat, settings, update, "ctm"));
    chat.sessionFile = lessons.D6;
    chat.messages = [user(openedD6), assistant("a1"), user(aheadD7), assistant("a2")];
    rerender();
    await act(async () => {
      await Promise.resolve();
    });
    expect(update).not.toHaveBeenCalled();
  });

  it("leaves today's records alone when an earlier day's session opens", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 11, 15, 9));
    const todayFile = stampFor("2026-12-15");
    const oldFile = stampFor("2026-12-10");
    const settings: DesktopSettings = {
      ...DEFAULT_DESKTOP_SETTINGS,
      courseSessions: { ctm: todayFile },
      courseLessonSessions: { ctm: { day: "2026-12-15", lessons: { D6: todayFile } } },
    };
    const update = vi.fn<(patch: SettingsPatch) => void>();
    const chat = controller(todayFile, [assistant("a1")]);
    const { rerender } = renderHook(() => useCourseSessionFile(chat, settings, update, "ctm"));
    chat.sessionFile = oldFile;
    chat.messages = [user(openedD6), assistant("a1"), user(aheadD7), assistant("a2")];
    chat.preface = openedD6;
    rerender();
    await act(async () => {
      await Promise.resolve();
    });
    expect(update).not.toHaveBeenCalled();
  });
});
