import { describe, expect, it } from "vitest";
import type { ControlCardRow, ControlCardView } from "./control-card.js";
import { todayStrip, todayStripStrings } from "./today-strip.js";

function row(overrides: Partial<ControlCardRow>): ControlCardRow {
  return {
    mark: "now",
    text: "行",
    button: null,
    action: null,
    hint: null,
    ...overrides,
  };
}

function view(rows: ControlCardRow[]): ControlCardView {
  return { headline: "今天 · 周五", rows };
}

describe("todayStrip", () => {
  it("view 为 null → null", () => {
    expect(todayStrip(null)).toBeNull();
  });

  it("两条上课（第一条 done）→ lesson 取第二条", () => {
    const strip = todayStrip(
      view([
        row({ group: "lesson", mark: "done", text: "离散 D4" }),
        row({ group: "lesson", mark: "now", text: "离散 D5" }),
      ]),
    );
    expect(strip?.lesson).toBe("离散 D5");
  });

  it("只有 missed 的上课行 → lesson null", () => {
    const strip = todayStrip(view([row({ group: "lesson", mark: "plan", missed: true, text: "CTM D3" })]));
    expect(strip?.lesson).toBeNull();
  });

  it("阅读 4 行 1 行 done → {done:1,total:4}", () => {
    const strip = todayStrip(
      view([
        row({ group: "read", mark: "done" }),
        row({ group: "read", mark: "plan" }),
        row({ group: "read", mark: "plan" }),
        row({ group: "read", mark: "plan" }),
      ]),
    );
    expect(strip?.read).toEqual({ done: 1, total: 4 });
  });

  it("没有每日必做行 → routine null", () => {
    const strip = todayStrip(view([row({ group: "read", mark: "plan" })]));
    expect(strip?.routine).toBeNull();
  });

  it("headline 取 view.headline，空缺的组为 null", () => {
    const strip = todayStrip(view([]));
    expect(strip).toEqual({ headline: "今天 · 周五", lesson: null, read: null, routine: null });
  });
});

describe("todayStripStrings", () => {
  it("read(1, 4) === 阅读 1 / 4", () => {
    expect(todayStripStrings.read(1, 4)).toBe("阅读 1 / 4");
  });
});
