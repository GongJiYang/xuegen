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
  questions: null,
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
  it("folds into a chip when there is no margin, and opens the pinned definitions", async () => {
    render(
      <div data-skin="bear" className="bear-col">
        <div className="bear-thread-wrap">
          <PinRail pin={PIN} pane={createRef()} />
        </div>
      </div>,
    );
    const chip = screen.getByRole("button", { name: strings.chat.pinChip(1, 0) });
    await userEvent.click(chip);
    expect(screen.getByText("今日要点 · 离散 D1")).toBeTruthy();
    expect(screen.getByText("量词顺序")).toBeTruthy();
    const pop = document.querySelector(".bear-pin-pop");
    expect(pop?.classList.contains("bear-pop")).toBe(true);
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
    const chip = screen.getByRole("button", { name: strings.chat.pinChip(1, 0) });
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

  it("typesets formulas in the pinned terms and leaves plain terms alone", async () => {
    mockMargin(320);
    const pin: PinBoard = {
      ...PIN,
      defs: {
        title: PIN.defs?.title ?? "",
        messageId: "a1",
        items: [
          { term: String.raw`求和记号 $\Sigma$`, body: "累加。" },
          { term: String.raw`阶乘与 $n$ 选 $r$`, body: "组合。" },
          { term: "量词顺序", body: "写在前面的先定。" },
        ],
      },
    };
    const view = render(
      <div data-skin="bear" className="bear-col">
        <div className="bear-thread-wrap">
          <PinRail pin={pin} pane={createRef()} />
        </div>
      </div>,
    );
    await waitFor(() => expect(view.container.querySelector(".bear-pin-rail")).not.toBeNull());
    const terms = [...view.container.querySelectorAll(".bear-pin-defs b")];
    expect(terms).toHaveLength(3);
    expect(terms[0]?.querySelector(".katex")).not.toBeNull();
    expect(terms[1]?.querySelector(".katex")).not.toBeNull();
    expect(terms[0]?.textContent).not.toContain("$");
    expect(terms[1]?.textContent).not.toContain("$");
    expect(terms[2]?.querySelector(".katex")).toBeNull();
    expect(terms[2]?.textContent).toBe("量词顺序");
  });

  it("typesets straight quotes and formulas in pinned definitions", async () => {
    mockMargin(320);
    const pin: PinBoard = {
      ...PIN,
      defs: {
        title: PIN.defs?.title ?? "",
        messageId: "a1",
        items: [{ term: "量词顺序", body: '他说"第 $k$ 个"，见 $x$。' }],
      },
    };
    const view = render(
      <div data-skin="bear" className="bear-col">
        <div className="bear-thread-wrap">
          <PinRail pin={pin} pane={createRef()} />
        </div>
      </div>,
    );
    await waitFor(() => expect(view.container.querySelector(".bear-pin-rail")).not.toBeNull());
    expect(view.container.textContent).toContain("“第");
    expect(view.container.textContent).not.toContain('"');
    expect(view.container.querySelector(".bear-glue")).not.toBeNull();
  });
});
