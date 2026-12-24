import { describe, expect, it } from "vitest";
import { emptyRest, type CanvasDoc, type CanvasDocEdge, type CanvasDocNode } from "@shared/canvas-doc.js";
import { aiLinkOther, aiLinksByNode, truncateLinkTitle, whyAnchor } from "./link-view.js";

function node(id: string, title: string, over: Partial<CanvasDocNode> = {}): CanvasDocNode {
  return {
    id,
    type: "text",
    x: 0,
    y: 0,
    width: 340,
    height: 80,
    text: id,
    xuegen: {
      kind: "card",
      card: { n: 1, total: 1, title, covers: [], paragraphs: ["正文"], terms: [] },
      summary: "",
      source: { material: "m1", section: "s1", title: "节" },
      at: "t1",
    },
    ...over,
  };
}

function edge(
  id: string,
  fromNode: string,
  toNode: string,
  over: Partial<CanvasDocEdge> = {},
): CanvasDocEdge {
  return {
    id,
    fromNode,
    toNode,
    label: id,
    color: "6",
    xuegen: { by: "ai", why: "理由", at: "2026-12-22T10:00:00.000Z" },
    ...over,
  };
}

function doc(nodes: CanvasDocNode[], edges: CanvasDocEdge[]): CanvasDoc {
  return {
    nodes,
    edges,
    xuegen: { version: 1, title: "画布", subject: null, created: "c", updated: "u" },
    rest: emptyRest(),
  };
}

describe("link view", () => {
  it("maps both ends of ai links to the newest label, other title and total count", () => {
    const d = doc(
      [node("old", "旧卡"), node("mid", "中间卡"), node("new", "新卡")],
      [
        edge("e1", "old", "new", {
          label: "旧线",
          xuegen: { by: "ai", why: "旧理由", at: "2026-12-22T09:00:00.000Z" },
        }),
        edge("e2", "mid", "new", {
          label: "新线",
          xuegen: { by: "ai", why: "新理由", at: "2026-12-22T11:00:00.000Z" },
        }),
        { id: "u1", fromNode: "old", toNode: "mid", label: "手连", xuegen: { by: "user" } },
      ],
    );
    const map = aiLinksByNode(d);
    expect(map.get("new")).toEqual({
      edgeId: "e2",
      label: "新线",
      otherId: "mid",
      otherTitle: "中间卡",
      count: 2,
    });
    expect(map.get("mid")).toMatchObject({ edgeId: "e2", otherId: "new", otherTitle: "新卡", count: 1 });
    expect(map.get("old")).toMatchObject({ edgeId: "e1", otherId: "new", otherTitle: "新卡", count: 1 });
  });

  it("picks the opposite end for a card badge and the old end for the line label", () => {
    const e = edge("e1", "old", "new");
    expect(aiLinkOther(e, null)).toBe("old");
    expect(aiLinkOther(e, "new")).toBe("old");
    expect(aiLinkOther(e, "old")).toBe("new");
  });

  it("truncates long titles at 12 characters with an ellipsis", () => {
    expect(truncateLinkTitle("一二三四五六七八九十十一")).toBe("一二三四五六七八九十十一");
    expect(truncateLinkTitle("一二三四五六七八九十十一十二")).toBe("一二三四五六七八九十十…");
  });

  it("anchors the why card above the midpoint when it fits on screen", () => {
    const anchor = whyAnchor({
      mid: { x: 400, y: 300 },
      size: { w: 320, h: 200 },
      viewport: { w: 800, h: 600 },
      insets: { top: 56, right: 16, bottom: 120, left: 16 },
    });
    expect(anchor).toEqual({ left: 400, top: 300 });
    expect(anchor.left - 160).toBe(240);
    expect(anchor.top - 8 - 200).toBe(92);
  });

  it("clamps the why card inside the visible area when the midpoint is off the top-left", () => {
    const anchor = whyAnchor({
      mid: { x: 10, y: 10 },
      size: { w: 320, h: 200 },
      viewport: { w: 800, h: 600 },
      insets: { top: 56, right: 16, bottom: 120, left: 16 },
    });
    expect(anchor.left - 160).toBe(16);
    expect(anchor.top - 8 - 200).toBe(56);
  });

  it("clamps the why card inside the visible area when the midpoint is off the bottom-right", () => {
    const anchor = whyAnchor({
      mid: { x: 790, y: 590 },
      size: { w: 320, h: 200 },
      viewport: { w: 800, h: 600 },
      insets: { top: 56, right: 16, bottom: 120, left: 16 },
    });
    expect(anchor.left - 160).toBe(464);
    expect(anchor.top - 8 - 200).toBe(280);
  });

  it("anchors the why card 8px below a card badge aligned to its right edge when it fits", () => {
    const anchor = whyAnchor({
      badge: { left: 400, right: 500, top: 60, bottom: 80 },
      size: { w: 320, h: 200 },
      viewport: { w: 800, h: 600 },
      insets: { top: 56, right: 16, bottom: 120, left: 16 },
    });
    expect(anchor.left - 160).toBe(180);
    expect(anchor.top - 8 - 200).toBe(88);
  });

  it("flips the why card above the badge when it does not fit below", () => {
    const anchor = whyAnchor({
      badge: { left: 400, right: 500, top: 430, bottom: 450 },
      size: { w: 320, h: 200 },
      viewport: { w: 800, h: 600 },
      insets: { top: 56, right: 16, bottom: 120, left: 16 },
    });
    expect(anchor.left - 160).toBe(180);
    expect(anchor.top - 8 - 200).toBe(222);
  });

  it("clamps the why card to the right inset when the badge touches the right edge", () => {
    const anchor = whyAnchor({
      badge: { left: 700, right: 790, top: 100, bottom: 120 },
      size: { w: 320, h: 200 },
      viewport: { w: 800, h: 600 },
      insets: { top: 56, right: 16, bottom: 120, left: 16 },
    });
    expect(anchor.left - 160).toBe(464);
    expect(anchor.top - 8 - 200).toBe(128);
  });
});
