import { describe, expect, it } from "vitest";
import { isHostToAgentMessage } from "./protocol.js";
import {
  FIND_ITEMS_MAX,
  FIND_WHY_MAX,
  cleanFindItems,
  isCanvasFindRequest,
  type CanvasFindRequest,
} from "./canvas-find.js";

const request: CanvasFindRequest = {
  type: "canvas-find",
  requestId: "r1",
  canvasId: "2026-12-22-01",
  nodeId: "c1",
  text: "",
  prefer: "auto",
  exclude: [],
};

describe("canvas-find protocol", () => {
  it("exports limits", () => {
    expect(FIND_ITEMS_MAX).toBe(3);
    expect(FIND_WHY_MAX).toBe(60);
  });

  it("accepts valid requests through the guard and protocol", () => {
    expect(isCanvasFindRequest(request)).toBe(true);
    expect(isCanvasFindRequest({ ...request, nodeId: null, text: "闭包是什么", prefer: "article" })).toBe(true);
    expect(isCanvasFindRequest({ ...request, prefer: "paper", exclude: ["https://a.example/1", "p1"] })).toBe(true);
    expect(isHostToAgentMessage(request)).toBe(true);
  });

  it("rejects bad shapes, long text, empty text without node and too many excludes", () => {
    const invalid: unknown[] = [
      null,
      {},
      { ...request, extra: true },
      { ...request, type: "other" },
      { ...request, requestId: "" },
      { ...request, requestId: "  " },
      { ...request, canvasId: "bad/id" },
      { ...request, nodeId: "" },
      { ...request, nodeId: 1 },
      { ...request, nodeId: null, text: "   " },
      { ...request, text: "字".repeat(501) },
      { ...request, prefer: "video" },
      { ...request, exclude: "x" },
      { ...request, exclude: [1] },
      { ...request, exclude: Array.from({ length: 61 }, (_, index) => `e${index}`) },
      { ...request, text: 1 },
    ];
    for (const item of invalid) {
      expect(isCanvasFindRequest(item), JSON.stringify(item)).toBe(false);
      expect(isHostToAgentMessage(item), JSON.stringify(item)).toBe(false);
    }
  });
});

describe("cleanFindItems", () => {
  const good = {
    id: "a1",
    kind: "article",
    title: "好懂的文章",
    site: "个人博客",
    byline: "作者",
    year: 2024,
    minutes: 8,
    why: "先看这篇",
    url: "https://example.com/a1",
    canAdd: true,
  };

  it("keeps valid http/https items and trims fields", () => {
    const items = cleanFindItems([good, { ...good, id: "a2", url: "http://example.com/a2", title: " 另一篇 " }]);
    expect(items).toHaveLength(2);
    expect(items[1]).toMatchObject({ id: "a2", title: "另一篇" });
  });

  it("drops missing title, invalid urls and canAdd without url or file", () => {
    const items = cleanFindItems([
      { ...good, id: "no-title", title: "  " },
      { ...good, id: "ftp", url: "ftp://example.com/a" },
      { ...good, id: "js", url: "javascript:alert(1)" },
      { ...good, id: "bad-url", url: "not a url" },
      { ...good, id: "no-link", url: undefined, canAdd: true },
      { ...good, id: "book", url: undefined, canAdd: false, kind: "book" },
      { ...good, id: "own", url: undefined, file: "raw/articles/a.md", kind: "own", canAdd: true },
    ]);
    expect(items.map((item) => item.id)).toEqual(["book", "own"]);
  });

  it("dedupes, caps at three and clips why to 60 chars", () => {
    const many = Array.from({ length: 5 }, (_, index) => ({
      ...good,
      id: `i${index}`,
      url: `https://example.com/${index}`,
      why: "字".repeat(80),
    }));
    const withDup = [...many, { ...many[0] }, { ...good, id: "dup-url", url: many[1]?.url }];
    const items = cleanFindItems(withDup);
    expect(items).toHaveLength(3);
    expect(items.map((item) => item.id)).toEqual(["i0", "i1", "i2"]);
    for (const item of items) expect([...item.why]).toHaveLength(60);
  });

  it("returns empty for non-array input and drops malformed records", () => {
    expect(cleanFindItems(null)).toEqual([]);
    expect(cleanFindItems({ items: [good] })).toEqual([]);
    expect(cleanFindItems([null, 1, "x", { ...good, kind: "podcast" }])).toEqual([]);
  });
});
