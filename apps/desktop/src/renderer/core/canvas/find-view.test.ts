import { describe, expect, it } from "vitest";
import { emptyCanvasDoc, emptyRest, type CanvasDoc, type CanvasDocNode } from "@shared/canvas-doc.js";
import { findStrings } from "./find-strings.js";
import { findExcludeOf, findMetaLine, findPlacement, findSubtitleOf } from "./find-view.js";
import type { FindItem } from "@shared/canvas-find.js";

const NOW = "2026-12-22T09:00:00.000Z";

function docWith(nodes: CanvasDocNode[]): CanvasDoc {
  const doc = emptyCanvasDoc({ title: "画布", subject: null, now: NOW });
  return { ...doc, nodes, edges: [], rest: emptyRest() };
}

function node(id: string, x: number, y: number, width: number, height: number): CanvasDocNode {
  return {
    id,
    type: "text",
    x,
    y,
    width,
    height,
    text: id,
    xuegen: { kind: "note", shape: "box" },
  };
}

function item(over: Partial<FindItem> = {}): FindItem {
  return {
    id: "a1",
    kind: "article",
    title: "标题",
    why: "好懂",
    canAdd: true,
    url: "https://example.com/a1",
    ...over,
  };
}

describe("find-view", () => {
  it("meta line uses kind words and skips missing fields", () => {
    expect(findMetaLine(item({ kind: "article", site: "某站", byline: "作者", year: 2024, minutes: 12 }))).toBe(
      "文章 · 某站 · 作者 · 2024 · 约 12 分钟",
    );
    expect(findMetaLine(item({ kind: "discussion", site: "", byline: "某人" }))).toBe("讨论 · 某人");
    expect(findMetaLine(item({ kind: "paper", year: 2020 }))).toBe("论文 · 2020");
    expect(findMetaLine(item({ kind: "book", minutes: 5 }))).toBe("书 · 约 5 分钟");
    expect(findMetaLine(item({ kind: "own" }))).toBe(findStrings.kinds.own);
  });

  it("exclude collects ids, urls, files and node ids without duplicates", () => {
    expect(
      findExcludeOf([
        item({ id: "a1", url: "https://example.com/a1" }),
        item({ id: "a2", url: "https://example.com/a1", file: "raw/a.pdf", nodeId: "m1" }),
        item({ id: "a1", url: "https://example.com/b" }),
      ]),
    ).toEqual(["a1", "https://example.com/a1", "a2", "raw/a.pdf", "m1", "https://example.com/b"]);
  });

  it("subtitle says which card or which text", () => {
    expect(findSubtitleOf({ text: "", sourceTitle: "闭包" })).toBe(findStrings.forCard("闭包"));
    expect(findSubtitleOf({ text: "好懂的入门", sourceTitle: "闭包" })).toBe(
      findStrings.forText("好懂的入门"),
    );
  });

  it("places to the right of the card with 24 gap and avoids existing cards", () => {
    const doc = docWith([
      node("c1", 0, 0, 480, 200),
      node("o1", 504, 0, 320, 200),
    ]);
    expect(findPlacement({ doc, nodeId: "c1" })).toEqual({ x: 848, y: 0 });
    expect(findPlacement({ doc: docWith([node("c1", 100, 50, 480, 200)]), nodeId: "c1" })).toEqual({
      x: 604,
      y: 50,
    });
  });

  it("places in the middle of the visible area when no card is selected", () => {
    const doc = docWith([]);
    expect(
      findPlacement({
        doc,
        nodeId: null,
        view: { x: 100, y: 50, scale: 1 },
        viewport: { w: 800, h: 600 },
      }),
    ).toEqual({ x: 120, y: 130 });
  });
});
