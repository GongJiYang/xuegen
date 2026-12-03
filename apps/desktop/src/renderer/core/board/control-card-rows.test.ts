import { describe, expect, it } from "vitest";
import { afterReadEntry, afterReadTitle, bookAfterReadItem } from "./control-card-rows.js";

describe("afterRead titles", () => {
  it("parses a new 课后读 title and shows it unchanged", () => {
    const item = {
      slug: "ctm#讲后读-t-1",
      title: "课后读 · §1.1–1.4 · CTM",
      book: "t",
      index: 1,
    };
    expect(afterReadEntry(item)).toEqual({ slug: "ctm", label: "§1.1–1.4", book: "t", index: 1 });
    expect(afterReadTitle(item.title)).toBe("课后读 · §1.1–1.4 · CTM");
  });

  it("still parses the old 讲后读 · X · Y data and shows it as 课后读", () => {
    const item = {
      slug: "ctm#讲后读-t-1",
      title: "讲后读 · §1.1–1.4 · CTM",
      book: "t",
      index: 1,
    };
    expect(afterReadEntry(item)).toEqual({ slug: "ctm", label: "§1.1–1.4", book: "t", index: 1 });
    expect(afterReadTitle(item.title)).toBe("课后读 · §1.1–1.4 · CTM");
  });

  it("writes new book-page items with the 课后读 title but the old slug", () => {
    const item = bookAfterReadItem({ slug: "epp" }, { index: 2, label: "§2.1", course: "discrete" }, "离散");
    expect(item.slug).toBe("discrete#讲后读-epp-2");
    expect(item.title).toBe("课后读 · §2.1 · 离散");
  });
});
