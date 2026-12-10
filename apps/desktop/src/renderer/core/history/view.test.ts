import { describe, expect, it } from "vitest";
import type { HistoryEntry } from "@shared/history.js";
import {
  historyDays,
  manualRows,
  undoConfirm,
  type HistoryContext,
} from "./view.js";

function entry(over: Partial<HistoryEntry> = {}): HistoryEntry {
  return {
    id: "a1b2c3d4",
    at: "2026-11-17T18:46:25+08:00",
    verb: "收课",
    slug: "ctm",
    text: "收课 ctm 2026-11-17",
    manual: false,
    added: { concepts: 0, cards: 0 },
    undoable: true,
    blocked: null,
    ...over,
  };
}

const ctx: HistoryContext = {
  today: "2026-11-18",
  tzOffsetMinutes: -480,
  names: { ctm: "CTM", "discrete-math-epp": "离散" },
  books: { epp: "Epp" },
};

const DAY = { date: "2026-11-17", label: "昨天 · 11-17 周二" };

describe("historyDays", () => {
  it("lists a course close with its added concept pages", () => {
    const days = historyDays([entry({ added: { concepts: 3, cards: 0 } })], ctx);
    expect(days).toEqual([
      {
        ...DAY,
        rows: [
          {
            ids: ["a1b2c3d4"],
            time: "18:46",
            title: "收课 · CTM",
            note: "新写 3 张概念页",
            undoable: true,
            hint: "",
          },
        ],
        minor: [],
      },
    ]);
  });

  it("joins concepts and cards in the note", () => {
    const days = historyDays([entry({ added: { concepts: 2, cards: 6 } })], ctx);
    expect(days[0]?.rows[0]?.note).toBe("新写 2 张概念页，6 张卡片");
  });

  it("explains only a later blocking change", () => {
    const later = historyDays([entry({ undoable: false, blocked: "later" })], ctx);
    expect(later[0]?.rows[0]).toMatchObject({ undoable: false, hint: "已被后面的改动盖过" });
    for (const blocked of ["kind", "empty"] as const) {
      const days = historyDays([entry({ undoable: false, blocked })], ctx);
      expect(days[0]?.rows[0]).toMatchObject({ undoable: false, hint: "" });
    }
  });

  it("merges consecutive same-minute plan changes into one row", () => {
    const plans = [
      { id: "p1", slug: "discrete-math-epp" },
      { id: "p2", slug: "ctm" },
      { id: "p3", slug: "c-language" },
      { id: "p4", slug: "algorithms-sedgewick" },
    ].map(({ id, slug }) =>
      entry({
        id,
        at: "2026-11-17T09:19:12+08:00",
        verb: "计划",
        slug,
        text: `计划 ${slug} 2026-11-18`,
      }),
    );
    const days = historyDays(plans, ctx);
    expect(days[0]?.rows).toEqual([
      {
        ids: ["p1", "p2", "p3", "p4"],
        time: "09:19",
        title: "改计划 · 离散、CTM、c-language、algorithms-sedgewick",
        note: "4 门一起",
        undoable: true,
        hint: "",
      },
    ]);
  });

  it("marks a merged row unundoable when any entry is blocked later", () => {
    const plans = ["p1", "p2"].map((id, index) =>
      entry({
        id,
        at: "2026-11-17T09:19:12+08:00",
        verb: "计划",
        slug: index === 0 ? "ctm" : "discrete-math-epp",
        text: "计划 x 2026-11-18",
        undoable: index === 0,
        blocked: index === 0 ? "later" : null,
      }),
    );
    expect(historyDays(plans, ctx)[0]?.rows[0]).toMatchObject({
      undoable: false,
      hint: "已被后面的改动盖过",
    });
  });

  it("puts shelf actions under minor, grouped by verb", () => {
    const shelf = [
      entry({ id: "s1", at: "2026-11-17T20:00:00+08:00", verb: "排课后读", slug: "epp", text: "排课后读 epp" }),
      entry({ id: "s2", at: "2026-11-17T19:00:00+08:00", verb: "排课后读", slug: "epp", text: "排课后读 epp" }),
      entry({ id: "s3", at: "2026-11-17T18:00:00+08:00", verb: "排课后读", slug: "epp", text: "排课后读 epp" }),
      entry({ id: "s4", at: "2026-11-17T17:00:00+08:00", verb: "恢复", slug: "epp", text: "恢复 epp" }),
    ];
    const days = historyDays(shelf, ctx);
    expect(days[0]?.rows).toEqual([]);
    expect(days[0]?.minor.map((group) => group.label)).toEqual(["排课后读 3 次", "恢复 1 次"]);
    expect(days[0]?.minor[0]?.rows[0]).toMatchObject({ title: "排课后读 · Epp" });
  });

  it("reads a 课后读 commit against the course page when the slug is a course", () => {
    const done = historyDays(
      [
        entry({
          verb: "课后读",
          slug: "discrete-math-epp",
          text: "课后读 discrete-math-epp 2026-12-10",
        }),
      ],
      ctx,
    );
    expect(done[0]?.minor.map((group) => group.label)).toEqual(["读完课后读 1 次"]);
    expect(done[0]?.minor[0]?.rows[0]).toMatchObject({ title: "读完课后读 · 离散" });
  });

  it("keeps an old book-slug 课后读 commit on the book name", () => {
    const done = historyDays(
      [entry({ verb: "课后读", slug: "epp", text: "课后读 epp 2026-11-12" })],
      ctx,
    );
    expect(done[0]?.minor[0]?.rows[0]).toMatchObject({ title: "读完课后读 · Epp" });
  });

  it("keeps manual changes out of days and returns them newest first", () => {
    const manual = [
      entry({ id: "m1", at: "2026-11-17T18:00:00+08:00", verb: null, slug: null, text: "改个名字", manual: true }),
      entry({ id: "m2", at: "2026-11-16T18:00:00+08:00", verb: null, slug: null, text: "补一条记录", manual: true }),
    ];
    expect(historyDays(manual, ctx)).toEqual([]);
    expect(manualRows(manual, ctx)).toEqual([
      { ids: ["m1"], time: "18:00", title: "改个名字", note: "", undoable: false, hint: "" },
      { ids: ["m2"], time: "18:00", title: "补一条记录", note: "", undoable: false, hint: "" },
    ]);
  });

  it("drops 每日必做 ticks and edits from the manual list", () => {
    const manual = [
      entry({ id: "r1", at: "2026-11-17T18:00:00+08:00", verb: null, slug: null, text: "每日必做：勾了「练字」", manual: true }),
      entry({ id: "m1", at: "2026-11-17T09:00:00+08:00", verb: null, slug: null, text: "改个名字", manual: true }),
    ];
    expect(manualRows(manual, ctx).map((item) => item.ids[0])).toEqual(["m1"]);
  });

  it("orders days and rows newest first and labels today", () => {
    const days = historyDays(
      [
        entry({ id: "old", at: "2026-11-16T10:00:00+08:00", verb: "停用", text: "停用 ctm" }),
        entry({ id: "new", at: "2026-11-18T10:00:00+08:00", verb: "收课", text: "收课 ctm" }),
      ],
      ctx,
    );
    expect(days.map((day) => day.label)).toEqual(["今天 · 11-18 周三", "11-16 周一"]);
    expect(days[0]?.rows[0]?.ids).toEqual(["new"]);
  });

  it("labels the day before across a month boundary", () => {
    const days = historyDays([entry({ at: "2026-11-30T10:00:00+08:00" })], { ...ctx, today: "2026-12-01" });
    expect(days[0]?.label).toBe("昨天 · 11-30 周一");
  });

  it("draws every verb's title", () => {
    const cases: [Partial<HistoryEntry>, string][] = [
      [{ verb: "收课", slug: "ctm" }, "收课 · CTM"],
      [{ verb: "计划", slug: "ctm" }, "改计划 · CTM"],
      [{ verb: "顺延", slug: "ctm" }, "顺延 · CTM"],
      [{ verb: "开周期", slug: "C2" }, "开周期 · C2"],
      [{ verb: "自报", slug: "discrete-math-epp" }, "自报学过 · 离散"],
      [{ verb: "存档点", slug: "ctm" }, "存档 · CTM"],
      [{ verb: "偏好", slug: "discrete-math", text: "偏好 discrete-math 删一条" }, "删偏好 · discrete-math"],
      [{ verb: "偏好", slug: "ctm", text: "偏好 ctm 2026-11-17" }, "记偏好 · CTM"],
      [
        { verb: "卡片", slug: null, text: "卡片：离散 谓词与量词（D4，6 张）" },
        "做卡片 · 离散 谓词与量词（D4，6 张）",
      ],
      [{ verb: "卡片", slug: null, text: "卡片 2026-11-17" }, "做卡片"],
      [{ verb: "停用", slug: "ctm" }, "停用 · CTM"],
      [{ verb: "恢复", slug: "ctm" }, "恢复 · CTM"],
      [{ verb: "撤销收课", slug: "ctm", text: "撤销 收课 ctm 2026-11-17" }, "撤销 · 收课 · CTM"],
      [
        { verb: "撤销计划", slug: "ctm、discrete-math-epp", text: "撤销计划 ctm、discrete-math-epp" },
        "撤销 · 改计划 · CTM、离散",
      ],
      [{ verb: "撤销", slug: null, text: "撤销 收课 ctm 2026-11-17" }, "撤销 · 收课 · CTM"],
    ];
    for (const [over, title] of cases) {
      const days = historyDays([entry(over)], ctx);
      expect(days[0]?.rows[0]?.title).toBe(title);
    }
    const shelf = historyDays([entry({ verb: "排课后读", slug: "epp", text: "排课后读 epp" })], ctx);
    expect(shelf[0]?.minor[0]?.rows[0]?.title).toBe("排课后读 · Epp");
  });
});

describe("undoConfirm", () => {
  it("explains what a course close keeps", () => {
    const entries = [entry({ added: { concepts: 3, cards: 0 } })];
    const row = historyDays(entries, ctx)[0]!.rows[0]!;
    expect(undoConfirm(row, entries, ctx)).toEqual({
      title: "撤销「收课 · CTM」？",
      body: ["课程页退回到 11-17 18:46 收课前：这次勾的课次不再算学过。", "这次新写的 3 张概念页保留，要删在聊天里说。"],
    });
    const both = [entry({ id: "b", added: { concepts: 2, cards: 6 } })];
    expect(undoConfirm(historyDays(both, ctx)[0]!.rows[0]!, both, ctx).body[1]).toBe(
      "这次新写的 2 张概念页和 6 张卡片保留，要删在聊天里说。",
    );
    const cards = [entry({ id: "c", added: { concepts: 0, cards: 6 } })];
    expect(undoConfirm(historyDays(cards, ctx)[0]!.rows[0]!, cards, ctx).body[1]).toBe(
      "这次新写的 6 张卡片保留，要删在聊天里说。",
    );
  });

  it("names the earliest time and the right page", () => {
    const plan = [entry({ verb: "计划", slug: "ctm", text: "计划 ctm 2026-11-18" })];
    plan[0]!.at = "2026-11-16T09:19:00+08:00";
    expect(undoConfirm(historyDays(plan, ctx)[0]!.rows[0]!, plan, ctx).body).toEqual([
      "排期退回到 11-16 09:19 之前。",
    ]);
    const cards = [entry({ verb: "卡片", slug: null, text: "卡片 2026-11-17", at: "2026-11-17T10:41:00+08:00" })];
    expect(undoConfirm(historyDays(cards, ctx)[0]!.rows[0]!, cards, ctx).body).toEqual([
      "卡片页退回到 11-17 10:41 之前；Anki 里已同步的卡不动，要删在 Anki 里删。",
    ]);
    const pref = [entry({ verb: "偏好", slug: "ctm", text: "偏好 ctm 2026-11-17" })];
    expect(undoConfirm(historyDays(pref, ctx)[0]!.rows[0]!, pref, ctx).body).toEqual([
      "讲解偏好退回到这次改动前。",
    ]);
    const save = [entry({ verb: "存档点", slug: "ctm" })];
    expect(undoConfirm(historyDays(save, ctx)[0]!.rows[0]!, save, ctx).body).toEqual([
      "课程页的存档点退回到这次之前。",
    ]);
    const shelf = [entry({ verb: "读书", slug: "epp", text: "读书 epp" })];
    const shelfRow = historyDays(shelf, ctx)[0]!.minor[0]!.rows[0]!;
    expect(undoConfirm(shelfRow, shelf, ctx).body).toEqual(["书房里这本书的记录退回到这次改动前。"]);
  });
});
