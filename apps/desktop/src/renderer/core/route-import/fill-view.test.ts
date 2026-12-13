import { describe, expect, it } from "vitest";
import type { RouteCandidates, RouteRow, RouteShow } from "@shared/route-draft.js";
import { PRACTICE_OPTIONS, candidateRows, firstSubject, routeFillView } from "./fill-view.js";

type Material = RouteShow["materials"][number];

function row(id: string, main: string[], aux: string[]): RouteRow {
  return { id, start: "2026-01-05", end: "2026-02-22", main, aux, status: "未开始", recovery: false };
}

const EPP: Material = {
  subject: "离散数学",
  cycle: "C1",
  lessons: 15,
  weeks: null,
  title: "Epp",
  shelf: "epp",
  ref: null,
  practice: "book",
};

const CTM: Material = {
  subject: "编程范式",
  cycle: "C1",
  lessons: 14,
  weeks: null,
  title: "CTM",
  shelf: "ctm",
  ref: null,
  practice: "book",
};

const ALGORITHM: Material = {
  subject: "算法",
  cycle: null,
  lessons: 13,
  weeks: 7,
  title: "算法（第 4 版）",
  shelf: "algorithms",
  ref: null,
  practice: "book",
};

function show(overrides: Partial<RouteShow> = {}): RouteShow {
  return {
    slug: "computer-v19",
    title: "计算机知识体系 v19",
    shape: { cycleWeeks: 7, deepPerWeek: 4, recovery: { every: 2, weeks: 1 } },
    source: { ref: "539 行", lines: {}, missed: [] },
    rows: [
      row("C1", ["离散数学", "编程范式"], ["数据结构与算法", "C 与系统编程"]),
      row("C2", ["算法", "C 语言"], ["体系结构"]),
      row("C3", ["体系结构"], ["操作系统"]),
    ],
    kept: ["C1"],
    problems: [],
    notes: [],
    materials: [EPP, CTM, ALGORITHM],
    diff: { same: [], changed: [], added: [], removed: [] },
    ...overrides,
  };
}

describe("routeFillView：要填的门", () => {
  const view = routeFillView(show(), null);

  it("标题与已填几门", () => {
    expect(view.title).toBe("填学习资料");
    expect(view.sub).toBe("4 门，已填 1 门");
    expect(view.filled).toBe(1);
    expect(view.total).toBe(4);
    expect(view.canWrite).toBe(true);
    expect(view.writeLabel).toBe("写进计划（1 门）");
  });

  it("顺序按周期走，主项在前辅助在后，去重", () => {
    expect(view.order).toEqual(["算法", "C 语言", "体系结构", "操作系统"]);
  });

  it("每个未开始周期出组，同一门在两处都列、状态一致", () => {
    expect(view.groups).toEqual([
      {
        key: "C2-main",
        label: "C2 · 主项",
        items: [
          { subject: "算法", filled: true, status: "算法（第 4 版）" },
          { subject: "C 语言", filled: false, status: "待填" },
        ],
      },
      {
        key: "C2-aux",
        label: "C2 · 导读",
        items: [{ subject: "体系结构", filled: false, status: "待填" }],
      },
      {
        key: "C3-main",
        label: "C3 · 主项",
        items: [{ subject: "体系结构", filled: false, status: "待填" }],
      },
      {
        key: "C3-aux",
        label: "C3 · 导读",
        items: [{ subject: "操作系统", filled: false, status: "待填" }],
      },
    ]);
  });

  it("辅助为空就只出主项组", () => {
    const solo = show({ rows: [row("C1", ["离散数学"], []), row("C2", ["算法"], [])] });
    expect(routeFillView(solo, null).groups).toEqual([
      {
        key: "C2-main",
        label: "C2 · 主项",
        items: [{ subject: "算法", filled: true, status: "算法（第 4 版）" }],
      },
    ]);
  });

  it("在学的周期单独一段", () => {
    expect(view.kept).toEqual({ label: "C1 · 在学", subjects: "离散数学、编程范式", materials: "Epp · CTM" });
  });

  it("没有在学的周期就不出这一段", () => {
    expect(routeFillView(show({ kept: [] }), null).kept).toBeNull();
  });

  it("一门都没填就不能写", () => {
    const empty = routeFillView(show({ materials: [] }), null);
    expect(empty.filled).toBe(0);
    expect(empty.canWrite).toBe(false);
    expect(empty.writeLabel).toBe("写进计划（0 门）");
  });

  it("当前科目不在要填的门里就没有详情", () => {
    expect(view.detail).toBeNull();
    expect(routeFillView(show(), "离散数学").detail).toBeNull();
  });
});

describe("routeFillView：一门的详情", () => {
  it("主项优先定角色，估课次按角色那个周期", () => {
    const detail = routeFillView(show(), "算法").detail;
    expect(detail).toEqual({
      subject: "算法",
      role: "C2 主项",
      material: ALGORITHM,
      estimate: "约 13 次课，约 7 周。开 C2 时由「开周期」建课排期，日期以排期为准。",
      hasPrev: false,
      hasNext: true,
    });
  });

  it("在 C2 是辅助、C3 是主项时先找主项", () => {
    const detail = routeFillView(show(), "体系结构").detail;
    expect(detail?.role).toBe("C3 主项");
    expect(detail?.hasPrev).toBe(true);
    expect(detail?.hasNext).toBe(true);
  });

  it("只当辅助的那门写辅助，末一门没有下一门", () => {
    const detail = routeFillView(show(), "操作系统").detail;
    expect(detail?.role).toBe("C3 导读");
    expect(detail?.hasPrev).toBe(true);
    expect(detail?.hasNext).toBe(false);
  });

  it("没选资料时先提示选", () => {
    expect(routeFillView(show(), "体系结构").detail?.estimate).toBe("选了资料再估");
  });

  it("没有目录就估不出来", () => {
    const unknown: Material = {
      subject: "操作系统",
      cycle: "C3",
      lessons: null,
      weeks: null,
      title: "操作系统概念",
      shelf: "os",
      ref: null,
      practice: null,
    };
    const detail = routeFillView(show({ materials: [...show().materials, unknown] }), "操作系统").detail;
    expect(detail?.material).toEqual(unknown);
    expect(detail?.estimate).toBe("没有目录，估不出来；路线里显示「待估」");
  });
});

describe("candidateRows", () => {
  const found: RouteCandidates = {
    subject: "算法",
    id: "algorithms",
    reason: null,
    items: [
      {
        title: "算法（第 4 版）",
        shelf: "algorithms",
        ref: null,
        registered: true,
        hasToc: true,
        lessons: 13,
      },
      {
        title: "Introduction to Algorithms",
        shelf: null,
        ref: "raw/library/算法/CLRS.pdf",
        registered: false,
        hasToc: false,
        lessons: null,
      },
      { title: "计算理论导引", shelf: "theory", ref: null, registered: true, hasToc: false, lessons: null },
    ],
  };

  it("三种标签、key 与选中状态", () => {
    expect(candidateRows(found, ALGORITHM)).toEqual({
      rows: [
        {
          key: "algorithms",
          title: "算法（第 4 版）",
          tag: "书房有 · 有目录，约 13 次课",
          shelf: "algorithms",
          ref: null,
          registered: true,
          selected: true,
        },
        {
          key: "raw/library/算法/CLRS.pdf",
          title: "Introduction to Algorithms",
          tag: "库里有文件 · 没登记，开周期时先加书",
          shelf: null,
          ref: "raw/library/算法/CLRS.pdf",
          registered: false,
          selected: false,
        },
        {
          key: "theory",
          title: "计算理论导引",
          tag: "书房有 · 没有目录",
          shelf: "theory",
          ref: null,
          registered: true,
          selected: false,
        },
      ],
      empty: null,
    });
  });

  it("按 ref 也能认出选中", () => {
    const material: Material = { ...ALGORITHM, shelf: null, ref: "raw/library/算法/CLRS.pdf" };
    const rows = candidateRows(found, material).rows;
    expect(rows.map((item) => item.selected)).toEqual([false, true, false]);
  });

  it("没有候选就带出原因", () => {
    const none: RouteCandidates = { subject: "算法", id: null, reason: "书房里没有这门", items: [] };
    expect(candidateRows(none, null)).toEqual({ rows: [], empty: "书房里没有这门" });
  });
});

describe("PRACTICE_OPTIONS", () => {
  it("四项，顺序固定", () => {
    expect(PRACTICE_OPTIONS).toEqual([
      { value: "book", label: "书里的习题" },
      { value: "list", label: "题单" },
      { value: "tutor", label: "学根出题" },
      { value: null, label: "先不定" },
    ]);
  });
});

describe("firstSubject", () => {
  it("给了周期就找该周期第一门没填的", () => {
    expect(firstSubject(routeFillView(show(), null), "C3")).toBe("体系结构");
    expect(firstSubject(routeFillView(show(), null), "C2")).toBe("C 语言");
  });

  it("该周期都填了就回到该周期第一门", () => {
    const c = { ...ALGORITHM, subject: "C 语言" };
    const arch = { ...ALGORITHM, subject: "体系结构" };
    const view = routeFillView(show({ materials: [...show().materials, c, arch] }), null);
    expect(firstSubject(view, "C2")).toBe("算法");
  });

  it("没给周期就找全表第一门没填的", () => {
    expect(firstSubject(routeFillView(show(), null), null)).toBe("C 语言");
    expect(firstSubject(routeFillView(show(), null), "C9")).toBe("C 语言");
  });

  it("没有要填的门就是空", () => {
    const onlyKept = show({ rows: [row("C1", ["离散数学"], [])] });
    expect(firstSubject(routeFillView(onlyKept, null), null)).toBeNull();
  });
});
