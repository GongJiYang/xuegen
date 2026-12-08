import { describe, expect, it } from "vitest";
import type { MapRoute } from "@shared/learning-map.js";
import { routeView } from "./route-view.js";

const ROUTE: MapRoute = {
  date: "2026-12-08",
  route: "计算机知识体系 v19",
  current: "C1",
  rows: [
    {
      id: "C1",
      start: "2026-11-06",
      end: "2027-01-12",
      plannedEnd: "2027-01-12",
      status: "进行中",
      recovery: false,
      when: "now",
      main: [
        { name: "离散数学", title: null, lessons: 15, done: 4 },
        { name: "编程语言与编程范式", title: null, lessons: 14, done: 3 },
      ],
      aux: ["数据结构与算法", "计算理论"],
      missing: 0,
    },
    {
      id: "恢复周",
      start: "2027-03-03",
      end: "2027-03-09",
      plannedEnd: "2027-03-09",
      status: "",
      recovery: true,
      when: "later",
      main: [],
      aux: [],
      missing: 0,
    },
    {
      id: "C2",
      start: "2027-01-13",
      end: "2027-03-02",
      plannedEnd: "2027-03-02",
      status: "未开始",
      recovery: false,
      when: "next",
      main: [
        { name: "数据结构与算法", title: "算法（第 4 版）", lessons: 16, done: null },
        { name: "C 与系统编程", title: null, lessons: null, done: null },
      ],
      aux: [],
      missing: 1,
    },
    {
      id: "C3",
      start: "2027-03-10",
      end: "2027-04-20",
      plannedEnd: "2027-04-20",
      status: "未开始",
      recovery: false,
      when: "later",
      main: [
        { name: "计算理论", title: null, lessons: null, done: null },
        { name: "计算机体系结构", title: null, lessons: null, done: null },
      ],
      aux: [],
      missing: 2,
    },
  ],
  counts: { cycles: 3, filled: 3, missing: 3 },
};

const EMPTY: MapRoute = {
  date: "2026-12-08",
  route: null,
  current: "C1",
  rows: [],
  counts: { cycles: 0, filled: 0, missing: 0 },
};

describe("routeView", () => {
  it("C1 进行中：按已学 / 总课数写估算，当前周期高亮", () => {
    const view = routeView(ROUTE);
    const c1 = view.rows[0]!;
    expect(c1.est).toBe("4/15 课；3/14 课");
    expect(c1.status).toBe("进行中 · 01-12 收尾");
    expect(c1.tone).toBe("now");
    expect(c1.when).toBe("now");
    expect(c1.mains).toBe("离散数学 · 编程语言与编程范式");
    expect(c1.aux).toBe("导读：数据结构与算法 · 计算理论");
    expect(c1.label).toBe("C1");
    expect(c1.dates).toBe("11-06 – 01-12");
    expect(c1.bar).toBe(1);
  });

  it("C2 待填：有资料的写「约 N 次课」，没资料的「待填」，条长按 16/29", () => {
    const c2 = routeView(ROUTE).rows.find((row) => row.key.startsWith("C2"))!;
    expect(c2.est).toBe("算法（第 4 版） 约 16 次课；待填");
    expect(c2.status).toBe("1 门待填");
    expect(c2.tone).toBe("warn");
    expect(c2.bar).toBeCloseTo(16 / 29);
  });

  it("恢复周整行文字，不算主项也没有条", () => {
    const recovery = routeView(ROUTE).rows.find((row) => row.recovery)!;
    expect(recovery.recovery).toBe(true);
    expect(recovery.label).toBe("恢复周 · 03-03 – 03-09");
    expect(recovery.bar).toBeNull();
  });

  it("C3 全没资料：est 为「—」，bar 为 null", () => {
    const c3 = routeView(ROUTE).rows.find((row) => row.key.startsWith("C3"))!;
    expect(c3.est).toBe("—");
    expect(c3.bar).toBeNull();
    expect(c3.status).toBe("2 门待填");
  });

  it("摘要与空路线", () => {
    expect(routeView(ROUTE).summary).toBe("按《计算机知识体系 v19》 · 3 个周期 · 已填 3 门 · 待填 3 门");
    expect(routeView(ROUTE).empty).toBe(false);
    const empty = routeView(EMPTY);
    expect(empty.empty).toBe(true);
    expect(empty.rows).toEqual([]);
    expect(empty.summary).toBe("0 个周期 · 已填 0 门");
  });
});
