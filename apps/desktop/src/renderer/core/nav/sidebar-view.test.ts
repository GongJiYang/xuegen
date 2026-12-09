// sidebarView：标签与今日课程合并成侧栏的课程列表，顺序保持输入顺序。
import { describe, expect, it, vi } from "vitest";
import type { OpenCourseRow } from "../board/open-courses.js";
import type { SessionsView, SessionTabsView } from "../../skins/contract.js";
import { sidebarView } from "./sidebar-view.js";

function sessionsWith(courses: OpenCourseRow[], onOpenCourse?: (slug: string) => void): SessionsView {
  return {
    open: false,
    onOpenChange: vi.fn(),
    status: "ready",
    groups: [],
    onPick: vi.fn(),
    onNew: vi.fn(),
    courses,
    ...(onOpenCourse === undefined ? {} : { onOpenCourse }),
  };
}

const tabs: SessionTabsView = {
  items: [
    { key: "control", label: "总控", active: true, busy: false },
    { key: "course:epp", label: "EPP", active: false, busy: true },
    { key: "other:x", label: "其他", active: false, busy: false },
  ],
  onPick: vi.fn(),
};

const courses: OpenCourseRow[] = [
  { slug: "epp", label: "EPP", sub: null, topic: null, tomorrow: null, group: "cycle" },
  { slug: "ctm", label: "CTM", sub: null, topic: null, tomorrow: null, group: "cycle" },
  { slug: "c", label: "C", sub: null, topic: null, tomorrow: null, group: "other" },
];

describe("sidebarView", () => {
  it("先列标签（除总控），再补没有标签的 cycle 课程", () => {
    const onOpenCourse = vi.fn();
    const view = sidebarView(tabs, sessionsWith(courses, onOpenCourse));

    expect(view.todayActive).toBe(true);
    expect(view.onToday).not.toBeNull();
    expect(view.courses.map((course) => course.key)).toEqual(["course:epp", "other:x", "open:ctm"]);
    expect(view.courses[0]?.busy).toBe(true);
    expect(view.courses[2]).toMatchObject({ label: "CTM", active: false, busy: false });

    view.courses[2]?.open();
    expect(onOpenCourse).toHaveBeenCalledWith("ctm");
    view.courses[0]?.open();
    expect(tabs.onPick).toHaveBeenCalledWith("course:epp");
  });

  it("没有标签时只有 open 行，onToday 为 null", () => {
    const view = sidebarView(null, sessionsWith(courses, vi.fn()));
    expect(view.todayActive).toBe(false);
    expect(view.onToday).toBeNull();
    expect(view.courses.map((course) => course.key)).toEqual(["open:epp", "open:ctm"]);
  });

  it("没有 onOpenCourse 时不补 open 行", () => {
    const view = sidebarView(tabs, sessionsWith(courses));
    expect(view.courses.map((course) => course.key)).toEqual(["course:epp", "other:x"]);
  });
});

describe("sidebarView 总控待答 (#196)", () => {
  it("今天总控会话在 pending 里时 controlWaiting", () => {
    const sessions: SessionsView = {
      ...sessionsWith([]),
      groups: [
        {
          date: "2026-11-17",
          label: "今天",
          rows: [
            {
              file: "ctrl.json",
              time: "09:00",
              kind: "control" as const,
              slug: null,
              tag: "总控",
              title: "今日简报",
              count: 1,
              question: null,
              current: false,
            },
          ],
        },
      ],
    };
    expect(sidebarView(tabs, sessions, { "ctrl.json": "还继续吗？" }).controlWaiting).toBe(true);
    expect(sidebarView(tabs, sessions).controlWaiting).toBe(false);
  });

  it("新总控会话还没进会话列表，但 controlFiles 里有它时也亮", () => {
    const sessions: SessionsView = {
      ...sessionsWith([]),
      controlFiles: ["/sessions/new-control.jsonl"],
    };
    const pending = { "/sessions/new-control.jsonl": "今晚先复习离散还是 CTM？" };
    expect(sidebarView(tabs, sessions, pending).controlWaiting).toBe(true);
    expect(sidebarView(tabs, sessions).controlWaiting).toBe(false);
  });

  it("pending 里是别的会话（不在 controlFiles）时不亮", () => {
    const sessions: SessionsView = {
      ...sessionsWith([]),
      controlFiles: ["/sessions/control.jsonl"],
    };
    expect(sidebarView(tabs, sessions, { "/sessions/course.jsonl": "先复习离散？" }).controlWaiting).toBe(false);
  });
});
