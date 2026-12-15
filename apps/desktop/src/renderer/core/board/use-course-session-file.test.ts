import { afterEach, describe, expect, it, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { DEFAULT_DESKTOP_SETTINGS, type ChatMessage, type DesktopSettings } from "@shared/protocol.js";
import type { ChatController } from "../chat/useChat.js";
import type { SettingsPatch } from "../settings/use-settings.js";
import { useCourseSessionFile } from "./use-course-session-file.js";

function stampFor(localDay: string, hour = 12): string {
  const [year, month, day] = localDay.split("-").map(Number);
  const iso = new Date(year ?? 2000, (month ?? 1) - 1, day ?? 1, hour, 0, 0).toISOString();
  return `/sessions/${iso.replace(/[:.]/g, "-")}_abc.jsonl`;
}

function assistant(id: string): ChatMessage {
  return { id, role: "assistant", markdown: "读完了", streaming: false, toolCalls: [] };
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
});
