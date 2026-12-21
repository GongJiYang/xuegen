import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { LessonViewContext, type LessonViewControl } from "../../core/lesson-views/context.js";
import { readLessonViewPrefs } from "../../core/lesson-views/registry.js";
import { lessonViewStrings } from "../../core/lesson-views/strings.js";
import { LessonViewsBlock } from "./lesson-views-block.js";

afterEach(cleanup);

function control(
  options: Readonly<Record<string, string>> = {},
  overrides: Partial<LessonViewControl> = {},
): LessonViewControl {
  return {
    prefs: readLessonViewPrefs(options),
    setView: vi.fn(),
    setLayout: vi.fn(),
    setEnabled: vi.fn(),
    ...overrides,
  };
}

function renderBlock(value: LessonViewControl): ReturnType<typeof render> {
  return render(
    <LessonViewContext.Provider value={value}>
      <LessonViewsBlock />
    </LessonViewContext.Provider>,
  );
}

describe("Bear 上课视图设置", () => {
  it("lists both chat and canvas views with their copy", () => {
    renderBlock(control());
    expect(screen.getByText(lessonViewStrings.title)).toBeTruthy();
    expect(screen.getByText(lessonViewStrings.caption)).toBeTruthy();
    expect(screen.getByText(lessonViewStrings.views.chat.name)).toBeTruthy();
    expect(screen.getByText(lessonViewStrings.views.canvas.name)).toBeTruthy();
    expect(screen.getByText(lessonViewStrings.views.chat.description)).toBeTruthy();
    expect(screen.getByText(lessonViewStrings.views.canvas.description)).toBeTruthy();
    const radios = [...document.querySelectorAll<HTMLInputElement>('input[name="bear-lv"]')];
    expect(radios).toHaveLength(2);
    expect(radios[0]?.checked).toBe(false);
    expect(radios[1]?.checked).toBe(true);
  });

  it("selects chat through setView", () => {
    const value = control();
    renderBlock(value);
    const radios = [...document.querySelectorAll<HTMLInputElement>('input[name="bear-lv"]')];
    fireEvent.click(radios[0]!);
    expect(value.setView).toHaveBeenCalledWith("chat");
  });

  it("turns canvas off through setEnabled", async () => {
    const value = control();
    renderBlock(value);
    const box = screen.getByRole("checkbox") as HTMLInputElement;
    expect(box.checked).toBe(true);
    await userEvent.click(box);
    expect(value.setEnabled).toHaveBeenCalledWith("canvas", false);
    expect(value.setEnabled).toHaveBeenCalledTimes(1);
  });

  it("lists all three canvas layouts with unfinished ones disabled and marked", () => {
    renderBlock(control());
    expect(screen.getByText(lessonViewStrings.layoutTitle)).toBeTruthy();
    const radios = [...document.querySelectorAll<HTMLInputElement>('input[name="bear-lv-layout"]')];
    expect(radios).toHaveLength(3);
    expect(radios.map((radio) => radio.disabled)).toEqual([false, true, true]);
    const labels = radios.map((radio) => radio.closest("label")?.textContent ?? "");
    expect(labels[0]).toContain(lessonViewStrings.layouts.scroll.name);
    expect(labels[1]).toContain(lessonViewStrings.layouts.board.name);
    expect(labels[1]).toContain(lessonViewStrings.notReady);
    expect(labels[2]).toContain(lessonViewStrings.layouts.mindmap.name);
    expect(labels[2]).toContain(lessonViewStrings.notReady);
  });

  it("writes the scroll layout when picked", () => {
    const base = readLessonViewPrefs({});
    const value = control({}, { prefs: { ...base, layout: "board" } });
    renderBlock(value);
    const radios = [...document.querySelectorAll<HTMLInputElement>('input[name="bear-lv-layout"]')];
    fireEvent.click(radios[0]!);
    expect(value.setLayout).toHaveBeenCalledWith("scroll");
  });

  it("hides the canvas layouts while chat is selected", () => {
    renderBlock(control({ lessonView: "chat" }));
    expect(screen.queryByText(lessonViewStrings.layoutTitle)).toBeNull();
    expect(document.querySelectorAll('input[name="bear-lv-layout"]')).toHaveLength(0);
  });

  it("marks a disabled canvas as off", () => {
    const value = control({ lessonView: "canvas", lessonViewsOff: "canvas" });
    renderBlock(value);
    const items = [...document.querySelectorAll<HTMLElement>(".bear-lv-item")];
    expect(items[0]?.hasAttribute("data-off")).toBe(false);
    expect(items[1]?.hasAttribute("data-off")).toBe(true);
    expect((screen.getByRole("checkbox") as HTMLInputElement).checked).toBe(false);
  });
});
