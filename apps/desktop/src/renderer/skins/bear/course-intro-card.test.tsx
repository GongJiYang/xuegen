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

  it("shows no start button without a staged preface", () => {
    render(<CourseIntroCard card={CARD} start={null} />);
    expect(screen.queryByRole("button")).toBeNull();
  });
});
