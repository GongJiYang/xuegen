import { useRef } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { TermActionsContext } from "../../core/terms/actions.js";
import { TermIndexContext } from "../../core/terms/context.js";
import { termStrings } from "../../core/terms/strings.js";
import type { TermIndex, TermInfo } from "../../core/terms/term-index.js";
import { TermPopover } from "./term-popover.js";

const TERM_INDEX: TermIndex = {
  byKey: new Map([
    [
      "全称例示",
      {
        key: "全称例示",
        term: "全称例示",
        en: "universal instantiation",
        definition: "从全称命题推出一个实例。",
        page: "全称例示",
        path: "/wiki/discrete/全称例示.md",
        subjectId: "discrete",
        subjectTitle: "离散数学",
        lesson: "D5",
        date: "2026-11-17",
      },
    ],
  ]),
  keys: ["全称例示"],
};

function Harness({ actions }: { actions: { openPage(info: TermInfo): void; ask(info: TermInfo): void } }) {
  const pane = useRef<HTMLElement | null>(null);
  return (
    <TermIndexContext.Provider value={TERM_INDEX}>
      <TermActionsContext.Provider value={actions}>
        <div ref={(node) => { pane.current = node; }} data-testid="pane">
          <p>
            这里说到 <span className="xg-term" data-term="全称例示" tabIndex={0}>全称例示</span> 这个词。
          </p>
          <TermPopover pane={pane} />
        </div>
      </TermActionsContext.Provider>
    </TermIndexContext.Provider>
  );
}

function term(): HTMLElement {
  const found = document.querySelector<HTMLElement>('.xg-term[data-term="全称例示"]');
  if (found === null) throw new Error("term missing");
  return found;
}

const actions = { openPage: vi.fn(), ask: vi.fn() };

beforeEach(() => {
  vi.useFakeTimers();
  actions.openPage.mockReset();
  actions.ask.mockReset();
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("TermPopover", () => {
  it("appears after hovering 300ms with the definition and meta", () => {
    render(<Harness actions={actions} />);
    fireEvent.mouseOver(term());
    act(() => vi.advanceTimersByTime(299));
    expect(screen.queryByRole("dialog")).toBeNull();
    act(() => vi.advanceTimersByTime(1));
    const dialog = screen.getByRole("dialog");
    expect(dialog.textContent).toContain("从全称命题推出一个实例。");
    expect(dialog.textContent).toContain("离散数学");
    expect(term().hasAttribute("data-open")).toBe(true);
  });

  it("disappears 200ms after the pointer leaves", () => {
    render(<Harness actions={actions} />);
    fireEvent.mouseOver(term());
    act(() => vi.advanceTimersByTime(300));
    fireEvent.mouseOut(term());
    act(() => vi.advanceTimersByTime(199));
    expect(screen.queryByRole("dialog")).not.toBeNull();
    act(() => vi.advanceTimersByTime(1));
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("stays pinned after a click, then closes on Escape", () => {
    render(<Harness actions={actions} />);
    fireEvent.click(term());
    act(() => vi.advanceTimersByTime(0));
    fireEvent.mouseOut(term());
    act(() => vi.advanceTimersByTime(500));
    expect(screen.queryByRole("dialog")).not.toBeNull();
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("flips above the word when there is no room below", () => {
    const clientHeight = Object.getOwnPropertyDescriptor(HTMLElement.prototype, "clientHeight");
    const offsetHeight = Object.getOwnPropertyDescriptor(HTMLElement.prototype, "offsetHeight");
    Object.defineProperty(HTMLElement.prototype, "clientHeight", {
      configurable: true,
      get(this: HTMLElement) {
        return this.dataset["testid"] === "pane" ? 200 : 0;
      },
    });
    Object.defineProperty(HTMLElement.prototype, "offsetHeight", {
      configurable: true,
      get(this: HTMLElement) {
        return this.classList.contains("bear-term-pop") ? 80 : 0;
      },
    });
    const rect = vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
      if (this.dataset["testid"] === "pane") {
        return { top: 0, left: 0, right: 800, bottom: 200, width: 800, height: 200, x: 0, y: 0, toJSON: () => ({}) };
      }
      return { top: 150, left: 0, right: 80, bottom: 170, width: 80, height: 20, x: 0, y: 150, toJSON: () => ({}) };
    });
    render(<Harness actions={actions} />);
    fireEvent.mouseOver(term());
    act(() => vi.advanceTimersByTime(300));
    const dialog = screen.getByRole("dialog");
    expect(dialog.style.top).toBe("64px");
    rect.mockRestore();
    if (clientHeight !== undefined) Object.defineProperty(HTMLElement.prototype, "clientHeight", clientHeight);
    if (offsetHeight !== undefined) Object.defineProperty(HTMLElement.prototype, "offsetHeight", offsetHeight);
  });

  it("closes a pinned popover when clicking outside the pane", () => {
    render(<Harness actions={actions} />);
    fireEvent.click(term());
    act(() => vi.advanceTimersByTime(0));
    expect(screen.queryByRole("dialog")).not.toBeNull();
    fireEvent.click(document.body);
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("opens the concept page from the popover action", () => {
    render(<Harness actions={actions} />);
    fireEvent.mouseOver(term());
    act(() => vi.advanceTimersByTime(300));
    fireEvent.click(screen.getByText(termStrings.openPage));
    expect(actions.openPage).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("does not open for a term the index does not know", () => {
    render(<Harness actions={actions} />);
    const unknown = document.createElement("span");
    unknown.className = "xg-term";
    unknown.dataset["term"] = "没收录";
    screen.getByTestId("pane").append(unknown);
    fireEvent.mouseOver(unknown);
    act(() => vi.advanceTimersByTime(500));
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});
