import { describe, expect, it } from "vitest";
import type { CanvasDocNode } from "@shared/canvas-doc.js";
import { pushMovesForHeightChanges, temporaryCardMoves } from "./card-push.js";

function card(id: string, x: number, y: number, height: number, over: Record<string, unknown> = {}): CanvasDocNode {
  return {
    id,
    type: "text",
    x,
    y,
    width: 480,
    height,
    text: id,
    xuegen: { kind: "card", ...over },
  };
}

function answer(id: string, x: number, y: number, height: number, over: Record<string, unknown> = {}): CanvasDocNode {
  return {
    id,
    type: "text",
    x,
    y,
    width: 340,
    height,
    text: id,
    xuegen: { kind: "answer", ...over },
  };
}

describe("card push", () => {
  it("pushes cards below in the same column one after another keeping their original gaps", () => {
    const nodes = [
      card("c1", 480, 0, 100),
      card("c2", 486, 148, 100),
      card("c3", 480, 296, 100),
      card("c4", 1056, 148, 100),
    ];
    const moves = pushMovesForHeightChanges(nodes, new Map([["c1", 200]]));
    expect([...moves.entries()]).toEqual([
      ["c2", 248],
      ["c3", 396],
    ]);
  });

  it("does not pull cards back when a card shrinks and skips moved cards", () => {
    const nodes = [
      card("c1", 480, 0, 200),
      card("c2", 480, 250, 100, { moved: true }),
      card("c3", 480, 350, 100),
    ];
    expect(pushMovesForHeightChanges(nodes, new Map([["c1", 100]])).size).toBe(0);
    const grown = pushMovesForHeightChanges(nodes, new Map([["c1", 300]]));
    expect(grown.has("c2")).toBe(false);
    expect(grown.has("c3")).toBe(false);
  });

  it("pushes an answer column below the grown answer card", () => {
    const nodes = [
      answer("a1", 1008, 0, 100),
      answer("a2", 1008, 148, 100),
    ];
    const moves = pushMovesForHeightChanges(nodes, new Map([["a1", 200]]));
    expect([...moves.entries()]).toEqual([["a2", 248]]);
  });

  it("temporary moves follow measured heights without writing anything", () => {
    const nodes = [
      card("c1", 480, 0, 100),
      card("c2", 480, 150, 100),
    ];
    const sizes = new Map([
      ["c1", { w: 480, h: 300 }],
      ["c2", { w: 480, h: 100 }],
    ]);
    expect([...temporaryCardMoves(nodes, sizes).entries()]).toEqual([["c2", 350]]);
    expect(temporaryCardMoves(nodes, new Map([["c1", { w: 480, h: 100 }]])).size).toBe(0);
  });
});
