import { describe, expect, it } from "vitest";
import { lectureNotesPrompt } from "./prompts.js";

describe("lectureNotesPrompt", () => {
  it("asks lecture-notes for one lecture from the picked raw paths", () => {
    const text = lectureNotesPrompt({
      slug: "discrete-math-epp",
      courseTitle: "离散数学",
      paths: [
        "wiki/courses/discrete-math-epp/lectures/raw/2026-12-09-01234567.md",
        "wiki/courses/discrete-math-epp/lectures/raw/2026-12-10-89abcdef.md",
      ],
      title: null,
    });
    expect(text).toBe(
      [
        "/skill:lecture-notes 把《离散数学》的这几份上课原文整理成一篇讲义：",
        "- wiki/courses/discrete-math-epp/lectures/raw/2026-12-09-01234567.md",
        "- wiki/courses/discrete-math-epp/lectures/raw/2026-12-10-89abcdef.md",
      ].join("\n"),
    );
    expect(text).not.toContain("标题");
  });

  it("passes a chosen title when the user gave one", () => {
    const text = lectureNotesPrompt({
      slug: "discrete-math-epp",
      courseTitle: "离散数学",
      paths: ["wiki/courses/discrete-math-epp/lectures/raw/2026-12-09-01234567.md"],
      title: "D5 · 逻辑等价",
    });
    expect(text).toBe(
      [
        "/skill:lecture-notes 把《离散数学》的这几份上课原文整理成一篇讲义，标题「D5 · 逻辑等价」：",
        "- wiki/courses/discrete-math-epp/lectures/raw/2026-12-09-01234567.md",
      ].join("\n"),
    );
  });
});
