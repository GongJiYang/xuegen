import { describe, expect, it } from "vitest";
import type { CourseCompactMove, CourseCompactResult } from "@shared/course-compact.js";
import { compactSection, dayLabel } from "./view.js";

function result(moves: CourseCompactMove[], overrides: Partial<CourseCompactResult> = {}): CourseCompactResult {
  return {
    ok: true,
    today: "2026-12-08",
    keepDates: false,
    moves,
    endBefore: "2027-01-11",
    endAfter: "2027-01-06",
    freed: [],
    rows: moves.map((move) => ({
      id: move.id,
      date: move.to,
      kind: "new",
      content: `${move.id} 内容`,
      material: "—",
      doneWhen: "—",
    })),
    written: false,
    next: null,
    ...overrides,
  };
}

const DISCRETE: CourseCompactMove[] = Array.from({ length: 9 }, (_, index) => ({
  id: `D${index + 7}`,
  from: `2026-12-${String(14 + index).padStart(2, "0")}`,
  to: `2026-12-${String(9 + index).padStart(2, "0")}`,
}));

describe("dayLabel", () => {
  it("formats the date as MM-DD 周X", () => {
    expect(dayLabel("2026-12-14")).toBe("12-14 周一");
    expect(dayLabel("2027-01-06")).toBe("01-06 周三");
  });
});

describe("compactSection", () => {
  it("folds the middle and keeps the last row when more than four moves", () => {
    const section = compactSection("discrete-math", "离散数学", result(DISCRETE), true);
    expect(section.rows.map((row) => row.id)).toEqual(["D7", "D8"]);
    expect(section.folded).toBe("… D9–D14 同样往前挪");
    expect(section.tail.map((row) => row.id)).toEqual(["D15"]);
    expect(section.end).toBe("结课 01-11 → 01-06；周期不动。");
    expect(section.changed).toBe(true);
    expect(section.keepDates).toBe(false);
  });

  it("shows every row when there are at most four moves", () => {
    const section = compactSection("discrete-math", "离散数学", result(DISCRETE.slice(0, 3)), true);
    expect(section.rows.map((row) => row.id)).toEqual(["D7", "D8", "D9"]);
    expect(section.folded).toBeNull();
    expect(section.tail).toEqual([]);
  });

  it("says nothing about the end date when keepDates is set", () => {
    const section = compactSection(
      "discrete-math",
      "离散数学",
      result([], { keepDates: true, freed: ["2026-12-09"] }),
      true,
    );
    expect(section.end).toBeNull();
    expect(section.keepLabel).toBe("日期不动，空出 12-09");
  });

  it("leaves content empty when the row is missing", () => {
    const section = compactSection("discrete-math", "离散数学", result(DISCRETE.slice(0, 2), { rows: [] }), true);
    expect(section.rows.map((row) => row.content)).toEqual(["", ""]);
  });
});
