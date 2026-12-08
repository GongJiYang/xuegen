/**
 * The Bear 今日条 + floating 今日卡. `past` is mocked so the test drives the
 * expand/collapse machine without a real scroll container; the card is fed
 * through the today-view store.
 */

import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { RefObject } from "react";
import type { ControlCardRow, ControlCardView } from "../../core/board/control-card.js";
import { clearTodayView, publishTodayView } from "./today-strip-store.js";
import { TodayFloat } from "./today-float.js";

const state = vi.hoisted(() => ({ past: false }));

vi.mock("../../core/chat/use-scrolled-past.js", () => ({
  useScrolledPast: () => state.past,
}));

function row(overrides: Partial<ControlCardRow>): ControlCardRow {
  return { mark: "now", text: "行", button: null, action: null, hint: null, ...overrides };
}

const VIEW: ControlCardView = {
  headline: "今天 · 周五",
  rows: [
    row({ group: "lesson", mark: "now", text: "离散 D5" }),
    row({ group: "read", mark: "done", text: "读一" }),
    row({ group: "read", mark: "plan", text: "读二" }),
    row({ group: "read", mark: "plan", text: "读三" }),
    row({ group: "read", mark: "plan", text: "读四" }),
  ],
};

function publish(): ControlCardView {
  let published: ControlCardView | null = null;
  act(() => {
    published = publishTodayView(VIEW);
  });
  if (published === null) throw new Error("publish must return the view");
  return published;
}

function renderFloat() {
  const paneRef: RefObject<HTMLDivElement | null> = { current: document.createElement("div") };
  return render(
    <div className="bear-pane">
      <TodayFloat card={<div data-testid="card-inner">今日卡</div>} paneRef={paneRef} />
    </div>,
  );
}

afterEach(() => {
  cleanup();
  state.past = false;
});

describe("TodayFloat", () => {
  it("past=false → 没有今日条，卡不浮起", () => {
    const published = publish();
    const { container } = renderFloat();
    expect(container.querySelector(".bear-today-strip")).toBeNull();
    expect(container.querySelector(".bear-today-card")?.hasAttribute("data-floating")).toBe(false);
    act(() => clearTodayView(published));
  });

  it("past=true → 有今日条，文字含今天和阅读 1 / 4", () => {
    state.past = true;
    const published = publish();
    renderFloat();
    expect(screen.getByRole("button", { name: /今天/ })).toBeTruthy();
    expect(screen.getByText("阅读 1 / 4")).toBeTruthy();
    act(() => clearTodayView(published));
  });

  it("点今日条 → 卡浮起、aria-expanded=true、文字收起 ▴", async () => {
    state.past = true;
    const published = publish();
    const { container } = renderFloat();
    await userEvent.click(screen.getByRole("button", { name: /今天/ }));
    const card = container.querySelector(".bear-today-card");
    expect(card?.hasAttribute("data-floating")).toBe(true);
    expect(screen.getByRole("button", { name: /今天/ }).getAttribute("aria-expanded")).toBe("true");
    expect(screen.getByText("收起 ▴")).toBeTruthy();
    act(() => clearTodayView(published));
  });

  it("按 Esc → 收起", async () => {
    state.past = true;
    const published = publish();
    const { container } = renderFloat();
    await userEvent.click(screen.getByRole("button", { name: /今天/ }));
    expect(container.querySelector(".bear-today-card")?.hasAttribute("data-floating")).toBe(true);
    fireEvent.keyDown(document, { key: "Escape" });
    expect(container.querySelector(".bear-today-card")?.hasAttribute("data-floating")).toBe(false);
    act(() => clearTodayView(published));
  });

  it("在 document.body 上 pointerdown → 收起", async () => {
    state.past = true;
    const published = publish();
    const { container } = renderFloat();
    await userEvent.click(screen.getByRole("button", { name: /今天/ }));
    fireEvent.pointerDown(document.body);
    expect(container.querySelector(".bear-today-card")?.hasAttribute("data-floating")).toBe(false);
    act(() => clearTodayView(published));
  });

  it("在卡里 pointerdown → 不收起", async () => {
    state.past = true;
    const published = publish();
    const { container } = renderFloat();
    await userEvent.click(screen.getByRole("button", { name: /今天/ }));
    fireEvent.pointerDown(screen.getByTestId("card-inner"));
    expect(container.querySelector(".bear-today-card")?.hasAttribute("data-floating")).toBe(true);
    act(() => clearTodayView(published));
  });

  it("past 变回 false → 收起", async () => {
    state.past = true;
    const published = publish();
    const { container, rerender } = renderFloat();
    await userEvent.click(screen.getByRole("button", { name: /今天/ }));
    expect(container.querySelector(".bear-today-card")?.hasAttribute("data-floating")).toBe(true);

    state.past = false;
    const paneRef: RefObject<HTMLDivElement | null> = { current: document.createElement("div") };
    rerender(
      <div className="bear-pane">
        <TodayFloat card={<div data-testid="card-inner">今日卡</div>} paneRef={paneRef} />
      </div>,
    );
    expect(container.querySelector(".bear-today-card")?.hasAttribute("data-floating")).toBe(false);
    act(() => clearTodayView(published));
  });
});
