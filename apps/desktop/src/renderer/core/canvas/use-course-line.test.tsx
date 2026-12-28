import { useEffect } from "react";
import { act, cleanup, render, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AgentToHostMessage } from "@shared/protocol.js";
import type { CourseToday, CourseTodayLesson } from "@shared/course-today.js";
import type { SubjectOutline, SubjectOutlineCourse, SubjectOutlineLesson } from "@shared/subject-outline.js";
import { VaultReloadProvider } from "../board/reload-registry.js";
import { useVaultReloadTriggers } from "../board/use-vault-reload.js";
import { setTodayOverride } from "../today.js";
import { useCourseLine, type CourseLineResource } from "./use-course-line.js";

const clientMock = vi.hoisted(() => ({
  data: vi.fn(),
  listeners: [] as ((event: unknown) => void)[],
}));
vi.mock("../client.js", () => ({
  data: clientMock.data,
  subscribe: (listener: (event: unknown) => void) => {
    clientMock.listeners.push(listener);
    return () => {
      const index = clientMock.listeners.indexOf(listener);
      if (index >= 0) clientMock.listeners.splice(index, 1);
    };
  },
}));

const TODAY = "2026-12-28";

function outlineLesson(id: string, date: string, over: Partial<SubjectOutlineLesson> = {}): SubjectOutlineLesson {
  return { id, date, plannedDate: date, done: false, content: `主题 ${id}`, ...over };
}

function outlineCourse(
  slug: string,
  title: string,
  lessons: SubjectOutlineLesson[],
): SubjectOutlineCourse {
  return { slug, title, book: null, lessons, overview: null, skips: [] };
}

function lesson(id: string, date: string, over: Partial<CourseTodayLesson> = {}): CourseTodayLesson {
  return {
    id,
    date,
    plannedDate: date,
    kind: "new",
    content: `主题 ${id}`,
    material: "书",
    doneWhen: "能讲",
    done: false,
    ...over,
  };
}

function course(slug: string, title: string, over: Partial<CourseToday> = {}): CourseToday {
  return {
    slug,
    title,
    hasSchedule: true,
    archived: false,
    todayLesson: null,
    nextLesson: null,
    defaultLesson: null,
    upcoming: null,
    plannedToday: [],
    overdue: [],
    ...over,
  };
}

let outlineData: SubjectOutline;
let todayData: CourseToday[];
let resource: CourseLineResource | null = null;
let deferred: (() => void)[] = [];

function baseOutline(): SubjectOutline {
  return {
    subject: { id: "subject-a", title: "科目甲" },
    courses: [outlineCourse("math", "离散数学", [outlineLesson("D9", TODAY)])],
    concepts: [],
  };
}

function baseToday(): CourseToday[] {
  const current = lesson("D9", TODAY);
  return [
    course("math", "离散数学", {
      todayLesson: current,
      nextLesson: current,
      defaultLesson: current,
    }),
  ];
}

function mount(subject: string | null, enabled = true) {
  function Harness(): null {
    useVaultReloadTriggers(false);
    const current = useCourseLine(subject, enabled);
    useEffect(() => {
      resource = current;
    });
    return null;
  }
  return render(
    <VaultReloadProvider>
      <Harness />
    </VaultReloadProvider>,
  );
}

function emitVaultChanged(scope?: "canvas"): void {
  const event: AgentToHostMessage = scope === undefined ? { type: "vault-changed" } : { type: "vault-changed", scope };
  act(() => {
    for (const listener of [...clientMock.listeners]) listener(event);
  });
}

function setDeferred(): void {
  deferred = [];
  clientMock.data.mockImplementation(
    (request: { kind: string }) =>
      new Promise((resolve) => {
        deferred.push(() =>
          resolve({
            ok: true,
            data: request.kind === "subject.outline" ? outlineData : todayData,
          }),
        );
      }),
  );
}

function resolveDeferred(): void {
  const list = deferred;
  deferred = [];
  act(() => {
    for (const resolve of list) resolve();
  });
}

beforeEach(() => {
  setTodayOverride(TODAY);
  outlineData = baseOutline();
  todayData = baseToday();
  resource = null;
  deferred = [];
  clientMock.listeners.length = 0;
  clientMock.data.mockReset();
  clientMock.data.mockImplementation((request: { kind: string }) =>
    Promise.resolve({
      ok: true,
      data: request.kind === "subject.outline" ? outlineData : todayData,
    }),
  );
});

afterEach(() => {
  cleanup();
  setTodayOverride(null);
});

describe("useCourseLine", () => {
  it("没有科目或插件关着时不发请求，直接给出空结果", async () => {
    const none = mount(null, true);
    await waitFor(() => expect(resource?.state).toEqual({ status: "ready", value: null }));
    expect(resource?.line).toBeNull();
    expect(clientMock.data).not.toHaveBeenCalled();
    none.unmount();
    mount("subject-a", false);
    await waitFor(() => expect(resource?.state).toEqual({ status: "ready", value: null }));
    expect(resource?.line).toBeNull();
    expect(clientMock.data).not.toHaveBeenCalled();
  });

  it("给科目 id 取 outline 和 course.today 两份数据并合成一行", async () => {
    mount("subject-a", true);
    await waitFor(() => expect(resource?.state.status).toBe("ready"));
    expect(clientMock.data).toHaveBeenCalledWith({
      kind: "subject.outline",
      subject: "subject-a",
      today: TODAY,
    });
    expect(clientMock.data).toHaveBeenCalledWith({ kind: "course.today", today: TODAY });
    expect(resource?.line).toMatchObject({
      status: "next",
      course: { slug: "math", title: "离散数学" },
      dateText: "今天",
    });
    expect(resource?.line?.lesson?.id).toBe("D9");
  });

  it("选课和选节只改结果，选过的课优先", async () => {
    outlineData = {
      subject: { id: "subject-a", title: "科目甲" },
      courses: [
        outlineCourse("first", "第一门", [outlineLesson("A1", "2026-12-21")]),
        outlineCourse("second", "第二门", [outlineLesson("B1", TODAY)]),
      ],
      concepts: [],
    };
    todayData = [
      course("first", "第一门", {
        nextLesson: lesson("A1", "2026-12-21"),
        defaultLesson: lesson("A1", "2026-12-21"),
      }),
      course("second", "第二门", {
        todayLesson: lesson("B1", TODAY),
        nextLesson: lesson("B1", TODAY),
        defaultLesson: lesson("B1", TODAY),
      }),
    ];
    mount("subject-a", true);
    await waitFor(() => expect(resource?.line?.course.slug).toBe("second"));
    act(() => resource?.selectCourse("first"));
    expect(resource?.line?.course.slug).toBe("first");
    act(() => resource?.selectLesson("first", "A1"));
    expect(resource?.line?.lesson?.id).toBe("A1");
  });

  it("选了 D9，D9 学完后数据刷新回到默认那节", async () => {
    mount("subject-a", true);
    await waitFor(() => expect(resource?.line?.lesson?.id).toBe("D9"));
    act(() => resource?.selectLesson("math", "D9"));
    expect(resource?.line?.lesson?.id).toBe("D9");
    outlineData = {
      subject: { id: "subject-a", title: "科目甲" },
      courses: [
        outlineCourse("math", "离散数学", [
          outlineLesson("D9", TODAY, { done: true }),
          outlineLesson("D10", "2026-12-30"),
        ]),
      ],
      concepts: [],
    };
    todayData = [
      course("math", "离散数学", {
        nextLesson: lesson("D10", "2026-12-30"),
        defaultLesson: lesson("D10", "2026-12-30"),
      }),
    ];
    act(() => resource?.reload());
    await waitFor(() => expect(resource?.line?.lesson?.id).toBe("D10"));
    expect(resource?.line?.status).toBe("next");
    expect(resource?.line?.dateText).toBe("排在 12-30");
  });

  it("选学过的节显示学过了、不能学", async () => {
    outlineData = {
      subject: { id: "subject-a", title: "科目甲" },
      courses: [
        outlineCourse("math", "离散数学", [
          outlineLesson("D7", "2026-12-21", { done: true }),
          outlineLesson("D9", TODAY),
        ]),
      ],
      concepts: [],
    };
    mount("subject-a", true);
    await waitFor(() => expect(resource?.line?.status).toBe("next"));
    act(() => resource?.selectLesson("math", "D7"));
    expect(resource?.line?.status).toBe("done");
    expect(resource?.line?.dateText).toBe("学过了");
    expect(resource?.line?.canStudy).toBe(false);
  });

  it("刷新中保留旧的一行，课程页变化跟着刷新，新数据回来才换", async () => {
    mount("subject-a", true);
    await waitFor(() => expect(resource?.line?.lesson?.id).toBe("D9"));
    const before = resource?.line;
    outlineData = {
      subject: { id: "subject-a", title: "科目甲" },
      courses: [outlineCourse("math", "离散数学", [outlineLesson("D10", "2026-12-30")])],
      concepts: [],
    };
    todayData = [
      course("math", "离散数学", {
        nextLesson: lesson("D10", "2026-12-30"),
        defaultLesson: lesson("D10", "2026-12-30"),
      }),
    ];
    setDeferred();
    emitVaultChanged();
    await waitFor(() => expect(clientMock.data.mock.calls.length).toBeGreaterThan(2));
    expect(resource?.state.status).toBe("ready");
    expect(resource?.line).toBe(before);
    resolveDeferred();
    await waitFor(() => expect(resource?.line?.lesson?.id).toBe("D10"));
  });

  it("取数失败返回失败状态，再调 reload 能恢复", async () => {
    let failing = true;
    clientMock.data.mockImplementation((request: { kind: string }) => {
      if (failing) return Promise.resolve({ ok: false, code: "script-failed", error: "课程页读不到" });
      return Promise.resolve({
        ok: true,
        data: request.kind === "subject.outline" ? outlineData : todayData,
      });
    });
    mount("subject-a", true);
    await waitFor(() => expect(resource?.state.status).toBe("error"));
    expect(resource?.state.status === "error" ? resource.state.message : "").toContain("课程页读不到");
    expect(resource?.line).toBeNull();
    failing = false;
    act(() => resource?.reload());
    await waitFor(() => expect(resource?.state.status).toBe("ready"));
    expect(resource?.line?.lesson?.id).toBe("D9");
  });
});
