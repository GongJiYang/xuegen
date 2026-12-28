/**
 * Bear 开场卡：暂存了开课前言时多一个主按钮（「开始上课」/「接着上次」），
 * 点了只发前言；没有前言时不出按钮，直接打字也能开课。
 */

import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { CourseIntro } from "../../core/board/course-intro.js";
import { CourseIntroCard } from "./slots.js";

afterEach(cleanup);

const CARD: CourseIntro = {
  title: "离散数学",
  lastDate: "2026-11-03",
  lastDone: "读 1.1",
  next: "2.1",
  week: { done: 1, total: 3 },
};

describe("Bear CourseIntroCard start button", () => {
  it("shows the start button and calls run on click when a preface is staged", () => {
    const run = vi.fn();
    render(<CourseIntroCard card={CARD} start={{ label: "开始上课", run }} />);
    const button = screen.getByRole("button", { name: "开始上课" });
    expect(button.className).toContain("bear-btn--md");
    fireEvent.click(button);
    expect(run).toHaveBeenCalledTimes(1);
  });

  it("disables the start button when disabled and enables it again", () => {
    const run = vi.fn();
    const { rerender } = render(
      <CourseIntroCard card={CARD} start={{ label: "开始上课", run, disabled: true }} />,
    );
    const button = screen.getByRole("button", { name: "开始上课" }) as HTMLButtonElement;
    expect(button.disabled).toBe(true);
    fireEvent.click(button);
    expect(run).not.toHaveBeenCalled();
    rerender(<CourseIntroCard card={CARD} start={{ label: "开始上课", run, disabled: false }} />);
    expect(button.disabled).toBe(false);
    fireEvent.click(button);
    expect(run).toHaveBeenCalledTimes(1);
  });

  it("shows no start button without a staged preface", () => {
    render(<CourseIntroCard card={CARD} start={null} />);
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("typesets formulas in the last and next lines", () => {
    const card: CourseIntro = {
      ...CARD,
      lastDate: null,
      lastDone: String.raw`$\sqrt2$ 无理与素数无穷`,
      next: String.raw`$\sqrt2$ 的证明`,
    };
    const { container } = render(<CourseIntroCard card={card} start={null} />);
    const lines = container.querySelectorAll("p");
    expect(lines[0]?.querySelector(".katex")).not.toBeNull();
    expect(lines[1]?.querySelector(".katex")).not.toBeNull();
    expect(container.textContent).not.toContain("$");
  });

  it("keeps plain titles unchanged", () => {
    const { container } = render(<CourseIntroCard card={CARD} start={null} />);
    expect(container.querySelector(".bear-intro-title")?.textContent).toBe(CARD.title);
    expect(container.querySelectorAll("p")[0]?.textContent).toBe(
      "上次学到这里：读 1.1（2026-11-03）",
    );
    expect(container.querySelector(".katex")).toBeNull();
  });
});
