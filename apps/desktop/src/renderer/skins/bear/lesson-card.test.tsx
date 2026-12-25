import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { structureFixture } from "../../core/structure/structure-fixture.js";
import { structureStrings } from "../../core/structure/strings.js";
import { CourseLessonContext, CourseSubjectContext } from "./tiles-context.js";
import { StudyTabSwitchContext, type StudyTab } from "./study-slot.js";
import { LessonCard, LessonSlot } from "./lesson-card.js";

const structureMock = vi.hoisted(() => ({ useStructure: vi.fn() }));
vi.mock("../../core/structure/use-structure.js", () => ({ useStructure: structureMock.useStructure }));

const SUBJECT = { id: "discrete-math", title: "离散数学" };
const SUMMARY = "这节课：Ch4 §4.5–4.6 · 2 节 · 要用到 2 个旧知识点";

function wire(): void {
  structureMock.useStructure.mockReturnValue({ state: { status: "ready", value: structureFixture() } });
}

function renderCard(open = vi.fn()): ReturnType<typeof render> & { open: typeof open } {
  const rendered = render(
    <StudyTabSwitchContext.Provider value={{ request: null, open }}>
      <LessonCard subject={SUBJECT} />
    </StudyTabSwitchContext.Provider>,
  );
  return { ...rendered, open };
}

function renderCardWithLesson(lesson: string | null): ReturnType<typeof render> {
  return render(
    <CourseLessonContext.Provider value={lesson}>
      <LessonCard subject={SUBJECT} />
    </CourseLessonContext.Provider>,
  );
}

beforeEach(() => {
  structureMock.useStructure.mockReset();
});

afterEach(cleanup);

describe("LessonCard", () => {
  it("一行这节课的摘要，加一个「展开」", () => {
    wire();
    const { container } = renderCard();
    const card = container.querySelector(".bear-lesson-card") as HTMLElement;
    expect(card.textContent).toContain(SUMMARY);
    expect(screen.getByRole("button", { name: structureStrings.expand })).toBeTruthy();
  });

  it("「展开」用 ghost 基础按钮", () => {
    wire();
    const { container } = renderCard();
    const button = container.querySelector(".bear-lesson-card > button");
    expect(button?.classList.contains("bear-btn")).toBe(true);
    expect(button?.classList.contains("bear-btn-ghost")).toBe(true);
  });

  it("点「展开」切到学习栏的「这节课」页签", async () => {
    wire();
    const { open } = renderCard();
    await userEvent.click(screen.getByRole("button", { name: structureStrings.expand }));
    expect(open).toHaveBeenCalledWith<[StudyTab]>("lesson");
  });

  it("把这个会话的课次交给 useStructure", () => {
    wire();
    renderCardWithLesson("D9");
    expect(structureMock.useStructure).toHaveBeenCalledWith("discrete-math", "D9");
  });

  it("今天没这门课（没有这节课）时不出", () => {
    const data = structureFixture();
    data.today = null;
    structureMock.useStructure.mockReturnValue({ state: { status: "ready", value: data } });
    const { container } = renderCard();
    expect(container.querySelector(".bear-lesson-card")).toBeNull();
  });

  it("加载中和出错都不占位", () => {
    structureMock.useStructure.mockReturnValue({ state: { status: "loading" } });
    const { container } = renderCard();
    expect(container.querySelector(".bear-lesson-card")).toBeNull();
    cleanup();
    structureMock.useStructure.mockReturnValue({
      state: { status: "error", code: "unknown", message: "坏了" },
    });
    const second = renderCard();
    expect(second.container.querySelector(".bear-lesson-card")).toBeNull();
  });
});

describe("LessonSlot", () => {
  it("没有科目时不画", () => {
    wire();
    const { container } = render(<LessonSlot />);
    expect(container.querySelector(".bear-lesson-card")).toBeNull();
  });

  it("有科目时出卡", () => {
    wire();
    const { container } = render(
      <CourseSubjectContext.Provider value={SUBJECT}>
        <LessonSlot />
      </CourseSubjectContext.Provider>,
    );
    expect(container.querySelector(".bear-lesson-card")).not.toBeNull();
  });
});
