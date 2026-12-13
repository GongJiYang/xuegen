import { describe, expect, it } from "vitest";
import type { RouteDiff, RouteRow, RouteShow } from "@shared/route-draft.js";
import { routeReviewView } from "./review-view.js";

function row(id: string, main: string[], aux: string[], recovery = false): RouteRow {
  return {
    id,
    start: "2026-01-05",
    end: "2026-02-22",
    main,
    aux,
    status: recovery ? "" : "未开始",
    recovery,
  };
}

const C2 = ["数据结构与算法", "C 与系统编程"];
const C2_AUX = ["计算机体系结构", "计算理论"];

const SAME_DIFF: RouteDiff = { same: ["C2", "C3", "C4"], changed: [], added: [], removed: [] };

function show(overrides: Partial<RouteShow> = {}): RouteShow {
  return {
    slug: "computer-v19",
    title: "计算机知识体系 v19",
    shape: { cycleWeeks: 7, deepPerWeek: 4, recovery: { every: 2, weeks: 1 } },
    source: {
      ref: "539 行",
      lines: { cycles: 219, cycleWeeks: "143-156" },
      missed: ["专项主线（第 213 行起）C12 时再选"],
    },
    rows: [
      row("C1", ["离散数学", "编程语言与编程范式"], ["数据结构与算法", "C 与系统编程"]),
      row("C2", C2, C2_AUX),
      row("C3", C2, C2_AUX),
      row("C4", C2, C2_AUX),
      row("恢复周", [], [], true),
    ],
    kept: ["C1"],
    problems: [],
    notes: [],
    materials: [],
    diff: SAME_DIFF,
    ...overrides,
  };
}

describe("routeReviewView：读到的路线", () => {
  const view = routeReviewView(show());

  it("标题、副标题、保留的那句", () => {
    expect(view.title).toBe("学根读到的路线");
    expect(view.sub).toBe("计算机知识体系 v19 · 539 行");
    expect(view.kept).toBe("已经开始的 C1 不动，接受后只更新还没开始的周期。");
  });

  it("五条项的固定顺序、值与出处行号", () => {
    expect(view.items).toEqual([
      { key: "cycles", label: "周期", value: "4 个，每周期主项 2 门 + 导读 2 门", line: "第 219 行" },
      { key: "cycleWeeks", label: "周期长度", value: "7 周", line: "第 143-156 行" },
      { key: "recovery", label: "恢复周", value: "每 2 个周期后 1 周", line: null },
      { key: "deepPerWeek", label: "深度块", value: "每周 4 个", line: null },
      { key: "materials", label: "资料", value: "计划里没写书，接受后逐门填", line: null },
    ]);
  });

  it("保留的周期不参与门数一致性的判断", () => {
    const one = show({ rows: [row("C1", ["离散数学"], []), row("C2", C2, C2_AUX)] });
    expect(routeReviewView(one).items[0]?.value).toBe("2 个，每周期主项 2 门 + 导读 2 门");
  });

  it("主项门数不一致时不接每周期几门", () => {
    const uneven = show({
      rows: [row("C1", ["离散数学"], []), row("C2", C2, C2_AUX), row("C3", ["计算理论"], C2_AUX)],
    });
    expect(routeReviewView(uneven).items[0]?.value).toBe("3 个");
  });

  it("没有未开始的周期就不接每周期几门", () => {
    const keptOnly = show({ rows: [row("C1", ["离散数学"], [])] });
    expect(routeReviewView(keptOnly).items[0]?.value).toBe("1 个");
  });

  it("恢复周不排", () => {
    const none = show({ shape: { cycleWeeks: 7, deepPerWeek: 4, recovery: null } });
    expect(routeReviewView(none).items[2]?.value).toBe("不排");
  });

  it("问题决定能不能接受，提示与没读出来的原样带出", () => {
    expect(view.canAccept).toBe(true);
    const bad = show({ problems: ["C2 的周期顺序不连续（应为 C2）"], notes: ["C1 已经在学"] });
    const badView = routeReviewView(bad);
    expect(badView.canAccept).toBe(false);
    expect(badView.problems).toEqual(["C2 的周期顺序不连续（应为 C2）"]);
    expect(badView.notes).toEqual(["C1 已经在学"]);
    expect(badView.missed).toEqual(["专项主线（第 213 行起）C12 时再选"]);
  });

  it("shape 原样留给表单改数", () => {
    expect(view.shape).toEqual({ cycleWeeks: 7, deepPerWeek: 4, recovery: { every: 2, weeks: 1 } });
  });
});

describe("routeReviewView：和现在比", () => {
  it("连续的周期写成一段", () => {
    expect(routeReviewView(show()).diff).toEqual(["C2 – C4 周期、主项、导读都一样"]);
  });

  it("只有一个周期时只写编号", () => {
    const one = show({ diff: { same: ["C2"], changed: [], added: [], removed: [] } });
    expect(routeReviewView(one).diff).toEqual(["C2 周期、主项、导读都一样"]);
  });

  it("不连续就逐个列", () => {
    const gap = show({ diff: { same: ["C2", "C4"], changed: [], added: [], removed: [] } });
    expect(routeReviewView(gap).diff).toEqual(["C2、C4 周期、主项、导读都一样"]);
  });

  it("变了的主项和辅助各一行，先主项后辅助", () => {
    const changed = show({
      diff: {
        same: [],
        changed: [
          {
            id: "C12",
            main: { from: ["候选系统专项 1", "候选系统专项 2"], to: [] },
            aux: { from: [], to: ["专项主线 C12 时再选"] },
          },
        ],
        added: ["C13"],
        removed: ["C14"],
      },
    });
    expect(routeReviewView(changed).diff).toEqual([
      "C12 主项：现在是「候选系统专项 1、候选系统专项 2」，计划里是「无」",
      "C12 导读：现在是「无」，计划里是「专项主线 C12 时再选」",
      "新加：C13",
      "去掉：C14",
    ]);
  });

  it("还没有路线时只说照这份建", () => {
    const none = show({ diff: { same: [], changed: [], added: [], removed: [] } });
    expect(routeReviewView(none).diff).toEqual(["还没有路线，接受后照这份建"]);
  });
});

describe("routeReviewView：资料", () => {
  it("计划里没写书", () => {
    expect(routeReviewView(show()).items[4]?.value).toBe("计划里没写书，接受后逐门填");
  });

  it("写了书就列出来，没有书名的只写科目", () => {
    const withBooks = show({
      materials: [
        {
          subject: "数据结构与算法",
          cycle: "C2",
          lessons: 13,
          weeks: 7,
          title: "算法（第 4 版）",
          shelf: "algorithms",
          ref: null,
          practice: "book",
        },
        {
          subject: "计算理论",
          cycle: "C3",
          lessons: null,
          weeks: null,
          title: null,
          shelf: null,
          ref: "raw/library/计算理论/Sipser.pdf",
          practice: null,
        },
      ],
    });
    expect(routeReviewView(withBooks).items[4]?.value).toBe(
      "计划里写了 2 门：数据结构与算法《算法（第 4 版）》、计算理论",
    );
  });
});
