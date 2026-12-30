import { describe, expect, it } from "vitest";
import { courseEndArgs, courseEndOf, courseFeedbackArgs, courseFeedbackOf, courseRecordStatusOf } from "./course-end.js";

describe("courseEndArgs", () => {
  it("calls course-close.mjs end with the workspace and the pinned day", () => {
    expect(courseEndArgs("/vault", "epp", "2026-12-14", "/ws")).toEqual([
      "end",
      "/vault",
      "epp",
      "--workspace",
      "/ws",
      "--json",
      "--today",
      "2026-12-14",
    ]);
  });

  it("passes the named lesson through --lesson", () => {
    expect(courseEndArgs("/vault", "epp", "2026-12-14", "/ws", "D8")).toEqual([
      "end",
      "/vault",
      "epp",
      "--workspace",
      "/ws",
      "--lesson",
      "D8",
      "--json",
      "--today",
      "2026-12-14",
    ]);
  });
});

describe("courseEndOf", () => {
  it("keeps only the protocol fields of the script payload", () => {
    const data = {
      ok: true,
      slug: "epp",
      lesson: { id: "D2", content: "第 2 课" },
      heading: "### 2026-12-14-01（下课：D2 · 小结待写）",
      next: { id: "D3", date: "2026-12-16" },
      committed: true,
      jj: "ok",
      board: "ok",
      changes: [{ path: "wiki/courses/epp.md", action: "update" }],
    };
    expect(courseEndOf(data, "epp")).toEqual({
      slug: "epp",
      lesson: { id: "D2", content: "第 2 课" },
      heading: "### 2026-12-14-01（下课：D2 · 小结待写）",
      next: { id: "D3", date: "2026-12-16" },
    });
  });

  it("keeps next null when the course has no later lesson", () => {
    const data = {
      lesson: { id: "D9", content: "最后一课" },
      heading: "### 2026-12-14-03（下课：D9 · 小结待写）",
      next: null,
    };
    expect(courseEndOf(data, "epp").next).toBeNull();
  });

  it("falls back to empty strings and null for a malformed payload", () => {
    expect(courseEndOf(null, "epp")).toEqual({ slug: "epp", lesson: { id: "", content: "" }, heading: "", next: null });
    expect(courseEndOf({ lesson: { id: 7 }, next: { id: "D3" } }, "epp")).toEqual({
      slug: "epp",
      lesson: { id: "", content: "" },
      heading: "",
      next: null,
    });
  });
});

describe("courseFeedbackArgs", () => {
  it("calls course-close.mjs feedback with record, amount, level, workspace", () => {
    expect(courseFeedbackArgs("/vault", "epp", "2026-12-29-01", "刚好", "吃力", "/ws")).toEqual([
      "feedback",
      "/vault",
      "epp",
      "--workspace",
      "/ws",
      "--record",
      "2026-12-29-01",
      "--amount",
      "刚好",
      "--level",
      "吃力",
      "--json",
    ]);
  });
});

describe("courseFeedbackOf / courseRecordStatusOf", () => {
  it("keeps feedback fields and defaults malformed payloads", () => {
    expect(
      courseFeedbackOf(
        { record: "2026-12-29-01", amount: "偏多", level: "正好", changed: true, undoable: true },
        "epp",
      ),
    ).toEqual({
      slug: "epp",
      record: "2026-12-29-01",
      amount: "偏多",
      level: "正好",
      changed: true,
      undoable: true,
    });
    expect(courseFeedbackOf(null, "epp")).toEqual({
      slug: "epp",
      record: "",
      amount: "",
      level: "",
      changed: false,
      undoable: false,
    });
    expect(courseRecordStatusOf({ exists: true, feedback: { amount: "刚好", level: "吃力" } }).feedback).toEqual({
      amount: "刚好",
      level: "吃力",
    });
    expect(courseRecordStatusOf({ exists: true }).feedback).toBeNull();
    expect(courseRecordStatusOf({ exists: true, feedback: { amount: "刚好" } }).feedback).toBeNull();
  });
});
