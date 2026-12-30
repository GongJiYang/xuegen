import { describe, expect, it } from "vitest";
import { canvasStrings } from "./strings.js";

describe("canvas teach original labels", () => {
  it("uses 原书 only for books and 原文 for papers, web pages and articles", () => {
    expect(canvasStrings.teachOpenOriginal("p.12–13", "book")).toBe("看原书 p.12–13");
    expect(canvasStrings.teachOpenOriginal(null, "book")).toBe("看原书");
    expect(canvasStrings.teachOpenOriginal("p.12–13", "paper")).toBe("看原文 p.12–13");
    expect(canvasStrings.teachOpenOriginal("p.12–13", "web")).toBe("看原文 p.12–13");
    expect(canvasStrings.teachOpenOriginal("p.12–13", "article")).toBe("看原文 p.12–13");
    expect(canvasStrings.teachOpenOriginal(null, "paper")).toBe("看原文");
    expect(canvasStrings.teachOpenOriginal(null, "web")).toBe("看原文");
    expect(canvasStrings.teachOpenOriginal(null, "article")).toBe("看原文");
    expect(canvasStrings.teachOpenOriginal("p.12–13")).toBe("看原文 p.12–13");
  });

  it("uses the undo step names and messages", () => {
    expect(canvasStrings.undoStepName).toEqual({
      move: "移动",
      remove: "删除",
      link: "连线",
      color: "上色",
      note: "新建笔记",
      edit: "改笔记",
      tidy: "整理",
      material: "放资料",
    });
    expect(canvasStrings.undoDone("移动")).toBe("撤回了：移动");
    expect(canvasStrings.redoDone("移动")).toBe("重做了：移动");
    expect(canvasStrings.undoDone("整理") + canvasStrings.undoPartialSuffix).toBe("撤回了：整理（后来改过的没动）");
    expect(canvasStrings.undoBlocked("放资料")).toBe("没撤回：放资料之后又有新改动");
    expect(canvasStrings.redoBlocked("放资料")).toBe("没重做：放资料之后又有新改动");
  });

  it("uses the same wording for skeleton reading text", () => {
    expect(canvasStrings.teachReading("p.12–18", "book")).toBe("在读原书 p.12–18…");
    expect(canvasStrings.teachReading(null, "book")).toBe("在读原书…");
    expect(canvasStrings.teachReading("p.12–18", "paper")).toBe("在读原文 p.12–18…");
    expect(canvasStrings.teachReading("p.12–18", "web")).toBe("在读原文 p.12–18…");
    expect(canvasStrings.teachReading("p.12–18", "article")).toBe("在读原文 p.12–18…");
    expect(canvasStrings.teachReading(null, "paper")).toBe("在读原文…");
  });
});
