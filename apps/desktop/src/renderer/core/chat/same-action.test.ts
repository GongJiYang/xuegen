import { describe, expect, it } from "vitest";
import { withActionMarker, withPreface } from "./action-marker.js";
import { sameAction } from "./same-action.js";

describe("sameAction", () => {
  const open = withActionMarker("开始今天的离散数学", "open", { slug: "epp", title: "离散数学" });
  const otherCourse = withActionMarker("开始今天的计算理论", "open", { slug: "ctm", title: "计算理论" });
  const verify = withActionMarker("核实第三周", "verify", { slug: "epp", title: "离散数学" });

  it("accepts the same action on the same course", () => {
    expect(sameAction(open, open)).toBe(true);
  });

  it("rejects the same action on another course", () => {
    expect(sameAction(open, otherCourse)).toBe(false);
  });

  it("rejects another action on the same course", () => {
    expect(sameAction(open, verify)).toBe(false);
  });

  it("rejects text without an action marker", () => {
    expect(sameAction(open, "为什么？")).toBe(false);
    expect(sameAction("为什么？", open)).toBe(false);
    expect(sameAction("为什么？", "然后呢？")).toBe(false);
  });

  it("compares the preface when a message carries one", () => {
    expect(sameAction(open, withPreface(open, "为什么？"))).toBe(true);
    expect(sameAction(withPreface(open, "为什么？"), open)).toBe(true);
    expect(sameAction(otherCourse, withPreface(open, "为什么？"))).toBe(false);
  });
});
