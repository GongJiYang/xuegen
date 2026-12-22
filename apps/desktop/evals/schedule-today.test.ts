import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { scheduleWithToday } from "./schedule-today.js";

const HERE = dirname(fileURLToPath(import.meta.url));
const FIXTURE = join(HERE, "..", "e2e", "fixture", "vault", "wiki", "courses", "discrete-math-epp.md");

function page(marker: string): string {
  return ["# 离散数学（Epp, 5th ed）", "", marker, "| D5 | 2026-11-16（周一） | 逻辑等价 |", ""].join("\n");
}

function markerOf(text: string): string {
  const line = text.split("\n").find((item) => item.startsWith("<!-- xuegen:schedule:start"));
  if (line === undefined) throw new Error("找不到排期标记行");
  return line;
}

describe("scheduleWithToday", () => {
  it("今天不在上课日时加进 days 并去掉结束日，其他属性不动", () => {
    const text = page("<!-- xuegen:schedule:start rest=sun days=mon,wed reviews=anki end=2026-12-20 -->");

    const result = scheduleWithToday(text, "2026-12-10");

    expect(markerOf(result)).toBe(
      "<!-- xuegen:schedule:start rest=sun days=mon,wed,thu reviews=anki -->",
    );
    expect(result.split("\n").filter((line) => line !== markerOf(result))).toEqual(
      text.split("\n").filter((line) => line !== markerOf(text)),
    );
  });

  it("今天已经是上课日时原样返回", () => {
    const text = page("<!-- xuegen:schedule:start rest=sun days=mon,wed reviews=anki -->");

    expect(scheduleWithToday(text, "2026-12-09")).toBe(text);
  });

  it("今天已经是上课日但带结束日时只去掉结束日", () => {
    const text = page("<!-- xuegen:schedule:start rest=sun days=mon,wed reviews=anki end=2026-12-20 -->");

    const result = scheduleWithToday(text, "2026-12-09");

    expect(markerOf(result)).toBe("<!-- xuegen:schedule:start rest=sun days=mon,wed reviews=anki -->");
    expect(result.split("\n").filter((line) => line !== markerOf(result))).toEqual(
      text.split("\n").filter((line) => line !== markerOf(text)),
    );
  });

  it("今天是休息日时取消休息并加进 days", () => {
    const text = page("<!-- xuegen:schedule:start rest=sun days=mon,wed -->");

    const result = scheduleWithToday(text, "2026-12-13");

    expect(markerOf(result)).toBe("<!-- xuegen:schedule:start rest=none days=sun,mon,wed -->");
  });

  it("没有 days 时只取消今天这个休息日", () => {
    const text = page("<!-- xuegen:schedule:start rest=sat,sun -->");

    const result = scheduleWithToday(text, "2026-12-13");

    expect(markerOf(result)).toBe("<!-- xuegen:schedule:start rest=sat -->");
  });

  it("没有排期标记行时原样返回", () => {
    const text = "# 离散数学\n\n| D5 | 2026-11-16（周一） | 逻辑等价 |\n";

    expect(scheduleWithToday(text, "2026-12-10")).toBe(text);
  });

  it("真夹具：只改标记行，其余逐行相同", () => {
    const text = readFileSync(FIXTURE, "utf8");

    const result = scheduleWithToday(text, "2026-12-10");

    expect(markerOf(result)).toContain("days=mon,wed,thu");
    expect(markerOf(result)).not.toContain("end=");
    const before = text.split("\n");
    const after = result.split("\n");
    expect(after).toHaveLength(before.length);
    const changed = before.map((line, index) => (line === after[index] ? null : index)).filter((index) => index !== null);
    expect(changed).toEqual([before.findIndex((line) => line.startsWith("<!-- xuegen:schedule:start"))]);
  });
});
