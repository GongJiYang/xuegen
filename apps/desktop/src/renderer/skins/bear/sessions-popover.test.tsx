/**
 * The 「＋」 popover's 开一门课 section (batch-v3-f, 11-15): the courses to open
 * sit above the session list; the ones outside today's cycle hide behind
 * 「其他课程 N 门」.
 */

import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { SessionsView } from "../contract.js";
import { strings } from "../../core/strings.js";
import { SessionsButton } from "./sessions-popover.js";
import { StudyRouteContext, type StudyRouteView } from "./study-route.js";

afterEach(cleanup);

function sessions(overrides: Partial<SessionsView> = {}): SessionsView {
  return {
    open: true,
    onOpenChange: vi.fn(),
    status: "ready",
    groups: [],
    onPick: vi.fn(),
    onNew: vi.fn(),
    courses: [
      { slug: "epp", label: "离散", sub: "今天 D5", topic: null, tomorrow: null, group: "cycle" },
      { slug: "c", label: "导读课 · C 语言", sub: "D1 · 原排 11-11", topic: null, tomorrow: null, group: "cycle" },
      { slug: "mech", label: "机械可解释性", sub: null, topic: null, tomorrow: null, group: "other" },
      { slug: "algo", label: "算法", sub: null, topic: null, tomorrow: null, group: "other" },
    ],
    onOpenCourse: vi.fn(),
    ...overrides,
  };
}

describe("Bear 「＋」 popover — 开一门课", () => {
  it("lists the cycle's courses with their lesson line above the session list", () => {
    render(<SessionsButton sessions={sessions()} control={null} title={null} plus />);

    expect(screen.getByText("学一门课")).toBeTruthy();
    expect(screen.getByText("离散")).toBeTruthy();
    expect(screen.getByText("导读课 · C 语言")).toBeTruthy();
    expect(screen.getByText("今天 D5")).toBeTruthy();
    expect(screen.getByText("D1 · 原排 11-11")).toBeTruthy();
    // The 开一门课 block comes before 还没有会话。
    const heading = screen.getByText("学一门课");
    const none = screen.getByText(strings.sessions.none);
    expect(heading.compareDocumentPosition(none) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("folds the other courses behind 其他课程 N 门 until it is opened", () => {
    render(<SessionsButton sessions={sessions()} control={null} title={null} plus />);

    expect(screen.queryByText("机械可解释性")).toBeNull();
    const more = screen.getByRole("button", { name: new RegExp(strings.sessions.otherCourses(2)) });
    expect(more.getAttribute("aria-expanded")).toBe("false");

    fireEvent.click(more);
    expect(more.getAttribute("aria-expanded")).toBe("true");
    expect(screen.getByText("机械可解释性")).toBeTruthy();
    expect(screen.getByText("算法")).toBeTruthy();
  });

  it("opens the course's today session when a row is picked", () => {
    const view = sessions();
    render(<SessionsButton sessions={view} control={null} title={null} plus />);

    fireEvent.click(screen.getByText("离散"));
    expect(view.onOpenCourse).toHaveBeenCalledTimes(1);
    expect(view.onOpenCourse).toHaveBeenCalledWith("epp");
  });

  it("tries studyRoute.study first and falls back to onOpenCourse only when it returns false", () => {
    const view = sessions();
    const study = vi.fn(() => true);
    const route = {
      pending: null,
      consume: vi.fn(),
      study,
      openCanvas: vi.fn(() => false),
      routeOf: vi.fn(),
      labelOf: vi.fn((_slug: string, _lesson: string | undefined, original: string) => original),
    } as StudyRouteView;
    render(
      <StudyRouteContext.Provider value={route}>
        <SessionsButton sessions={view} control={null} title={null} plus />
      </StudyRouteContext.Provider>,
    );
    fireEvent.click(screen.getByText("离散"));
    expect(study).toHaveBeenCalledWith("epp");
    expect(view.onOpenCourse).not.toHaveBeenCalled();

    study.mockReturnValueOnce(false);
    fireEvent.click(screen.getByText("离散"));
    expect(view.onOpenCourse).toHaveBeenCalledWith("epp");
  });

  it("shows no 开一门课 heading without rows", () => {
    const view = sessions();
    delete view.courses;
    render(<SessionsButton sessions={view} control={null} title={null} plus />);
    expect(screen.queryByText("学一门课")).toBeNull();
  });
});

describe("其他位置的会话", () => {
  const row = {
    file: "/s/p/b.jsonl",
    time: "12:00",
    kind: "free" as const,
    slug: null,
    tag: "自由",
    title: "问",
    question: null,
    count: 5,
    current: false,
  };
  const others = {
    count: 8,
    groups: [{ date: "2026-11-04", label: "11-04 周三", rows: [row] }],
    places: { [row.file]: "pi-learning" },
  };

  it("folds the other folders behind a toggle until it is opened", () => {
    const view = sessions({ others });
    render(<SessionsButton sessions={view} control={null} title={null} plus />);

    const toggle = screen.getByRole("button", { name: /其他位置的会话 · 8 个/ });
    expect(toggle.textContent).toBe("其他位置的会话 · 8 个 ▸");
    expect(toggle.getAttribute("aria-expanded")).toBe("false");
    expect(screen.queryByText("11-04 周三")).toBeNull();

    fireEvent.click(toggle);
    expect(toggle.getAttribute("aria-expanded")).toBe("true");
    expect(toggle.textContent?.endsWith("▾")).toBe(true);
    expect(screen.getByText("11-04 周三")).toBeTruthy();
    expect(screen.getByText("5 条 · pi-learning")).toBeTruthy();

    fireEvent.click(screen.getByText("问"));
    expect(view.onPick).toHaveBeenCalledTimes(1);
    expect(view.onPick).toHaveBeenCalledWith(row.file);
  });

  it("shows no toggle without others or when they are empty", () => {
    render(<SessionsButton sessions={sessions()} control={null} title={null} plus />);
    expect(screen.queryByText(/其他位置的会话/)).toBeNull();

    cleanup();
    render(
      <SessionsButton sessions={sessions({ others: { count: 0, groups: [], places: {} } })} control={null} title={null} plus />,
    );
    expect(screen.queryByText(/其他位置的会话/)).toBeNull();
  });

  it("hides the toggle while the list is loading", () => {
    render(<SessionsButton sessions={sessions({ status: "loading", others })} control={null} title={null} plus />);
    expect(screen.queryByText(/其他位置的会话/)).toBeNull();
  });
});
