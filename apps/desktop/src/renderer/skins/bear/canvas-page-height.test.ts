import { renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import {
  emptyCanvasDoc,
  emptyRest,
  type CanvasDoc,
  type CanvasDocNode,
  type CanvasPatch,
} from "@shared/canvas-doc.js";
import type { CanvasSize } from "../../core/lesson-canvas/layout-scroll.js";
import { useCanvasPageCardHeight } from "./canvas-page-height.js";

const NOW = "2026-12-22T09:00:00.000Z";

function makeDoc(nodes: CanvasDocNode[]): CanvasDoc {
  const doc = emptyCanvasDoc({ title: "画布", subject: null, now: NOW });
  return { ...doc, nodes, edges: [], rest: emptyRest() };
}

function answer(id: string, x: number, y: number, height: number): CanvasDocNode {
  return {
    id,
    type: "text",
    x,
    y,
    width: 340,
    height,
    text: id,
    xuegen: {
      kind: "answer",
      answer: { question: "为什么？", title: "回答", paragraphs: ["回答正文。"] },
      summary: "回答小结",
      source: { node: "c1" },
      at: NOW,
    },
  };
}

function lesson(id: string, x: number, y: number, height: number, tries?: unknown[]): CanvasDocNode {
  return {
    id,
    type: "text",
    x,
    y,
    width: 480,
    height,
    text: id,
    xuegen: {
      kind: "card",
      card: { n: 1, total: 1, title: "讲解", paragraphs: ["正文。"], terms: [] },
      summary: "小结",
      source: { material: "m1", section: "s3", title: "Ch2" },
      at: NOW,
      ...(tries === undefined ? {} : { tries }),
    },
  };
}

function size(height: number): CanvasSize {
  return { w: 340, h: height };
}

describe("useCanvasPageCardHeight", () => {
  it("far gets estimate, near measures estimate then actual height, writes actual height once and pushes below", () => {
    const doc = makeDoc([answer("a1", 1008, 0, 444), answer("a2", 1008, 476, 444)]);
    const apply = vi.fn<(patch: CanvasPatch) => void>();
    const { rerender } = renderHook(
      ({ sizes, far }: { sizes: ReadonlyMap<string, CanvasSize>; far: boolean }) =>
        useCanvasPageCardHeight({ doc, sizes, apply, far }),
      {
        initialProps: {
          sizes: new Map([
            ["a1", size(444)],
            ["a2", size(444)],
          ]),
          far: true,
        },
      },
    );
    expect(apply).not.toHaveBeenCalled();
    rerender({
      sizes: new Map([
        ["a1", size(444)],
        ["a2", size(444)],
      ]),
      far: false,
    });
    expect(apply).not.toHaveBeenCalled();
    rerender({
      sizes: new Map([
        ["a1", size(483)],
        ["a2", size(444)],
      ]),
      far: false,
    });
    expect(apply).toHaveBeenCalledTimes(1);
    expect(apply.mock.calls[0]?.[0]).toEqual({
      setNodes: expect.arrayContaining([
        { id: "a1", height: 483 },
        { id: "a2", y: 515 },
      ]),
    });
    rerender({
      sizes: new Map([
        ["a1", size(483)],
        ["a2", size(444)],
      ]),
      far: false,
    });
    expect(apply).toHaveBeenCalledTimes(1);
  });

  it("does not write a lesson card height change without a content change", () => {
    const doc = makeDoc([lesson("c1", 480, 0, 100)]);
    const apply = vi.fn<(patch: CanvasPatch) => void>();
    const { rerender } = renderHook(
      ({ sizes }: { sizes: ReadonlyMap<string, CanvasSize> }) =>
        useCanvasPageCardHeight({ doc, sizes, apply, far: false }),
      { initialProps: { sizes: new Map([["c1", size(100)]]) } },
    );
    expect(apply).not.toHaveBeenCalled();
    rerender({ sizes: new Map([["c1", size(200)]]) });
    expect(apply).not.toHaveBeenCalled();
  });
});
