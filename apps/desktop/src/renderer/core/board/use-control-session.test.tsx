import { useEffect, useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, render, waitFor } from "@testing-library/react";
import { DEFAULT_DESKTOP_SETTINGS, type DesktopSettings } from "@shared/protocol.js";
import type { ChatController } from "../chat/useChat.js";
import * as client from "../client.js";
import { splitActionMarker } from "../chat/action-marker.js";
import { strings } from "../strings.js";
import type { SettingsPatch } from "../settings/use-settings.js";
import {
  PAST_CONTROL_KEEP,
  controlCycleOf,
  isControlSession,
  useControlSession,
  type ControlSession,
} from "./use-control-session.js";

describe("isControlSession", () => {
  const settings = { controlSessions: { C1: "/sessions/c1.jsonl" } };

  it("is true only for the cycle's own 总控 session file", () => {
    expect(isControlSession(settings, "C1", "/sessions/c1.jsonl")).toBe(true);
    expect(isControlSession(settings, "C1", "/sessions/course.jsonl")).toBe(false);
  });

  it("is false outside a cycle or before any session is open", () => {
    expect(isControlSession(settings, null, "/sessions/c1.jsonl")).toBe(false);
    expect(isControlSession(settings, "C1", null)).toBe(false);
    expect(isControlSession(settings, "C2", "/sessions/c1.jsonl")).toBe(false);
  });

  it("is false for a past-control entry, even when named by its key", () => {
    const withPast = {
      controlSessions: { C1: "/sessions/c1.jsonl", "past-control:/sessions/old.jsonl": "/sessions/old.jsonl" },
    };
    expect(isControlSession(withPast, "past-control:/sessions/old.jsonl", "/sessions/old.jsonl")).toBe(false);
  });
});

describe("controlCycleOf", () => {
  it("returns the cycle whose current 总控 session it is", () => {
    const settings = { controlSessions: { C1: "/sessions/c1.jsonl" } };
    expect(controlCycleOf(settings, "/sessions/c1.jsonl")).toBe("C1");
  });

  it("skips past-control entries so an old 总控 file is not read as a cycle", () => {
    const settings = {
      controlSessions: { C1: "/sessions/c1.jsonl", "past-control:/sessions/old.jsonl": "/sessions/old.jsonl" },
    };
    expect(controlCycleOf(settings, "/sessions/old.jsonl")).toBeNull();
  });
});

function fakeController(overrides: Partial<ChatController> = {}) {
  return {
    sessionFile: null,
    streaming: false,
    messages: [],
    // Everything here reads `messages`, never the just-arrived history.
    openedHistory: () => [],
    sendCommand: vi.fn(),
    setPreface: vi.fn(),
    disabled: false,
    openSession: vi.fn((file: string | null) => Promise.resolve(file ?? "/sessions/new.jsonl")),
    // The guard passes the switch straight through unless a test replaces it.
    guardSwitch: vi.fn((run: () => void) => run()),
    ...overrides,
  } as unknown as ChatController & {
    sendCommand: ReturnType<typeof vi.fn>;
    setPreface: ReturnType<typeof vi.fn>;
    openSession: ReturnType<typeof vi.fn>;
    guardSwitch: ReturnType<typeof vi.fn>;
  };
}

let captured: ControlSession | null = null;

function Harness({
  controller,
  settings = DEFAULT_DESKTOP_SETTINGS,
  cycleId,
  ready,
  cycleLoading = false,
  update = vi.fn(),
  handoff = async () => null,
}: {
  controller: ChatController;
  settings?: DesktopSettings;
  cycleId: string | null;
  ready: boolean;
  cycleLoading?: boolean;
  update?: (patch: SettingsPatch) => void;
  handoff?: () => Promise<string | null>;
}) {
  const control = useControlSession(controller, settings, update, cycleId, vi.fn(), vi.fn(), ready, cycleLoading, handoff);
  useEffect(() => {
    captured = control;
  });
  return null;
}

afterEach(() => {
  captured = null;
  vi.restoreAllMocks();
});

function appliedPatch(
  call: unknown,
  base: DesktopSettings,
): Partial<DesktopSettings> {
  return typeof call === "function" ? (call as (current: DesktopSettings) => Partial<DesktopSettings>)(base) : (call as Partial<DesktopSettings>);
}

describe("useControlSession", () => {
  it("jumps to the 总控 session once ready, exactly once, sending nothing", async () => {
    const controller = fakeController();
    const { rerender } = render(<Harness controller={controller} cycleId="C1" ready={false} />);
    await act(async () => {});
    expect(controller.openSession).not.toHaveBeenCalled();

    rerender(<Harness controller={controller} cycleId="C1" ready />);
    await act(async () => {});
    expect(controller.openSession).toHaveBeenCalledTimes(1);
    expect(controller.openSession).toHaveBeenCalledWith(null, { kind: "control" });
    // The auto-open never sends a message.
    expect(controller.sendCommand).not.toHaveBeenCalled();

    rerender(<Harness controller={controller} cycleId="C1" ready />);
    await act(async () => {});
    expect(controller.openSession).toHaveBeenCalledTimes(1);
  });

  it("jumps over a restored session, course session or not", async () => {
    const restored = fakeController({ messages: [{ id: "m1" } as ChatController["messages"][number]] });
    render(<Harness controller={restored} cycleId="C1" ready />);
    await act(async () => {});
    expect(restored.openSession).toHaveBeenCalledTimes(1);

    const onCourse = fakeController();
    render(<Harness controller={onCourse} cycleId="C1" ready />);
    await act(async () => {});
    expect(onCourse.openSession).toHaveBeenCalledTimes(1);
  });

  it("a restored 总控 session counts as 总控 while the cycle data is still loading", () => {
    const settings: DesktopSettings = {
      ...DEFAULT_DESKTOP_SETTINGS,
      controlSessions: { C1: "/sessions/c1.jsonl" },
    };
    const controller = fakeController({ sessionFile: "/sessions/c1.jsonl" });
    const { rerender } = render(<Harness controller={controller} settings={settings} cycleId={null} ready={false} />);
    expect(captured?.isControl).toBe(false);
    rerender(<Harness controller={controller} settings={settings} cycleId={null} ready={false} cycleLoading />);
    expect([captured?.isControl, captured?.cycle]).toEqual([true, "C1"]);
    const course = fakeController({ sessionFile: "/sessions/course.jsonl" });
    rerender(<Harness controller={course} settings={settings} cycleId={null} ready={false} cycleLoading />);
    expect([captured?.isControl, captured?.cycle]).toEqual([false, null]);
  });

  it("askBrief sends the brief prompt folded as 今日简报", () => {
    const settings: DesktopSettings = {
      ...DEFAULT_DESKTOP_SETTINGS,
      controlSessions: { C1: "/sessions/c1.jsonl" },
    };
    const controller = fakeController({ sessionFile: "/sessions/c1.jsonl" });
    render(<Harness controller={controller} settings={settings} cycleId="C1" ready />);
    act(() => captured?.askBrief());
    const sent = splitActionMarker(controller.sendCommand.mock.calls[0]?.[0] ?? "");
    expect(sent.action).toBe("brief");
    expect(sent.body).toBe(strings.control.briefPrompt);
  });
});

describe("useControlSession — sendInControl", () => {
  it("sends straight through when the 总控 session is already open", () => {
    const settings: DesktopSettings = {
      ...DEFAULT_DESKTOP_SETTINGS,
      controlSessions: { C1: "/sessions/c1.jsonl" },
    };
    const controller = fakeController({ sessionFile: "/sessions/c1.jsonl" });
    render(<Harness controller={controller} settings={settings} cycleId="C1" ready={false} />);
    act(() => captured?.sendInControl("x"));
    expect(controller.sendCommand).toHaveBeenCalledWith("x");
    expect(controller.openSession).not.toHaveBeenCalled();
  });

  it("does not switch sessions when sending is disabled", async () => {
    const settings: DesktopSettings = {
      ...DEFAULT_DESKTOP_SETTINGS,
      controlSessions: { C1: "/sessions/c1.jsonl" },
    };
    const controller = fakeController({ sessionFile: "/sessions/course.jsonl", disabled: true });
    render(<Harness controller={controller} settings={settings} cycleId="C1" ready={false} />);
    await act(async () => {
      captured?.sendInControl("x");
    });
    expect(controller.openSession).not.toHaveBeenCalled();
    expect(controller.sendCommand).not.toHaveBeenCalled();
  });

  it("opens the 总控 session first when another session is open", async () => {
    const settings: DesktopSettings = {
      ...DEFAULT_DESKTOP_SETTINGS,
      controlSessions: { C1: "/sessions/c1.jsonl" },
    };
    const controller = fakeController({ sessionFile: "/sessions/course.jsonl" });
    render(<Harness controller={controller} settings={settings} cycleId="C1" ready={false} />);

    await act(async () => {
      captured?.sendInControl("x");
    });

    expect(controller.openSession).toHaveBeenCalledWith("/sessions/c1.jsonl", { kind: "control" });
    expect(controller.sendCommand).toHaveBeenCalledWith("x");
  });

  it("stages the day's handoff as the preface before sending on a stale 总控", async () => {
    const stale = `${new Date(Date.now() - 2 * 86_400_000).toISOString().replace(/[:.]/g, "-")}_x.jsonl`;
    const settings: DesktopSettings = {
      ...DEFAULT_DESKTOP_SETTINGS,
      controlSessions: { C1: stale },
    };
    const controller = fakeController();
    const handoff = vi.fn(async () => "昨天改了计划");
    render(
      <Harness
        controller={controller}
        settings={settings}
        cycleId="C1"
        ready={false}
        handoff={handoff}
      />,
    );

    await act(async () => {
      captured?.sendInControl("x");
    });

    expect(controller.setPreface).toHaveBeenCalledTimes(1);
    const staged = splitActionMarker(controller.setPreface.mock.calls[0]?.[0] ?? "");
    expect(staged.action).toBe("handoff");
    expect(controller.sendCommand).toHaveBeenCalledWith("x");
  });
});

describe("useControlSession — session-switch guard", () => {
  it("openControl goes through guardSwitch, not straight to openSession", () => {
    const held: (() => void)[] = [];
    const controller = fakeController({
      guardSwitch: vi.fn((run: () => void) => {
        held.push(run);
      }),
    });
    render(<Harness controller={controller} cycleId="C1" ready={false} />);

    act(() => captured?.openControl());

    expect(controller.openSession).not.toHaveBeenCalled();
    expect(held).toHaveLength(1);

    act(() => held[0]?.());
    expect(controller.openSession).toHaveBeenCalledWith(null, { kind: "control" });
  });

  it("askBrief on another session goes through guardSwitch too", () => {
    const held: (() => void)[] = [];
    const controller = fakeController({
      guardSwitch: vi.fn((run: () => void) => {
        held.push(run);
      }),
    });
    render(<Harness controller={controller} cycleId="C1" ready={false} />);

    act(() => captured?.askBrief());

    expect(controller.openSession).not.toHaveBeenCalled();
    expect(controller.sendCommand).not.toHaveBeenCalled();
    expect(held).toHaveLength(1);
  });
});

describe("useControlSession — 每天一个总控会话", () => {
  /** A session file whose study day is `offsetDays` from now (local study day). */
  function fileAt(offsetDays: number): string {
    return `${new Date(Date.now() + offsetDays * 86_400_000).toISOString().replace(/[:.]/g, "-")}_x.jsonl`;
  }

  it("昨天的总控会话过期：新开一个、写回 settings、先发交接", async () => {
    const stale = fileAt(-2);
    const settings: DesktopSettings = {
      ...DEFAULT_DESKTOP_SETTINGS,
      controlSessions: { C1: stale },
    };
    const controller = fakeController({
      openSession: vi.fn((file: string | null) => Promise.resolve(file ?? "/sessions/new.jsonl")),
    });
    const update = vi.fn();
    const handoff = vi.fn(async () => "昨天改了计划");
    render(
      <Harness
        controller={controller}
        settings={settings}
        cycleId="C1"
        ready={false}
        update={update}
        handoff={handoff}
      />,
    );

    await act(async () => {
      captured?.openControl();
    });

    expect(controller.openSession).toHaveBeenCalledWith(null, { kind: "control" });
    expect(appliedPatch(update.mock.calls[0]?.[0], settings)).toEqual({
      controlSessions: {
        C1: "/sessions/new.jsonl",
        [`past-control:${stale}`]: stale,
      },
    });
    expect(handoff).toHaveBeenCalledTimes(1);
    expect(controller.sendCommand).not.toHaveBeenCalled();
    expect(controller.setPreface).toHaveBeenCalledTimes(1);
    const staged = splitActionMarker(controller.setPreface.mock.calls[0]?.[0] ?? "");
    expect(staged.action).toBe("handoff");
    expect(staged.body).toBe(strings.control.handoffPrompt("昨天改了计划"));
  });

  it("stages the handoff for the 总控 file even after switching to a course session", async () => {
    const stale = fileAt(-2);
    const settings: DesktopSettings = {
      ...DEFAULT_DESKTOP_SETTINGS,
      controlSessions: { C1: stale },
    };
    const controlFile = "/sessions/new.jsonl";
    const courseFile = "/sessions/course.jsonl";
    let currentSession: string | null = stale;
    let preface: string | null = null;
    let resolveHandoff: (text: string | null) => void = () => undefined;
    const handoff = vi.fn(
      () =>
        new Promise<string | null>((resolve) => {
          resolveHandoff = resolve;
        }),
    );
    const delivered: string[] = [];
    const send = vi.fn((text: string) => {
      delivered.push(preface === null ? text : `${preface}\n${text}`);
    });
    const controller = fakeController({
      openSession: vi.fn((file: string | null) => {
        const opened = file ?? controlFile;
        currentSession = opened;
        return Promise.resolve(opened);
      }),
      setPreface: vi.fn((text: string | null, forSession?: string | null) => {
        if (text !== null && forSession !== undefined && forSession !== currentSession) return;
        preface = text;
      }),
      send,
    });
    render(
      <Harness
        controller={controller}
        settings={settings}
        cycleId="C1"
        ready={false}
        handoff={handoff}
      />,
    );

    await act(async () => {
      captured?.openControl();
    });
    await waitFor(() => expect(handoff).toHaveBeenCalledTimes(1));

    currentSession = courseFile;
    await act(async () => {
      resolveHandoff("昨天改了计划");
      await Promise.resolve();
    });

    await waitFor(() =>
      expect(controller.setPreface).toHaveBeenCalledWith(expect.stringContaining("昨天改了计划"), controlFile),
    );
    expect(preface).toBeNull();

    act(() => {
      controller.send("第一句话");
    });
    const last = delivered.at(-1) ?? "";
    expect(last).toBe("第一句话");
    expect(last).not.toContain("⟦xuegen:handoff⟧");
  });

  it("askBrief stages yesterday's handoff ahead of the brief", async () => {
    const stale = fileAt(-2);
    const settings: DesktopSettings = {
      ...DEFAULT_DESKTOP_SETTINGS,
      controlSessions: { C1: stale },
    };
    const controller = fakeController();
    const handoff = vi.fn(async () => "昨天改了计划");
    render(
      <Harness
        controller={controller}
        settings={settings}
        cycleId="C1"
        ready={false}
        handoff={handoff}
      />,
    );

    await act(async () => {
      captured?.askBrief();
    });

    const staged = splitActionMarker(controller.setPreface.mock.calls[0]?.[0] ?? "");
    expect(staged.action).toBe("handoff");
    const sent = splitActionMarker(controller.sendCommand.mock.calls[0]?.[0] ?? "");
    expect(sent.action).toBe("brief");
    expect(sent.body).toBe(strings.control.briefPrompt);
  });

  it("替换旧会话时只保留最近 30 个 past-control 条目", async () => {
    const stale = fileAt(-1);
    const past: Record<string, string> = {};
    for (let index = 0; index < PAST_CONTROL_KEEP; index += 1) {
      // Oldest first, so the first file is the one that must fall off.
      const file = fileAt(-(index + 2));
      past[`past-control:${file}`] = file;
    }
    const oldest = fileAt(-(PAST_CONTROL_KEEP + 1));
    const settings: DesktopSettings = {
      ...DEFAULT_DESKTOP_SETTINGS,
      controlSessions: { ...past, C1: stale },
    };
    const controller = fakeController({
      openSession: vi.fn((file: string | null) => Promise.resolve(file ?? "/sessions/new.jsonl")),
    });
    const update = vi.fn();
    render(<Harness controller={controller} settings={settings} cycleId="C1" ready={false} update={update} />);

    await act(async () => {
      captured?.openControl();
    });

    const written = appliedPatch(update.mock.calls[0]?.[0], settings).controlSessions ?? {};
    const remaining = Object.keys(written).filter((key) => key.startsWith("past-control:"));
    expect(remaining).toHaveLength(PAST_CONTROL_KEEP);
    expect(written[`past-control:${oldest}`]).toBeUndefined();
    expect(written[`past-control:${stale}`]).toBe(stale);
  });

  it("记着的总控文件打不开时，新开的会话写回并成为今天的总控，不保留不存在的旧文件", async () => {
    const missing = fileAt(0);
    const opened = "/sessions/new.jsonl";
    const exists = vi.spyOn(client, "data").mockResolvedValue({ ok: true, data: false });
    const controller = fakeController();
    controller.openSession.mockImplementation(() => {
      controller.sessionFile = opened;
      return Promise.resolve(opened);
    });
    let currentSettings: DesktopSettings = {
      ...DEFAULT_DESKTOP_SETTINGS,
      controlSessions: { C1: missing },
    };
    function StateHarness() {
      const [settings, setSettings] = useState<DesktopSettings>(currentSettings);
      const update = (patch: SettingsPatch) => {
        setSettings((current) => {
          const partial = typeof patch === "function" ? patch(current) : patch;
          const next = { ...current, ...partial };
          currentSettings = next;
          return next;
        });
      };
      const control = useControlSession(controller, settings, update, "C1", vi.fn(), vi.fn(), false);
      useEffect(() => {
        captured = control;
      });
      return null;
    }
    render(<StateHarness />);

    await act(async () => {
      captured?.openControl();
    });
    await waitFor(() => expect(captured?.isControl).toBe(true));

    expect(controller.openSession).toHaveBeenCalledWith(missing, { kind: "control" });
    expect(exists).toHaveBeenCalledWith({ kind: "sessions.exists", file: missing });
    expect(currentSettings.controlSessions).toEqual({ C1: opened });
  });

  it("今天的总控会话照旧打开，不发交接", async () => {
    const today = fileAt(0);
    const settings: DesktopSettings = {
      ...DEFAULT_DESKTOP_SETTINGS,
      controlSessions: { C1: today },
    };
    const controller = fakeController();
    const update = vi.fn();
    const handoff = vi.fn(async () => "不该发");
    render(
      <Harness
        controller={controller}
        settings={settings}
        cycleId="C1"
        ready={false}
        update={update}
        handoff={handoff}
      />,
    );

    await act(async () => {
      captured?.openControl();
    });

    expect(controller.openSession).toHaveBeenCalledWith(today, { kind: "control" });
    expect(update).not.toHaveBeenCalled();
    expect(handoff).not.toHaveBeenCalled();
    expect(controller.sendCommand).not.toHaveBeenCalled();
  });
});
