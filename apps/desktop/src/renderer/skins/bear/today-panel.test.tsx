/**
 * Bear 今天 panel: plan lists, empty lines, inline `code`, and the resume
 * button label.
 */

import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { TodayPanel } from "./today-panel.js";
import { StudyRouteContext, type StudyRouteView } from "./study-route.js";
import type { TodayPanelProps } from "../contract.js";
import { strings } from "../../core/strings.js";
import { LearningContext } from "../../core/settings/learning-context.js";
import { SAMPLE_COURSES, SAMPLE_CYCLE_DAY, SAMPLE_PANELS } from "../../test-fixtures/panel-samples.js";
import type { CourseToday, CourseTodayLesson } from "@shared/course-today.js";

afterEach(cleanup);

// jsdom has no Web Animations API; the sliding numbers and the accordion used
// by neighbouring panels call `element.animate`, so give it a cancellable stub.
if (typeof Element.prototype.animate !== "function") {
  Element.prototype.animate = vi.fn(() => ({
    cancel: vi.fn(),
    finish: vi.fn(),
    play: vi.fn(),
    pause: vi.fn(),
    finished: Promise.resolve(),
  })) as unknown as Element["animate"];
  Element.prototype.getAnimations = vi.fn(() => []) as unknown as Element["getAnimations"];
}

function baseProps(overrides: Partial<TodayPanelProps> = {}): TodayPanelProps {
  return { ...SAMPLE_PANELS.today, ...overrides };
}

function ctLesson(id: string, date: string, overrides: Partial<CourseTodayLesson> = {}): CourseTodayLesson {
  return {
    id,
    date,
    plannedDate: date,
    kind: "new",
    content: `${id} 的内容`,
    material: "教材",
    doneWhen: "能复述",
    done: false,
    ...overrides,
  };
}

function ctCourse(slug: string, overrides: Partial<CourseToday> = {}): CourseToday {
  return {
    slug,
    title: slug,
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

describe("Bear 今天 panel", () => {
  it("shows the loading line while the cycle day is loading", () => {
    render(<TodayPanel {...baseProps({ cycleToday: { status: "loading" } })} />);
    expect(screen.getByText(strings.today.loading)).toBeTruthy();
    expect(screen.queryByText(strings.today.todayPlan)).toBeNull();
  });

  it("lists today's and tomorrow's plan rows", () => {
    render(<TodayPanel {...baseProps()} />);
    for (const item of [...SAMPLE_PANELS.today.todayPlan, ...SAMPLE_PANELS.today.tomorrowPlan]) {
      expect(screen.getAllByText(item.label).length).toBeGreaterThan(0);
    }
  });

  it("shows the empty lines when a day has nothing", () => {
    render(<TodayPanel {...baseProps({ todayPlan: [], tomorrowPlan: [] })} />);
    expect(screen.getByText(strings.today.todayPlanEmpty)).toBeTruthy();
    expect(screen.getByText(strings.today.tomorrowPlanEmpty)).toBeTruthy();
  });

  it("renders backticks in a plan detail as code", () => {
    const { container } = render(
      <TodayPanel {...baseProps({ todayPlan: [{ kind: "plan", label: "课", detail: "`@deco` 是缩写" }] })} />,
    );
    expect(container.querySelector("code")?.textContent).toBe("@deco");
  });

  it("labels the resume button 回到这门课 when the course was opened today", async () => {
    const courses = SAMPLE_PANELS.progress.courses;
    if (courses.status !== "ready" || !courses.value[0]) throw new Error("sample courses are not ready");
    const course = courses.value[0];
    const onResume = vi.fn();
    render(
      <TodayPanel
        {...baseProps({
          resume: { course, nextSession: course.nextSession },
          startedToday: { [course.slug]: true },
          agentReady: true,
          onResume,
        })}
      />,
    );
    await userEvent.click(screen.getByRole("button", { name: strings.today.backToCourse }));
    expect(onResume).toHaveBeenCalledTimes(1);
  });

  it("routes the resume button through studyRoute first and uses its label", async () => {
    const courses = SAMPLE_PANELS.progress.courses;
    if (courses.status !== "ready" || !courses.value[0]) throw new Error("sample courses are not ready");
    const course = courses.value[0];
    const onResume = vi.fn();
    const study = vi.fn(() => true);
    const route = {
      pending: null,
      consume: vi.fn(),
      study,
      openCanvas: vi.fn(() => false),
      routeOf: vi.fn(),
      labelOf: vi.fn(() => "打开画布 →"),
    } as StudyRouteView;
    render(
      <StudyRouteContext.Provider value={route}>
        <TodayPanel
          {...baseProps({
            resume: { course, nextSession: course.nextSession },
            startedToday: {},
            agentReady: true,
            onResume,
          })}
        />
      </StudyRouteContext.Provider>,
    );
    await userEvent.click(screen.getByRole("button", { name: "打开画布 →" }));
    expect(study).toHaveBeenCalledWith(course.slug);
    expect(onResume).not.toHaveBeenCalled();
  });

  it("falls back to onResume when studyRoute.study returns false", async () => {
    const courses = SAMPLE_PANELS.progress.courses;
    if (courses.status !== "ready" || !courses.value[0]) throw new Error("sample courses are not ready");
    const course = courses.value[0];
    const onResume = vi.fn();
    const route = {
      pending: null,
      consume: vi.fn(),
      study: vi.fn(() => false),
      openCanvas: vi.fn(() => false),
      routeOf: vi.fn(),
      labelOf: vi.fn((_slug: string, _lesson: string | undefined, original: string) => original),
    } as StudyRouteView;
    render(
      <StudyRouteContext.Provider value={route}>
        <TodayPanel
          {...baseProps({
            resume: { course, nextSession: course.nextSession },
            startedToday: {},
            agentReady: true,
            onResume,
          })}
        />
      </StudyRouteContext.Provider>,
    );
    await userEvent.click(screen.getByRole("button", { name: strings.today.resume }));
    expect(onResume).toHaveBeenCalledTimes(1);
  });

  it("leads a cycle day with today's lesson, lists missed lessons and opens the focus lesson", async () => {
    const onStudyCourse = vi.fn();
    const { container } = render(
      <TodayPanel
        {...baseProps({ cycleToday: { status: "ready", value: SAMPLE_CYCLE_DAY }, onStudyCourse })}
      />,
    );
    expect(screen.getByText("第 1 周 · 周三 · 主攻日")).toBeTruthy();
    expect(screen.getByText("离散 D3")).toBeTruthy();
    expect(container.querySelector(".bear-cy-carried")).toBeNull();
    expect(screen.getByText(strings.cycle.missed("离散", "D2"))).toBeTruthy();
    expect(screen.getByText(strings.cycle.missed("CTM", "D1"))).toBeTruthy();
    expect(screen.getByText(strings.cycle.anki)).toBeTruthy();
    expect(screen.queryByText(strings.today.todayPlan)).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: strings.cycle.start }));
    expect(onStudyCourse).toHaveBeenCalledWith("discrete-math-epp", "D3");
  });

  it("shows the partial lesson as focus with its original date, and opens that lesson", async () => {
    const onStudyCourse = vi.fn();
    const day = {
      ...SAMPLE_CYCLE_DAY,
      date: "2026-12-25",
      weekday: "周五",
      week: 6,
      lessons: [{ course: "discrete-math-epp", id: "D8", content: "Ch3 §3.3" }],
      overdue: [
        { course: "discrete-math-epp", id: "D7", date: "2026-12-24", content: "Ch3 §3.2" },
      ],
    };
    const courseToday = {
      "discrete-math-epp": ctCourse("discrete-math-epp", {
        todayLesson: ctLesson("D8", "2026-12-25"),
        nextLesson: ctLesson("D7", "2026-12-24"),
        defaultLesson: ctLesson("D7", "2026-12-24"),
        overdue: [ctLesson("D7", "2026-12-24")],
      }),
    };
    render(
      <TodayPanel
        {...baseProps({
          cycleToday: { status: "ready", value: day },
          courseToday,
          onStudyCourse,
        })}
      />,
    );
    expect(screen.getByText("离散 D7")).toBeTruthy();
    expect(screen.getByText(strings.cycle.carried("2026-12-24"))).toBeTruthy();
    expect(screen.queryByText(strings.cycle.missed("离散", "D7"))).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: strings.cycle.start }));
    expect(onStudyCourse).toHaveBeenCalledWith("discrete-math-epp", "D7");
  });

  it.each(["L2", "第3讲"])("passes the focus lesson id %s when its button is clicked", async (id) => {
    const onStudyCourse = vi.fn();
    const day = {
      ...SAMPLE_CYCLE_DAY,
      lessons: [{ course: "discrete-math-epp", id, content: "Ch3" }],
      overdue: [],
    };
    render(
      <TodayPanel
        {...baseProps({ cycleToday: { status: "ready", value: day }, onStudyCourse })}
      />,
    );
    await userEvent.click(screen.getByRole("button", { name: strings.cycle.start }));
    expect(onStudyCourse).toHaveBeenCalledWith("discrete-math-epp", id);
  });

  it("marks missed rows as ordinary ○ rows without ! or is-warn", () => {
    const { container } = render(
      <TodayPanel {...baseProps({ cycleToday: { status: "ready", value: SAMPLE_CYCLE_DAY } })} />,
    );
    expect(screen.queryByText("!")).toBeNull();
    expect(container.querySelector(".is-warn")).toBeNull();
    const row = container.querySelector(".bear-cy-list li.is-missed");
    expect(row?.querySelector(".bear-cy-mark")?.textContent).toBe("○");
    expect(row?.textContent).toContain("离散 D2 没学");
  });

  it("lists each cycle course's 本周 count on a 整合 day and opens its 周核实", async () => {
    const onVerifyCourse = vi.fn();
    const friday = {
      ...SAMPLE_CYCLE_DAY,
      date: "2026-11-13",
      weekday: "周五",
      week: 2,
      type: "整合" as const,
      course: null,
      lessons: [],
      overdue: [],
    };
    render(<TodayPanel {...baseProps({ cycleToday: { status: "ready", value: friday }, onVerifyCourse })} />);
    const ctm = SAMPLE_COURSES.find((course) => course.slug === "ctm");
    if (!ctm) throw new Error("sample has no ctm course");
    expect(screen.getByText(strings.cycle.verifyRow("CTM", ctm.week.done, ctm.week.total))).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: strings.cycle.verify }));
    expect(onVerifyCourse).toHaveBeenCalledWith("ctm");
  });

  it("shows only 休息 on a rest day, without the Anki row", () => {
    const sunday = {
      ...SAMPLE_CYCLE_DAY,
      date: "2026-11-15",
      weekday: "周日",
      week: 2,
      type: "休息" as const,
      course: null,
      lessons: [],
      overdue: [],
    };
    render(<TodayPanel {...baseProps({ cycleToday: { status: "ready", value: sunday } })} />);
    expect(screen.getByText(strings.cycle.rest)).toBeTruthy();
    expect(screen.queryByText(strings.cycle.anki)).toBeNull();
  });

  it("turns today's focus lesson into ✓ + 回到这节课 → once its 完成： line exists", async () => {
    const onStudyCourse = vi.fn();
    const done = {
      ...SAMPLE_CYCLE_DAY,
      lessons: [
        { course: "discrete-math-epp", id: "D3", content: "Ch2 §2.3：有效论证、推理规则、谬误", done: true },
      ],
      overdue: [],
    };
    render(<TodayPanel {...baseProps({ cycleToday: { status: "ready", value: done }, onStudyCourse })} />);
    expect(screen.getByText("✓")).toBeTruthy();
    expect(screen.queryByText(strings.cycle.start)).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: strings.progress.backToCourse }));
    expect(onStudyCourse).toHaveBeenCalledWith("discrete-math-epp", "D3");
  });

  it("turns today's 带读 lesson into ✓ + 回到这节课 → once its 完成： line exists", async () => {
    const onStudyCourse = vi.fn();
    const done = {
      ...SAMPLE_CYCLE_DAY,
      names: { ...SAMPLE_CYCLE_DAY.names, "effective-c": "Effective C" },
      roles: { ...SAMPLE_CYCLE_DAY.roles, "effective-c": "aux" as const },
      lessons: [
        { course: "effective-c", id: "D1", content: "Ch1 起步", done: true },
        { course: "discrete-math-epp", id: "D3", content: "Ch2 §2.3：有效论证、推理规则、谬误", done: true },
      ],
      overdue: [],
    };
    render(<TodayPanel {...baseProps({ cycleToday: { status: "ready", value: done }, onStudyCourse })} />);
    // Both the focus row and the 带读 row read as done.
    expect(screen.getAllByText("✓").length).toBe(2);
    expect(screen.queryByText(strings.cycle.start)).toBeNull();
    const buttons = screen.getAllByRole("button", { name: strings.today.backToCourse });
    await userEvent.click(buttons[1]!);
    expect(onStudyCourse).toHaveBeenCalledWith("effective-c");
  });

  it("opens 总控 from the cycle view", async () => {
    const onOpenControl = vi.fn();
    render(
      <TodayPanel
        {...baseProps({ cycleToday: { status: "ready", value: SAMPLE_CYCLE_DAY }, onOpenControl })}
      />,
    );
    await userEvent.click(screen.getByRole("button", { name: strings.control.open }));
    expect(onOpenControl).toHaveBeenCalledTimes(1);
  });
});

describe("Bear 今天 panel — 周核实关着", () => {
  it("整合日只写「整合日」，不列核实、不出现核实按钮", () => {
    const friday = {
      ...SAMPLE_CYCLE_DAY,
      date: "2026-11-13",
      weekday: "周五",
      week: 2,
      type: "整合" as const,
      course: null,
      lessons: [],
      overdue: [],
    };
    const { container } = render(
      <LearningContext.Provider value={{ settings: { weekly: false }, set: vi.fn(), clear: vi.fn() }}>
        <TodayPanel {...baseProps({ cycleToday: { status: "ready", value: friday } })} />
      </LearningContext.Provider>,
    );
    expect(screen.getByText(strings.cycle.dayType["整合"])).toBeTruthy();
    expect(screen.queryByText(strings.cycle.verifyTitle)).toBeNull();
    expect(screen.queryByRole("button", { name: strings.cycle.verify })).toBeNull();
    expect(container.textContent).not.toContain("周核实");
  });
});
