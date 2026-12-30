import { useEffect } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, render } from "@testing-library/react";
import { DEFAULT_DESKTOP_SETTINGS } from "@shared/protocol.js";
import type { ChatController } from "../chat/useChat.js";
import type { SessionTabsView } from "../../skins/contract.js";
import type { ControlSession } from "./use-control-session.js";
import type { CycleResource } from "./use-cycle.js";
import type { SessionListController } from "./use-session-list.js";
import { setTodayOverride } from "../today.js";
import { useSessionTabs } from "./use-session-tabs.js";

let captured: SessionTabsView | null = null;

function Harness({
  controller,
  openCourseTab,
  cycleId = "C1",
  openControl = vi.fn(),
}: {
  controller: ChatController;
  openCourseTab: (slug: string) => void;
  cycleId?: string | null;
  openControl?: () => void;
}) {
  const tabs = useSessionTabs({
    controller,
    settings: {
      ...DEFAULT_DESKTOP_SETTINGS,
      courseSessions: { ctm: "/sessions/ctm.jsonl" },
      courseStartedOn: { ctm: "2026-11-13" },
    },
    control: { isControl: false, openControl } as unknown as ControlSession,
    cycle: {
      today: { state: { status: "loading" } },
      month: { state: { status: "loading" } },
    } as unknown as CycleResource,
    cycleId,
    sessionList: {
      view: { groups: [] },
      requestOpen: vi.fn(),
    } as unknown as SessionListController,
    courseTitles: { ctm: "CTM 7 周" },
    currentTitle: null,
    setActiveCourse: vi.fn(),
    openCourseTab,
  });
  useEffect(() => {
    captured = tabs;
  });
  return null;
}

afterEach(() => {
  captured = null;
  setTodayOverride(null);
  vi.restoreAllMocks();
});

describe("useSessionTabs", () => {
  it("course tab pick goes through openCourseTab, not straight to openSession", () => {
    setTodayOverride("2026-11-13");
    const openCourseTab = vi.fn();
    const controller = {
      sessionFile: "/sessions/control.jsonl",
      streaming: false,
      guardSwitch: vi.fn((run: () => void) => run()),
      openSession: vi.fn(),
    } as unknown as ChatController;
    render(<Harness controller={controller} openCourseTab={openCourseTab} />);

    act(() => {
      captured?.onPick("course:ctm");
    });

    expect(openCourseTab).toHaveBeenCalledWith("ctm");
    expect(controller.openSession).not.toHaveBeenCalled();
    expect(controller.guardSwitch).not.toHaveBeenCalled();
  });

  it("没有周期也返回总控标签，点总控会打开总控", () => {
    setTodayOverride("2026-11-13");
    const openControl = vi.fn();
    const controller = {
      sessionFile: "/sessions/control.jsonl",
      streaming: false,
      guardSwitch: vi.fn((run: () => void) => run()),
      openSession: vi.fn(),
    } as unknown as ChatController;
    render(
      <Harness controller={controller} openCourseTab={vi.fn()} cycleId={null} openControl={openControl} />,
    );

    expect(captured).not.toBeNull();
    expect(captured?.items[0]).toMatchObject({ key: "control", label: "总控" });
    expect(captured?.items.map((item) => item.key)).toContain("course:ctm");

    act(() => {
      captured?.onPick("control");
    });

    expect(openControl).toHaveBeenCalledTimes(1);
  });
});
