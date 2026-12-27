import { useRef } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { TermActionsContext } from "../../core/terms/actions.js";
import { TermIndexContext, TermScopeContext } from "../../core/terms/context.js";
import type { AnswerScope } from "../../core/terms/answer-subjects.js";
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

  it("普通对话里滚轮不拦截，小卡照旧", () => {
    render(<Harness actions={actions} />);
    fireEvent.mouseOver(term());
    act(() => vi.advanceTimersByTime(300));
    const pane = screen.getByTestId("pane");
    fireEvent.wheel(pane, { deltaY: 120 });
    expect(screen.queryByRole("dialog")).not.toBeNull();
    fireEvent.click(term());
    fireEvent.wheel(pane, { deltaY: 120 });
    expect(screen.queryByRole("dialog")).not.toBeNull();
  });

  it("onTermClick 返回 true 时点击不钉住", () => {
    const onTermClick = vi.fn(() => true);
    function ClickHarness() {
      const pane = useRef<HTMLElement | null>(null);
      return (
        <TermIndexContext.Provider value={TERM_INDEX}>
          <TermActionsContext.Provider value={actions}>
            <div ref={(node) => { pane.current = node; }} data-testid="pane">
              <p>
                这里说到 <span className="xg-term" data-term="全称例示" tabIndex={0}>全称例示</span> 这个词。
              </p>
              <TermPopover pane={pane} onTermClick={onTermClick} />
            </div>
          </TermActionsContext.Provider>
        </TermIndexContext.Provider>
      );
    }
    render(<ClickHarness />);
    fireEvent.click(term());
    act(() => vi.advanceTimersByTime(0));
    expect(onTermClick).toHaveBeenCalledWith("全称例示", null, term());
    expect(screen.queryByRole("dialog")).toBeNull();
    fireEvent.mouseOut(term());
    act(() => vi.advanceTimersByTime(500));
    expect(screen.queryByRole("dialog")).toBeNull();
  });

});

const SCOPED: AnswerScope = {
  glossaries: [
    {
      subject: "jia",
      title: "科目甲",
      summary: null,
      groups: [],
      other: [
        {
          term: "实现",
          en: null,
          path: "/wiki/jia/实现.md",
          page: "实现",
          kind: "term",
          definition: "甲科的实现定义",
        },
      ],
    },
    {
      subject: "yi",
      title: "科目乙",
      summary: null,
      groups: [],
      other: [
        {
          term: "实现",
          en: null,
          path: "/wiki/yi/实现.md",
          page: "实现",
          kind: "term",
          definition: "乙科的实现定义",
        },
      ],
    },
  ],
  names: { jia: ["科目甲"], yi: ["科目乙"] },
};

describe("TermPopover — 总控按标记的来源科目取定义", () => {
  it("同一个词按 span 上的科目取那一科的定义", () => {
    function ScopedHarness() {
      const ref = useRef<HTMLElement | null>(null);
      return (
        <TermScopeContext.Provider value={SCOPED}>
          <div ref={(node) => { ref.current = node; }} data-testid="pane">
            <p>
              <span className="xg-term" data-term="实现" data-subject="yi" tabIndex={0}>实现</span>
            </p>
            <TermPopover pane={ref} />
          </div>
        </TermScopeContext.Provider>
      );
    }
    render(<ScopedHarness />);
    const word = document.querySelector<HTMLElement>('.xg-term[data-term="实现"]');
    if (word === null) throw new Error("term missing");
    fireEvent.mouseOver(word);
    act(() => vi.advanceTimersByTime(300));
    const dialog = screen.getByRole("dialog");
    expect(dialog.textContent).toContain("乙科的实现定义");
    expect(dialog.textContent).not.toContain("甲科的实现定义");
  });
});
