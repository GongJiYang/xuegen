import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { structureFixture } from "../../core/structure/structure-fixture.js";
import { structureStrings } from "../../core/structure/strings.js";
import { subjectStrings } from "../../core/subject/strings.js";
import { CourseLessonContext } from "./tiles-context.js";
import { StructureLesson } from "./structure-lesson.js";

const structureMock = vi.hoisted(() => ({ useStructure: vi.fn() }));
vi.mock("../../core/structure/use-structure.js", () => ({ useStructure: structureMock.useStructure }));

const SUBJECT = { id: "discrete-math", title: "离散数学" };

function wire(): void {
  structureMock.useStructure.mockImplementation(() => ({
    state: { status: "ready", value: structureFixture() },
  }));
}

function cards(container: HTMLElement): { label: string; sub: string | null; chips: string[] }[] {
  return [...container.querySelectorAll<HTMLElement>(".bear-sl-now .bear-mm-card")].map((card) => ({
    label: card.querySelector("b")?.textContent ?? "",
    sub: card.querySelector("small")?.textContent ?? null,
    chips: [...card.querySelectorAll(".bear-mm-chips > span")].map((chip) => chip.textContent ?? ""),
  }));
}

function rows(container: HTMLElement): { title: string; learned: string }[] {
  return [...container.querySelectorAll<HTMLElement>(".bear-sl-row")].map((row) => ({
    title: row.querySelector(".bear-sl-title")?.textContent ?? "",
    learned: row.querySelector(".bear-sl-learned")?.textContent ?? "",
  }));
}

beforeEach(() => {
  structureMock.useStructure.mockReset();
});

afterEach(cleanup);

describe("StructureLesson", () => {
  it("加载中不画", () => {
    structureMock.useStructure.mockReturnValue({ state: { status: "loading" } });
    const { container } = render(<StructureLesson subject={SUBJECT} />);
    expect(container.querySelector(".bear-study-body")).toBeNull();
  });

  it("把会话课次交给 useStructure", () => {
    wire();
    render(
      <CourseLessonContext.Provider value="D9">
        <StructureLesson subject={SUBJECT} />
      </CourseLessonContext.Provider>,
    );
    expect(structureMock.useStructure).toHaveBeenCalledWith("discrete-math", "D9");
  });

  it("今天这几节一节一张卡，卡下小字「今天要讲」，chips 是这节的要点", () => {
    const data = structureFixture();
    data.chapters[3]!.sections[1]!.plan = ["分情况证明"];
    data.chapters[3]!.sections[2]!.plan = ["反证与逆否"];
    structureMock.useStructure.mockReturnValue({ state: { status: "ready", value: data } });
    const { container } = render(<StructureLesson subject={SUBJECT} />);
    expect(cards(container)).toEqual([
      { label: "§4.5 分情况证明", sub: structureStrings.planned, chips: ["分情况证明"] },
      { label: "§4.6 反证与逆否", sub: structureStrings.planned, chips: ["反证与逆否"] },
    ]);
  });

  it("节自己没有要点时，一张「今天要讲」卡，chips 用今天的计划", () => {
    wire();
    const { container } = render(<StructureLesson subject={SUBJECT} />);
    expect(cards(container)).toEqual([
      { label: structureStrings.planned, sub: null, chips: ["分情况证明", "反证与逆否"] },
    ]);
  });

  it("要用到的旧知识：一行标题，右边淡色学于", () => {
    wire();
    const { container } = render(<StructureLesson subject={SUBJECT} />);
    expect(screen.getByText(structureStrings.prereqTitle)).toBeTruthy();
    expect(rows(container)).toEqual([
      { title: "复合命题逻辑 · 逆否", learned: "D2 · 11-22" },
      { title: "证明方法", learned: "D6 · 12-09" },
    ]);
  });

  it("点一行在下面展开详情，再点收起；详情没有关闭按钮", async () => {
    wire();
    const { container } = render(<StructureLesson subject={SUBJECT} />);
    expect(container.querySelector(".bear-mm-detail")).toBeNull();
    const row = screen.getByRole("button", { name: /复合命题逻辑 · 逆否/ });
    await userEvent.click(row);
    expect(row.getAttribute("aria-expanded")).toBe("true");
    const detail = container.querySelector(".bear-mm-detail") as HTMLElement;
    expect(detail).not.toBeNull();
    expect(within(detail).getByRole("heading").textContent).toBe("复合命题逻辑");
    expect(within(detail).queryByRole("button", { name: structureStrings.close })).toBeNull();
    await userEvent.click(row);
    expect(container.querySelector(".bear-mm-detail")).toBeNull();
  });

  it("点另一行换成那一行的详情", async () => {
    wire();
    const { container } = render(<StructureLesson subject={SUBJECT} />);
    await userEvent.click(screen.getByRole("button", { name: /复合命题逻辑 · 逆否/ }));
    await userEvent.click(screen.getByRole("button", { name: /^证明方法/ }));
    const detail = container.querySelector(".bear-mm-detail") as HTMLElement;
    expect(within(detail).getByRole("heading").textContent).toBe("证明方法");
  });

  it("今天没这门课时不画今天卡，画聚焦章的节与知识点；没有旧知识列表", () => {
    const data = structureFixture();
    data.today = null;
    structureMock.useStructure.mockReturnValue({ state: { status: "ready", value: data } });
    const { container } = render(<StructureLesson subject={SUBJECT} />);
    expect(cards(container).map((card) => card.label)).toEqual([
      "§4.1 直接证明",
      "§4.5 分情况证明",
      "§4.6 反证与逆否",
      "证明方法",
      "分情况证明",
      "反证与逆否",
    ]);
    expect(screen.queryByText(structureStrings.prereqTitle)).toBeNull();
  });

  it("整科没有结构时给一行空态", () => {
    const data = structureFixture();
    data.today = null;
    data.chapters = [];
    structureMock.useStructure.mockReturnValue({ state: { status: "ready", value: data } });
    render(<StructureLesson subject={SUBJECT} />);
    expect(screen.getByText(structureStrings.empty)).toBeTruthy();
  });

  it("取数失败给一行提示", () => {
    structureMock.useStructure.mockReturnValue({
      state: { status: "error", code: "unknown", message: "坏了" },
    });
    render(<StructureLesson subject={SUBJECT} />);
    expect(screen.getByText(subjectStrings.failed)).toBeTruthy();
  });
});
