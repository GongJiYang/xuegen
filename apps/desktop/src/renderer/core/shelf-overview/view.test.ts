import { describe, expect, it } from "vitest";
import type { ShelfListItem } from "@shared/data-protocol.js";
import type { ShelfOverview, ShelfOverviewSection } from "@shared/shelf-overview.js";
import { bookTabs, pickBook, shelfOverviewView } from "./view.js";

const lesson = (id: string, date: string, plannedDate: string, done: boolean, skim: boolean) =>
  ({ course: "c", id, date, plannedDate, done, skim });

const BOOK: ShelfOverview = {
  slug: "bt", title: "Book Title", short: "BT", slot: "planned", status: "reading",
  today: "2026-11-30",
  axis: { from: 1, to: 100 },
  chapters: [{ label: "Ch1", page: 1 }, { label: "Ch2", page: 41 }, { label: "Ch3", page: 81 }],
  nowPage: 21, target: "2026-12-10", targetPage: 60,
  coreRead: [{ from: 1, to: 5 }],
  sections: [
    { index: 1, title: "Ch1 §1.1", from: 1, to: 20,
      lessons: [lesson("D1", "2026-11-20", "2026-11-20", true, false)],
      afterReads: [{ index: 1, label: "§1.1", pages: "1–5、8", ranges: [{ from: 1, to: 5 }, { from: 8, to: 8 }],
        course: "c", date: "2026-11-21", done: false, readOn: null }],
      blocks: { total: 2, read: 2, first: "2026-11-28", last: "2026-11-29", today: null } },
    { index: 2, title: "Ch1 §1.2", from: 21, to: 40,
      lessons: [lesson("D2", "2026-12-02", "2026-11-25", false, false)], afterReads: [],
      blocks: { total: 2, read: 0, first: "2026-11-30", last: "2026-12-01", today: { index: 3, from: 21, to: 30 } } },
    { index: 3, title: "Ch2 §2.1", from: 41, to: 60,
      lessons: [lesson("D2", "2026-12-02", "2026-11-25", false, true)], afterReads: [],
      blocks: { total: 2, read: 0, first: "2026-12-02", last: "2026-12-03", today: null } },
    { index: 4, title: "Ch3 §3.1", from: 81, to: 100, lessons: [], afterReads: [],
      blocks: { total: 2, read: 0, first: "2026-12-04", last: "2026-12-05", today: null } },
  ],
  skips: [
    { title: "Ch2 §2.2", from: 61, to: 80, dest: "C6 概率论" },
    { title: "Ch4", from: 101, to: null, dest: "C2 数据结构" },
  ],
};

const view = shelfOverviewView(BOOK);

/** Rewrite every section's blocks with `patch`, the way the reader's book page would. */
const withBlocks = (
  overview: ShelfOverview,
  patch: (blocks: ShelfOverviewSection["blocks"]) => ShelfOverviewSection["blocks"],
): ShelfOverview => ({
  ...overview,
  sections: overview.sections.map((section) => ({ ...section, blocks: patch(section.blocks) })),
});

/** Four sections of one block each: 1 read alone, 2 read and digested, 3 next, 4 not yet. */
const PROXY_BOOK: ShelfOverview = {
  ...BOOK,
  slug: "px", title: "Proxy Book", short: "PX", today: "2026-12-04",
  coreRead: [],
  sections: [
    { index: 1, title: "§1", from: 1, to: 20, lessons: [], afterReads: [],
      blocks: { total: 1, read: 1, first: "2026-12-03", last: "2026-12-03", today: null } },
    { index: 2, title: "§2", from: 21, to: 40, lessons: [], afterReads: [],
      blocks: { total: 1, read: 1, first: "2026-12-04", last: "2026-12-04", today: null } },
    { index: 3, title: "§3", from: 41, to: 60, lessons: [], afterReads: [],
      blocks: { total: 1, read: 0, first: "2026-12-05", last: "2026-12-05", today: null } },
    { index: 4, title: "§4", from: 81, to: 100, lessons: [], afterReads: [],
      blocks: { total: 1, read: 0, first: "2026-12-07", last: "2026-12-07", today: null } },
  ],
  skips: [],
};

describe("shelfOverviewView · 表", () => {
  it("names the columns of a planned book", () => {
    expect(view.columns).toEqual(["章节", "页", "主课讲", "课后读", "自己读"]);
  });

  it("fills one row per section", () => {
    expect(view.rows).toEqual([
      { key: "1", title: "Ch1 §1.1", pages: "pp.1–20", current: false, chapterStart: false, folded: true,
        lecture: { text: "D1 · 11-20", note: null, tone: "done" },
        after: { text: "☐ pp.1–5、8", note: "原排 11-21", tone: "plain" },
        self: { text: "2 段读完", note: "11-28 – 11-29", tone: "done" } },
      { key: "2", title: "Ch1 §1.2", pages: "pp.21–40", current: true, chapterStart: false, folded: false,
        lecture: { text: "D2 · 12-02", note: "原排 11-25", tone: "plain" },
        after: { text: "开课时定", note: null, tone: "mute" },
        self: { text: "今天第 3 段 · pp.21–30", note: "2 段 · 11-30 – 12-01", tone: "now" } },
      { key: "3", title: "Ch2 §2.1", pages: "pp.41–60", current: false, chapterStart: true, folded: false,
        lecture: { text: "D2 里略读", note: null, tone: "mute" },
        after: { text: "—", note: null, tone: "mute" },
        self: { text: "2 段 · 12-02 – 12-03", note: null, tone: "plain" } },
      { key: "4", title: "Ch3 §3.1", pages: "pp.81–100", current: false, chapterStart: true, folded: false,
        lecture: { text: "—", note: null, tone: "mute" },
        after: { text: "—", note: null, tone: "mute" },
        self: { text: "2 段 · 12-04 – 12-05", note: null, tone: "plain" } },
    ]);
  });

  it("folds the rows before today", () => {
    expect(view.foldCount).toBe(1);
    expect(view.foldLabel).toBe("另外 1 节");
  });

  it("lists the pages this book never reads", () => {
    expect(view.skips).toEqual([
      { title: "Ch2 §2.2", pages: "pp.61–80", text: "这本不读 · 留到 C6 概率论" },
      { title: "Ch4", pages: "pp.101 起", text: "这本不读 · 留到 C2 数据结构" },
    ]);
  });

  it("keeps only the target on the meta line", () => {
    expect(view.meta).toBe("目标 12-10");
    expect(shelfOverviewView({ ...BOOK, target: null }).meta).toBe("没设目标日期");
  });
});

describe("shelfOverviewView · 按星期读书与别的书", () => {
  it("keeps a guided book on one 按星期读 row", () => {
    const guided = shelfOverviewView({ ...BOOK, slot: "guided" });
    expect(guided.columns).toEqual(["章节", "页", "按星期读"]);
    expect(guided.rows.every((row) => row.lecture === null && row.after === null)).toBe(true);
    expect(guided.rows[1]?.self).toEqual({ text: "今天读 · pp.21–30", note: null, tone: "now" });
    expect(guided.rows[0]?.self).toEqual({ text: "读过", note: "11-28 – 11-29", tone: "done" });
    expect(guided.meta).toBe("目标 12-10");
    expect(guided.summary).toEqual([{ kind: "guided", label: "按星期读", bar: { done: 25, today: 12.5 }, chips: null, text: "2 / 8 节 · 今天读 pp.21–30", note: "预计 12-05 读完" }]);
  });

  it("drops the rows a book has no data for", () => {
    const bare = shelfOverviewView({
      ...BOOK,
      coreRead: [],
      sections: BOOK.sections.map((section) => ({ ...section, lessons: [], afterReads: [] })),
    });
    expect(bare.summary.map((row) => row.kind)).toEqual(["self"]);
    expect(bare.columns).toEqual(["章节", "页", "自己读"]);
    expect(bare.rows.every((row) => row.lecture === null && row.after === null)).toBe(true);
  });

  it("opens on the last section once everything is read", () => {
    const done = shelfOverviewView(withBlocks({ ...BOOK, nowPage: null }, (blocks) => ({ ...blocks, read: blocks.total, today: null })));
    expect(done.summary.at(-1)).toEqual({ kind: "self", label: "自己读", bar: { done: 100, today: null }, chips: null, text: "8 / 8 段 · 读完", note: null });
    expect(done.rows.map((row) => row.current)).toEqual([false, false, false, true]);
    expect(done.rows.map((row) => row.folded)).toEqual([true, true, true, false]);
    expect(done.foldCount).toBe(3);
  });

  it("says so when no block has a date yet", () => {
    const undated = shelfOverviewView(
      withBlocks({ ...BOOK, nowPage: 1 }, (blocks) => ({ ...blocks, read: 0, first: null, last: null, today: null })),
    );
    expect(undated.rows[0]?.self?.text).toBe("2 段 · 还没排日子");
    expect(undated.meta).toBe("目标 12-10");
    expect(undated.summary.at(-1)).toEqual({ kind: "self", label: "自己读", bar: { done: 0, today: null }, chips: null, text: "0 / 8 段", note: "还没排日子 · 比主课晚 20 页" });
    expect(undated.rows.map((row) => row.current)).toEqual([true, false, false, false]);
  });
});

describe("shelfOverviewView · 三行对照", () => {
  it("sums up a planned book in three rows", () => {
    expect(view.summary).toEqual([
      { kind: "lecture", label: "主课讲", bar: { done: 25, today: null }, chips: null,
        text: "讲到 p.20（D1）· 下一讲 D2 · 12-02", note: "预计 12-02 讲完" },
      { kind: "after", label: "课后读", bar: null, chips: ["owe"],
        text: "还欠 1 处 · 6 页", note: "最早原排 11-21" },
      { kind: "self", label: "自己读", bar: { done: 25, today: 12.5 }, chips: null,
        text: "2 / 8 段 · 今天第 3 段 · pp.21–30", note: "预计 12-05 读完" },
    ]);
  });

  it("names today's lesson and paints its section", () => {
    const lecture = shelfOverviewView({ ...BOOK, today: "2026-12-02" }).summary[0];
    expect(lecture).toEqual({ kind: "lecture", label: "主课讲", bar: { done: 25, today: 25 }, chips: null,
      text: "讲到 p.20（D1）· 今天 D2 讲 Ch1 §1.2", note: "预计 12-02 讲完" });
  });

  it("says when nothing is lectured yet, and when all is", () => {
    const none = shelfOverviewView({ ...BOOK, sections: BOOK.sections.map((section) => ({
      ...section, lessons: section.lessons.map((one) => ({ ...one, done: false })) })) });
    expect(none.summary[0]?.text).toBe("还没开讲 · 下一讲 D1 · 11-20");
    expect(none.summary[0]?.bar).toEqual({ done: 0, today: null });
    const all = shelfOverviewView({ ...BOOK, sections: BOOK.sections.map((section) => ({
      ...section, lessons: section.lessons.map((one) => ({ ...one, done: true })) })) });
    expect(all.summary[0]).toEqual({ kind: "lecture", label: "主课讲", bar: { done: 75, today: null }, chips: null,
      text: "讲完了（D1–D2）", note: null });
  });

  it("counts 课后读 owed, waiting for a lesson, and read", () => {
    const sections = BOOK.sections.map((section) => section.index !== 2 ? section : { ...section, afterReads: [
      { index: 2, label: "§1.2", pages: "22–24", ranges: [{ from: 22, to: 24 }], course: "c", date: "2026-11-26", done: false, readOn: null },
    ] });
    const waiting = shelfOverviewView({ ...BOOK, sections });
    expect(waiting.summary[1]).toEqual({ kind: "after", label: "课后读", bar: null, chips: ["owe", "wait"],
      text: "还欠 1 处 · 6 页", note: "最早原排 11-21 · 还有 1 处等课讲完" });
    const read = shelfOverviewView({ ...BOOK, sections: BOOK.sections.map((section) => ({
      ...section, afterReads: section.afterReads.map((row) => ({ ...row, done: true, readOn: "2026-11-29" })) })) });
    expect(read.summary[1]).toEqual({ kind: "after", label: "课后读", bar: null, chips: ["done"],
      text: "不欠 · 读过 1 处", note: null });
  });

  it("says how far 自己读 trails the lectures", () => {
    const behind = shelfOverviewView({ ...BOOK, nowPage: 1, sections: BOOK.sections.map((section) => ({
      ...section,
      blocks: { ...section.blocks, read: 0, today: section.index === 1 ? { index: 1, from: 1, to: 10 } : null },
    })) });
    expect(behind.summary[2]).toEqual({ kind: "self", label: "自己读", bar: { done: 0, today: 12.5 }, chips: null,
      text: "0 / 8 段 · 今天第 1 段 · pp.1–10", note: "预计 12-05 读完 · 比主课晚 20 页" });
  });

  it("never says 今天 for a queued book", () => {
    const queued = shelfOverviewView(withBlocks({ ...BOOK, status: "queued", nowPage: 1 },
      (blocks) => ({ ...blocks, read: 0, today: null })));
    expect(queued.summary.at(-1)).toEqual({ kind: "self", label: "自己读", bar: { done: 0, today: null }, chips: null,
      text: "排队", note: "11-28 开始 · 预计 12-05 读完" });
    expect(queued.summary.some((row) => row.text.includes("今天第"))).toBe(false);
  });

  it("marks a paused book without a finish date", () => {
    const paused = shelfOverviewView({ ...BOOK, status: "paused", sections: BOOK.sections.map((section) => ({
      ...section, blocks: { ...section.blocks, today: null } })) });
    expect(paused.summary.at(-1)).toEqual({ kind: "self", label: "自己读", bar: { done: 25, today: null }, chips: null,
      text: "2 / 8 段 · 暂停", note: null });
  });
});

describe("shelfOverviewView · 读法", () => {
  it("keeps a 跟课读 book on 主课讲 / 课后读 only", () => {
    const course = shelfOverviewView(BOOK, { mode: "course", digests: [], position: 0 });
    expect(course.columns).toEqual(["章节", "页", "主课讲", "课后读"]);
    expect(course.summary.map((row) => row.kind)).toEqual(["lecture", "after"]);
    expect(course.rows.every((row) => row.self === null)).toBe(true);
    expect(course.meta).toBe("跟课读");
  });

  it("fills a 代读 book with what has been digested", () => {
    const proxy = shelfOverviewView(PROXY_BOOK, { mode: "proxy", digests: [2], position: 2 });
    expect(proxy.columns).toEqual(["章节", "页", "代读"]);
    expect(proxy.rows.map((row) => row.self?.text)).toEqual([
      "自己读过 · 12-03",
      "✓ 要点 · 12-04",
      "下一段 · 12-05",
      "还没写",
    ]);
    expect(proxy.summary).toEqual([
      { kind: "proxy", label: "代读", bar: { done: 25, today: null }, chips: null,
        text: "要点 1 / 4 段", note: "今天第 2 段已写 · 下一段 12-05 · 预计 12-07 写完" },
    ]);
  });

  it("marks a fully digested section's cell with its newest digest for 「看要点」", () => {
    const proxy = shelfOverviewView(PROXY_BOOK, { mode: "proxy", digests: [2], position: 2 });
    expect(proxy.rows.map((row) => row.self?.digest ?? null)).toEqual([null, 2, null, null]);
    expect(proxy.short).toBe("PX");
  });

  it("draws a 自己读 book exactly as before", () => {
    expect(shelfOverviewView(BOOK, { mode: "self", digests: [], position: 0 })).toEqual(shelfOverviewView(BOOK));
  });
});

describe("book 切换", () => {
  const item = (
    slug: string,
    short: string,
    slot: ShelfListItem["slot"],
    status: ShelfListItem["status"],
    order: number | null,
  ) => ({ slug, short, slot, status, order }) as ShelfListItem;

  const list = [
    item("a", "A", "planned", "reading", 1),
    item("b", "B", "planned", "queued", 3),
    item("c", "C", "planned", "queued", 2),
    item("g", "G", "guided", "reading", 1),
    item("h", "H", "guided", "paused", 2),
    item("f", "F", "free", "reading", null),
    item("d", "D", "planned", "done", 4),
  ];
  const tabs = bookTabs(list);

  it("groups the books by slot and status", () => {
    expect(tabs).toEqual([
      { slug: "a", label: "A" },
      { slug: "g", label: "G（按星期读）" },
      { slug: "h", label: "H（按星期读 · 暂停）" },
      { slug: "f", label: "F" },
      { slug: "c", label: "C（排队）" },
      { slug: "b", label: "B（排队）" },
    ]);
  });

  it("keeps the picked book or falls back to the first one", () => {
    expect(pickBook(tabs, "f")).toBe("f");
    expect(pickBook(tabs, "zz")).toBe("a");
    expect(pickBook(tabs, null)).toBe("a");
    expect(pickBook([], "a")).toBeNull();
  });

  it("tags each book with its 读法 and groups 代读 before 跟课读", () => {
    const withMode = (
      slug: string,
      short: string,
      slot: ShelfListItem["slot"],
      status: ShelfListItem["status"],
      order: number | null,
      mode: ShelfListItem["mode"],
    ) => ({ slug, short, slot, status, order, mode }) as ShelfListItem;

    const mixed = bookTabs([
      withMode("self", "自读书", "planned", "reading", 1, "self"),
      withMode("guided", "导读书", "guided", "reading", 1, "self"),
      withMode("proxy", "代读书", "planned", "reading", 1, "proxy"),
      withMode("ctm", "CTM", "planned", "queued", 1, "course"),
      withMode("epp", "Epp", "planned", "paused", 2, "course"),
    ]);
    expect(mixed.map((tab) => tab.label)).toEqual([
      "自读书",
      "导读书（按星期读）",
      "代读书（代读）",
      "CTM（跟课读）",
      "Epp（跟课读）",
    ]);
  });
});
