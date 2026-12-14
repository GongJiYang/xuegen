import { describe, expect, it } from "vitest";
import { courseBookName, rootCard } from "./mind-map-cards.js";
import { structureFixture } from "./structure-fixture.js";

describe("courseBookName", () => {
  it("取标题里括号中的书名", () => {
    expect(courseBookName({ slug: "discrete-math-epp", title: "离散数学（Epp, 5th ed）", book: "epp" })).toBe(
      "Epp, 5th ed",
    );
  });

  it("半角括号一样取", () => {
    expect(courseBookName({ slug: "discrete-math-epp", title: "离散数学 (Epp, 5th ed)", book: "epp" })).toBe(
      "Epp, 5th ed",
    );
  });

  it("没有括号就用整个标题", () => {
    expect(courseBookName({ slug: "discrete-math-epp", title: "离散数学", book: "epp" })).toBe("离散数学");
  });

  it("没有课程时给 null", () => {
    expect(courseBookName(null)).toBeNull();
  });
});

describe("rootCard", () => {
  it("副标题写书名，不写 slug", () => {
    expect(rootCard(structureFixture()).sub).toBe("Epp, 5th ed · 学过 4 课");
  });

  it("没有课程时只写学过几课", () => {
    const data = structureFixture();
    data.course = null;
    expect(rootCard(data).sub).toBe("学过 4 课");
  });
});
