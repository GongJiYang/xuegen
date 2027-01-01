import { describe, expect, it } from "vitest";
import { railTileText } from "./rail-label.js";

describe("railTileText", () => {
  it("去掉空白后按用户看到的字取前两个", () => {
    expect(railTileText("编程语言与编程范式")).toBe("编程");
    expect(railTileText("C 与系统编程")).toBe("C与");
    expect(railTileText("Observability Engineering")).toBe("Ob");
    expect(railTileText("离散　数学")).toBe("离散");
    expect(railTileText("  线 性 代 数\n")).toBe("线性");
  });

  it("只有一个字就写一个，空名字和全是空白写省略号", () => {
    expect(railTileText("数")).toBe("数");
    expect(railTileText("")).toBe("…");
    expect(railTileText("   \t\n　")).toBe("…");
  });

  it("表情和带附加符号的字算一个", () => {
    expect(railTileText("😀数学")).toBe("😀数");
    expect(railTileText("e\u0301ab")).toBe("e\u0301a");
    expect(railTileText("⚠️数学")).toBe("⚠️数");
  });
});
