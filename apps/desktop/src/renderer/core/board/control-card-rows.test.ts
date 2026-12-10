import { describe, expect, it } from "vitest";
import type { ShelfBook, ShelfToday } from "@shared/data-protocol.js";
import { afterReadEntry, afterReadTitle, bookAfterReadItem, shelfRows } from "./control-card-rows.js";

describe("afterRead titles", () => {
  it("parses a new 课后读 title and shows it unchanged", () => {
    const item = {
      slug: "ctm#讲后读-t-1",
      title: "课后读 · §1.1–1.4 · CTM",
      book: "t",
      index: 1,
    };
    expect(afterReadEntry(item)).toEqual({
      slug: "ctm",
      label: "§1.1–1.4",
      course: "ctm",
      index: 1,
      book: "t",
    });
    expect(afterReadTitle(item.title)).toBe("课后读 · §1.1–1.4 · CTM");
  });

  it("still parses the old 讲后读 · X · Y data and shows it as 课后读", () => {
    const item = {
      slug: "ctm#讲后读-t-1",
      title: "讲后读 · §1.1–1.4 · CTM",
      book: "t",
      index: 1,
    };
    expect(afterReadEntry(item)).toEqual({
      slug: "ctm",
      label: "§1.1–1.4",
      course: "ctm",
      index: 1,
      book: "t",
    });
    expect(afterReadTitle(item.title)).toBe("课后读 · §1.1–1.4 · CTM");
  });

  it("parses a course with no linked book: book is null, the row still writes", () => {
    const item = { slug: "discrete#讲后读-x-3", title: "课后读 · §3.1 · 离散", index: 3 };
    expect(afterReadEntry(item)).toEqual({
      slug: "discrete",
      label: "§3.1",
      course: "discrete",
      index: 3,
      book: null,
    });
  });

  it("returns null without the `#讲后读-` mark or the index", () => {
    const base = { slug: "ctm#讲后读-t-1", title: "课后读 · §1 · CTM", book: "t", index: 1 };
    expect(afterReadEntry({ ...base, slug: "ctm" })).toBeNull();
    expect(afterReadEntry({ slug: base.slug, title: base.title, book: base.book })).toBeNull();
  });

  it("writes new book-page items with the 课后读 title but the old slug", () => {
    const item = bookAfterReadItem({ slug: "epp" }, { index: 2, label: "§2.1", course: "discrete" }, "离散");
    expect(item.slug).toBe("discrete#讲后读-epp-2");
    expect(item.title).toBe("课后读 · §2.1 · 离散");
  });
});

describe("shelfRows 的陪读动作", () => {
  const book: ShelfBook = {
    slug: "epp",
    title: "Discrete Mathematics with Applications",
    short: "Epp",
    slot: "planned",
    mode: "self",
    cards: "off",
    digests: [],
    digestSeenToday: false,
    subject: null,
    days: null,
    limit: null,
    nextDay: null,
    total: 81,
    position: 1,
    chunk: { index: 2, title: "Ch1 §1.1–1.4", from: 10, to: 18 },
    coreOverlap: null,
    doneToday: false,
    doneChunk: null,
    resumedToday: false,
    plannedEnd: "2027-01-28",
    end: "2027-01-28",
    late: 0,
    afterReads: [],
  };

  it("names the book's slug and short on the 陪读 action", () => {
    const shelf: ShelfToday = { planned: book, guided: [], free: null };
    const rows = shelfRows(shelf);
    expect(rows[0]?.side?.action).toMatchObject({ kind: "accompany", book: { slug: "epp", short: "Epp" } });
  });
});
