import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createRef } from "react";
import { PinRail } from "./pin-rail.js";
import { strings } from "../../core/strings.js";
import { navStrings } from "../../core/nav/strings.js";
import type { PinBoard } from "../../core/chat/pin-board.js";
import { PIN_HIDDEN_KEY } from "./pin-rail.js";

afterEach(() => {
  cleanup();
  window.localStorage.clear();
  vi.restoreAllMocks();
});

const ZERO = { x: 0, y: 0, top: 0, bottom: 800, left: 0, width: 0, height: 800 };
function rect(values: Partial<DOMRect>): DOMRect {
  return { ...ZERO, right: 0, toJSON: () => ({}), ...values } as DOMRect;
}

/** Right blank margin (outer .bear-col right − anchor right): wide when `gap` meets NEEDED. */
function mockMargin(gap: number): void {
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (
    this: HTMLElement,
  ) {
    if (this.classList.contains("bear-col")) {
      return rect({ left: 0, right: 1280, width: 1280 });
    }
    return rect({ left: 1280 - gap, right: 1280 - gap, width: 0 });
  });
}

const PIN: PinBoard = {
  defs: {
    title: "今日要点 · 离散 D1",
    items: [{ term: "量词顺序", body: "写在前面的先定。" }],
    messageId: "a1",
  },
  questions: { items: ["第一题", "第二题"], messageId: "a2" },
};

function renderRail(): ReturnType<typeof render> {
  return render(
    <div data-skin="bear" className="bear-col">
      <div className="bear-thread-wrap">
        <PinRail pin={PIN} pane={createRef()} />
      </div>
    </div>,
  );
}

describe("Bear pin rail", () => {
  it("folds into a chip when there is no margin, and opens the pinned content", async () => {
    render(
      <div data-skin="bear" className="bear-col">
        <div className="bear-thread-wrap">
          <PinRail pin={PIN} pane={createRef()} />
        </div>
      </div>,
    );
    const chip = screen.getByRole("button", { name: strings.chat.pinChip(1, 2) });
    await userEvent.click(chip);
    expect(screen.getByText("今日要点 · 离散 D1")).toBeTruthy();
    expect(screen.getByText("量词顺序")).toBeTruthy();
    expect(screen.getByText("第二题")).toBeTruthy();
    expect(screen.getByRole("button", { name: strings.chat.pinJumpQuestions })).toBeTruthy();
  });

  it("renders a question that carries a table as a real table", async () => {
    const TABLE_PIN: PinBoard = {
      defs: null,
      questions: {
        items: [
          [
            "填完这张表：$p$ 与 $q$ 的四种组合是否逐行相同？",
            "| $p$ | $q$ | $p\\land q$ |",
            "|---|---|---|",
            "| T | T | |",
            "| F | F | |",
          ].join("\n"),
        ],
        messageId: "a2",
      },
    };
    const view = render(
      <div data-skin="bear" className="bear-col">
        <div className="bear-thread-wrap">
          <PinRail pin={TABLE_PIN} pane={createRef()} />
        </div>
      </div>,
    );
    await userEvent.click(screen.getByRole("button", { name: strings.chat.pinChip(0, 1) }));
    const table = view.container.querySelector(".bear-pin-md table");
    expect(table).not.toBeNull();
    expect(table?.tagName).toBe("TABLE");
    expect(table?.querySelectorAll("tbody tr")).toHaveLength(2);
    expect(table?.querySelectorAll("thead th")).toHaveLength(3);
    expect(view.container.querySelector(".bear-pin-md p")?.textContent).toContain("填完这张表：");
    expect(view.container.querySelector(".bear-pin-md p")?.textContent).toContain("是否逐行相同？");
  });

  it("draws the rail in the right margin and folds it away when collapsed", async () => {
    mockMargin(320);
    const view = renderRail();
    await waitFor(() => expect(view.container.querySelector(".bear-pin-rail")).not.toBeNull());
    expect(view.container.querySelector(".bear-pin-chip")).toBeNull();
    const collapse = screen.getByRole("button", { name: navStrings.pinCollapse });
    await userEvent.click(collapse);
    expect(view.container.querySelector(".bear-pin-rail")).toBeNull();
    expect(window.localStorage.getItem(PIN_HIDDEN_KEY)).toBe("1");
    const chip = screen.getByRole("button", { name: strings.chat.pinChip(1, 2) });
    await userEvent.click(chip);
    const expand = screen.getByRole("button", { name: navStrings.pinExpand });
    await userEvent.click(expand);
    expect(view.container.querySelector(".bear-pin-rail")).not.toBeNull();
    expect(window.localStorage.getItem(PIN_HIDDEN_KEY)).toBe("0");
  });

  it("shows only the chip when the right margin is too narrow", async () => {
    mockMargin(120);
    const view = renderRail();
    await waitFor(() => expect(view.container.querySelector(".bear-pin-chip")).not.toBeNull());
    expect(view.container.querySelector(".bear-pin-rail")).toBeNull();
    expect(screen.queryByRole("button", { name: navStrings.pinCollapse })).toBeNull();
  });
});
