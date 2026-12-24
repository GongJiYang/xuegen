import { describe, expect, it } from "vitest";
import { emptyCanvasDoc, emptyRest, type CanvasDoc, type CanvasDocNode } from "@shared/canvas-doc.js";
import { findStrings } from "./find-strings.js";
import {
  findAddedNodeId,
  findCardMaxHeight,
  findExcludeOf,
  findItemPlacement,
  findKeyOf,
  findMaterialNodeId,
  findMetaLine,
  findMetaParts,
  findPlacement,
  findSourceKey,
  findSubtitleOf,
} from "./find-view.js";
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


  it("keys small cards by canvas and original card only", () => {
    expect(findKeyOf("a", "c1")).toBe(findKeyOf("a", "c1"));
    expect(findKeyOf("a", "c1")).not.toBe(findKeyOf("a", "c2"));
    expect(findKeyOf("a", null)).not.toBe(findKeyOf("b", null));
  });

  it("meta parts keep each item whole and can be joined", () => {
    const sample = item({ site: "某站", byline: "作者", year: 2024, minutes: 15 });
    expect(findMetaParts(sample)).toEqual(["文章", "某站", "作者", "2024", "约 15 分钟"]);
    expect(findMetaLine(sample)).toBe("文章 · 某站 · 作者 · 2024 · 约 15 分钟");
  });

  it("places material below the find card using its real height, then keeps going down", () => {
    const card = { x: 100, y: 50, w: 360, h: 300 };
    expect(findItemPlacement({ card, obstacles: [] })).toEqual({ x: 100, y: 374 });
    const below = { x: 100, y: 374, w: 320, h: 100 };
    expect(findItemPlacement({ card, obstacles: [below] })).toEqual({ x: 100, y: 498 });
    const firstMaterial = { x: 100, y: 374, w: 320, h: 480 };
    expect(findItemPlacement({ card, obstacles: [firstMaterial] })).toEqual({ x: 100, y: 878 });
  });

  it("falls back to the existing right and down rule when below stays blocked", () => {
    const card = { x: 100, y: 50, w: 360, h: 300 };
    const obstacles = Array.from({ length: 40 }, (_, index) => ({
      x: 100,
      y: 374 + index * 504,
      w: 320,
      h: 480,
    }));
    expect(findItemPlacement({ card, obstacles })).toEqual({ x: 484, y: 50 });
  });

  it("clamps the find card max height to the visible area and 560", () => {
    const insets = { top: 56, bottom: 112 };
    expect(findCardMaxHeight({ viewportHeight: 600, insets, scale: 1 })).toBe(432);
    expect(findCardMaxHeight({ viewportHeight: 600, insets, scale: 2 })).toBe(216);
    expect(findCardMaxHeight({ viewportHeight: 2000, insets, scale: 1 })).toBe(560);
    expect(findCardMaxHeight({ viewportHeight: 0, insets, scale: 1 })).toBe(560);
  });

  it("keys add records by url or file and finds existing material nodes", () => {
    expect(findSourceKey(item({ url: "https://example.com/a1" }))).toBe("https://example.com/a1");
    const fileOnly = { ...item(), file: "raw/a.pdf" };
    delete fileOnly.url;
    expect(findSourceKey(fileOnly)).toBe("raw/a.pdf");
    const material = node("m1", 0, 0, 320, 240);
    material.xuegen = { kind: "material", file: "raw/a.pdf", url: "https://example.com/a1" };
    expect(findMaterialNodeId([material], item())).toBe("m1");
    const fileItem = { ...item(), file: "raw/a.pdf" };
    delete fileItem.url;
    expect(findMaterialNodeId([material], fileItem)).toBe("m1");
    const other = node("m2", 0, 0, 320, 240);
    other.xuegen = { kind: "material", file: "raw/b.pdf" };
    expect(
      findAddedNodeId([other], item(), {
        "https://example.com/a1": { status: "added", nodeId: "m2" },
      }),
    ).toBe("m2");
    expect(
      findAddedNodeId([], item(), {
        "https://example.com/a1": { status: "added", nodeId: "gone" },
      }),
    ).toBeNull();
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
