/**
 * The session list's pick goes through the chat controller's switch guard
 * (batch-switch-guard, 11-12): while an answer streams, choosing a transcript
 * must not call `openSession` until the guard releases it.
 */

import { useEffect } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, render, waitFor } from "@testing-library/react";
import { DEFAULT_DESKTOP_SETTINGS, type DesktopSettings } from "@shared/protocol.js";
import { withActionMarker } from "../chat/action-marker.js";
import type { ChatController } from "../chat/useChat.js";
import type { CycleResource } from "./use-cycle.js";
import type { CoursesResource } from "./use-courses.js";
import * as client from "../client.js";
import { useSessionList, type SessionListController } from "./use-session-list.js";
import { setTodayOverride } from "../today.js";

let captured: SessionListController | null = null;

function Harness({
  controller,
  settings = DEFAULT_DESKTOP_SETTINGS,
  setActiveCourse = vi.fn(),
}: {
  controller: ChatController;
  settings?: DesktopSettings;
  setActiveCourse?: (slug: string | null) => void;
}) {
  const list = useSessionList(
    controller,
    settings,
    setActiveCourse,
    {
      month: { state: { status: "loading" } },
      today: { state: { status: "loading" } },
      tomorrow: { state: { status: "loading" } },
    } as unknown as CycleResource,
    { state: { status: "ready", value: [] } } as unknown as CoursesResource,
    vi.fn(),
    vi.fn(),
  );
  useEffect(() => {
    captured = list;
  });
  return null;
}

function fakeController(guardSwitch: (run: () => void) => void) {
  return {
    sessionFile: "/sessions/current.jsonl",
    streaming: false,
    openedHistory: () => [],
    openSession: vi.fn().mockResolvedValue("/sessions/current.jsonl"),
    guardSwitch: vi.fn(guardSwitch),
  } as unknown as ChatController & {
    streaming: boolean;
    openSession: ReturnType<typeof vi.fn>;
    guardSwitch: ReturnType<typeof vi.fn>;
  };
}

afterEach(() => {
  captured = null;
  setTodayOverride(null);
  vi.restoreAllMocks();
});

describe("useSessionList — session-switch guard", () => {
  it("onPick goes through guardSwitch, not straight to openSession", () => {
    vi.spyOn(client, "data").mockResolvedValue({ ok: true, data: [] });
    const held: (() => void)[] = [];
    const controller = fakeController((run) => {
      held.push(run);
    });
    render(<Harness controller={controller} />);

    act(() => {
      captured?.view.onPick("/sessions/picked.jsonl");
    });

    expect(controller.guardSwitch).toHaveBeenCalledTimes(1);
    expect(controller.openSession).not.toHaveBeenCalled();

    act(() => held[0]?.());
    // An unknown row opens with the free role, never a guessed one.
    expect(controller.openSession).toHaveBeenCalledWith("/sessions/picked.jsonl", { kind: "free" });
  });
});

describe("useSessionList — refetch after an answer ends", () => {
  it("refetches the session list when an answer stops streaming", async () => {
    const data = vi.spyOn(client, "data").mockResolvedValue({ ok: true, data: [] });
    const controller = fakeController((run) => run());
    controller.streaming = true;
    const { rerender } = render(<Harness controller={controller} />);
    await waitFor(() =>
      expect(data).toHaveBeenCalledWith({ kind: "sessions.list", current: "/sessions/current.jsonl" }),
    );
    data.mockClear();

    controller.streaming = false;
    rerender(<Harness controller={controller} />);
    await waitFor(() =>
      expect(data).toHaveBeenCalledWith({ kind: "sessions.list", current: "/sessions/current.jsonl" }),
    );
  });

  it("does not refetch while streaming stays false", async () => {
    const data = vi.spyOn(client, "data").mockResolvedValue({ ok: true, data: [] });
    const controller = fakeController((run) => run());
    const { rerender } = render(<Harness controller={controller} />);
    await waitFor(() =>
      expect(data).toHaveBeenCalledWith({ kind: "sessions.list", current: "/sessions/current.jsonl" }),
    );
    rerender(<Harness controller={controller} />);
    await act(async () => {
      await Promise.resolve();
    });
    const listCalls = data.mock.calls.filter(([message]) => message.kind === "sessions.list");
    expect(listCalls).toHaveLength(1);
  });
});

describe("useSessionList — opening an older course session", () => {
  function stampFor(localDay: string, hour = 12): string {
    const [year, month, day] = localDay.split("-").map(Number);
    const iso = new Date(year ?? 2000, (month ?? 1) - 1, day ?? 1, hour, 0, 0).toISOString();
    return `/sessions/${iso.replace(/[:.]/g, "-")}_abc.jsonl`;
  }

  it("does not make an old session today's course state, and picking today's row opens today's file", async () => {
    setTodayOverride("2026-12-15");
    const todayFile = stampFor("2026-12-15");
    const oldFile = stampFor("2026-12-10");
    const firstUser = withActionMarker("开始今天的 CTM", "open", { slug: "ctm", title: "CTM" });
    const metas = [
      {
        file: todayFile,
        startedAt: new Date(2026, 11, 15, 12).getTime(),
        firstUser,
        pin: "CTM D6",
        count: 2,
      },
      {
        file: oldFile,
        startedAt: new Date(2026, 11, 10, 12).getTime(),
        firstUser,
        pin: "CTM D5",
        count: 4,
      },
    ];
    vi.spyOn(client, "data").mockImplementation((request: { kind: string }) => {
      if (request.kind === "sessions.list") return Promise.resolve({ ok: true, data: metas } as never);
      if (request.kind === "cycle.month") {
        return Promise.resolve({ ok: true, data: { lessons: {}, names: {} } } as never);
      }
      return Promise.resolve({ ok: true, data: [] } as never);
    });
    const settings: DesktopSettings = {
      ...DEFAULT_DESKTOP_SETTINGS,
      courseSessions: { ctm: todayFile },
      courseStartedOn: { ctm: "2026-12-15" },
    };
    const controller = fakeController((run) => run());
    const setActiveCourse = vi.fn();
    render(<Harness controller={controller} settings={settings} setActiveCourse={setActiveCourse} />);
    await waitFor(() => {
      const rows = captured?.view.groups.flatMap((group) => group.rows) ?? [];
      expect(rows.map((row) => row.file)).toEqual([todayFile, oldFile]);
    });

    act(() => {
      captured?.view.onPick(oldFile);
    });
    expect(setActiveCourse).toHaveBeenCalledWith(null);
    expect(controller.openSession).toHaveBeenCalledWith(oldFile, { kind: "course", slug: "ctm" });

    setActiveCourse.mockClear();
    controller.openSession.mockClear();
    act(() => {
      captured?.view.onPick(todayFile);
    });
    expect(setActiveCourse).toHaveBeenCalledWith("ctm");
    expect(controller.openSession).toHaveBeenCalledWith(todayFile, { kind: "course", slug: "ctm" });
  });
});
