import { describe, expect, it } from "vitest";
import { createTaint, TAINT_WRITE_TOOLS, taintReason } from "./taint.js";

describe("taintReason", () => {
  it("说清来源，并要求用 ask_user 请用户确认", () => {
    const reason = taintReason("网页 https://example.com/a");
    expect(reason).toContain("网页 https://example.com/a");
    expect(reason).toContain("ask_user");
    expect(reason).toContain("只读");
  });
});

describe("TAINT_WRITE_TOOLS", () => {
  it("七个写库工具一个不少", () => {
    expect(new Set(TAINT_WRITE_TOOLS)).toEqual(
      new Set(["write", "edit", "course_close", "course_plan", "cycle_open", "calendar_write", "anki_push"]),
    );
  });
});

describe("createTaint", () => {
  it("初始没有来源", () => {
    expect(createTaint()).toEqual({ marked: null, commands: new Map() });
  });
});
