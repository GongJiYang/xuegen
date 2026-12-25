import { useEffect } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, waitFor } from "@testing-library/react";
import type { CourseToday, CourseTodayLesson } from "@shared/course-today.js";
import type { SubjectStructure, SubjectStructureChapter } from "@shared/subject-structure.js";
import { structureFixture } from "./structure-fixture.js";
import { lessonView } from "./lesson.js";
import { useStructure } from "./use-structure.js";

const clientMock = vi.hoisted(() => ({ data: vi.fn() }));
vi.mock("../client.js", () => ({ data: clientMock.data }));

let state: ReturnType<typeof useStructure>["state"] | null = null;

function Harness({ subject, lesson }: { subject: string | null; lesson?: string | null }) {
  const current = useStructure(subject, lesson);
  useEffect(() => {
    state = current.state;
  });
  return null;
}

function ctLesson(id: string, date: string, overrides: Partial<CourseTodayLesson> = {}): CourseTodayLesson {
  return {
    id,
    date,
    plannedDate: date,
    kind: "new",
    content: `Ch5：${id}`,
    material: "书",
    doneWhen: "能复述",
    done: false,
    ...overrides,
  };
}

function courseToday(overrides: Partial<CourseToday> = {}): CourseToday {
  return {
    slug: "discrete-math-epp",
    title: "离散数学（Epp, 5th ed）",
    hasSchedule: true,
    archived: false,
    todayLesson: null,
    nextLesson: null,
    defaultLesson: null,
    upcoming: null,
    plannedToday: [],
    overdue: [],
    ...overrides,
  };
}

function d8d9Structure(): SubjectStructure {
  const data = structureFixture();
  data.today = { lesson: "D8", date: "2026-12-23", content: "Ch5 §5.1：数列", plan: [], done: false };
  const ch5: SubjectStructureChapter = {
    label: "Ch5",
    title: "Sequences",
    titleZh: null,
    state: "now",
    sections: [
      {
        label: "§5.1",
        title: "Sequences",
        titleZh: null,
        state: "now",
        lessons: [{ id: "D8", date: "2026-12-23", done: false }],
        plan: [],
        concepts: [],
      },
      {
        label: "§5.2",
        title: "Mathematical Induction",
        titleZh: "数列",
        state: "todo",
        lessons: [{ id: "D9", date: "2026-12-24", done: false }],
        plan: [],
        concepts: [],
      },
      {
        label: "§5.3",
        title: "Recursive Definitions",
        titleZh: "归纳",
        state: "todo",
        lessons: [{ id: "D9", date: "2026-12-24", done: false }],
        plan: [],
        concepts: [],
      },
    ],
  };
  data.chapters[4] = ch5;
  data.chapters.splice(5);
  return data;
}

function serve(structure: SubjectStructure, today: CourseToday[]): void {
  clientMock.data.mockImplementation((request: { kind: string }) =>
    Promise.resolve({ ok: true, data: request.kind === "course.today" ? today : structure }),
  );
}

function ready(): SubjectStructure {
  if (state?.status !== "ready") throw new Error("not ready");
  return state.value;
}

beforeEach(() => {
  state = null;
  clientMock.data.mockReset();
  clientMock.data.mockImplementation((request: { kind: string }) =>
    Promise.resolve({ ok: true, data: request.kind === "course.today" ? [] : structureFixture() }),
  );
});

describe("useStructure", () => {
  it("没有科目时不发请求，保持加载中", async () => {
    render(<Harness subject={null} />);
    await waitFor(() => expect(state?.status).toBe("loading"));
    expect(clientMock.data).not.toHaveBeenCalled();
  });

  it("有科目时按 subject.structure 取数", async () => {
    render(<Harness subject="discrete-math" />);
    await waitFor(() => expect(state?.status).toBe("ready"));
    expect(clientMock.data).toHaveBeenCalledWith({
      kind: "subject.structure",
      subject: "discrete-math",
      today: expect.any(String),
    });
    if (state?.status !== "ready") throw new Error("not ready");
    expect(state.value.subject.title).toBe("离散数学");
  });

  it("失败时状态为 error", async () => {
    clientMock.data.mockResolvedValue({ ok: false, code: "unknown", error: "坏了" });
    render(<Harness subject="discrete-math" />);
    await waitFor(() => expect(state?.status).toBe("error"));
  });

  it("今天没排课、会话讲 D9 时摘要和右栏都是 D9 的小节", async () => {
    serve(d8d9Structure(), [
      courseToday({
        nextLesson: ctLesson("D8", "2026-12-23"),
        upcoming: ctLesson("D9", "2026-12-24"),
        defaultLesson: ctLesson("D8", "2026-12-23"),
      }),
    ]);
    render(<Harness subject="discrete-math" lesson="D9" />);
    await waitFor(() => expect(state?.status).toBe("ready"));
    const view = lessonView(ready());
    expect(view?.summary).toContain("这节课：Ch5 §5.2–5.3 · 2 节");
    expect(view?.summary).not.toContain("今天上完");
    expect(view?.summary).not.toContain("§5.1");
    expect(view?.sections.map((card) => card.label)).toEqual(["§5.2 数列", "§5.3 归纳"]);
  });

  it("同一门课切到 D8 的会话变 §5.1，切回 D9 变回来", async () => {
    serve(d8d9Structure(), [
      courseToday({
        nextLesson: ctLesson("D8", "2026-12-23"),
        upcoming: ctLesson("D9", "2026-12-24"),
        defaultLesson: ctLesson("D8", "2026-12-23"),
      }),
    ]);
    const rendered = render(<Harness subject="discrete-math" lesson="D8" />);
    await waitFor(() => expect(lessonView(ready())?.summary).toContain("§5.1"));
    rendered.rerender(<Harness subject="discrete-math" lesson="D9" />);
    await waitFor(() => expect(lessonView(ready())?.summary).toContain("§5.2–5.3"));
    rendered.rerender(<Harness subject="discrete-math" lesson="D8" />);
    await waitFor(() => expect(lessonView(ready())?.summary).toContain("§5.1"));
  });

  it("D9 学完、D8 没学时看 D9 是「今天上完」，科目页的今天仍是默认那节 D8", async () => {
    const doneStructure = d8d9Structure();
    for (const section of doneStructure.chapters[4]!.sections) {
      if (section.lessons.some((item) => item.id === "D9")) {
        section.state = "done";
        section.lessons = section.lessons.map((item) => ({ ...item, done: true }));
      }
    }
    serve(doneStructure, [
      courseToday({
        nextLesson: ctLesson("D8", "2026-12-23"),
        defaultLesson: ctLesson("D8", "2026-12-23"),
        plannedToday: [ctLesson("D9", "2026-12-25", { done: true })],
      }),
    ]);
    const rendered = render(<Harness subject="discrete-math" lesson="D9" />);
    await waitFor(() => expect(state?.status).toBe("ready"));
    const doneView = lessonView(ready());
    expect(doneView?.summary).toContain("今天上完：Ch5 §5.2–5.3");
    rendered.rerender(<Harness subject="discrete-math" />);
    await waitFor(() => expect(lessonView(ready())?.summary).toContain("§5.1"));
    expect(lessonView(ready())?.summary).not.toContain("今天上完");
  });

  it("课次两边都找不到时不出摘要，走兜底", async () => {
    serve(d8d9Structure(), [
      courseToday({
        nextLesson: ctLesson("D8", "2026-12-23"),
        defaultLesson: ctLesson("D8", "2026-12-23"),
      }),
    ]);
    render(<Harness subject="discrete-math" lesson="D20" />);
    await waitFor(() => expect(state?.status).toBe("ready"));
    expect(ready().today).toBeNull();
    expect(lessonView(ready())).toBeNull();
  });

  it("今天排的那节学完、没有别的没学时仍是「今天上完」", async () => {
    serve(structureFixture(), [
      courseToday({
        plannedToday: [ctLesson("D7", "2026-12-14", { done: true })],
      }),
    ]);
    render(<Harness subject="discrete-math" />);
    await waitFor(() => expect(state?.status).toBe("ready"));
    expect(lessonView(ready())?.summary.startsWith("今天上完：")).toBe(true);
  });

  it("没有排期表的课和现在一样不出摘要", async () => {
    const data = d8d9Structure();
    data.today = null;
    serve(data, [courseToday({ hasSchedule: false })]);
    render(<Harness subject="discrete-math" />);
    await waitFor(() => expect(state?.status).toBe("ready"));
    expect(ready().today).toBeNull();
    expect(lessonView(ready())).toBeNull();
  });
});
