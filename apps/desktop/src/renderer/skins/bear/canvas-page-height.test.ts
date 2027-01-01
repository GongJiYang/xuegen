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
import { buildFoldNode } from "@shared/canvas-fold.js";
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

function concept(id: string, x: number, y: number, height: number, open = false): CanvasDocNode {
  return {
    id,
    type: "file",
    file: `wiki/knowledge/concepts/demo/${id}.md`,
    x,
    y,
    width: 480,
    height,
    xuegen: {
      kind: "concept",
      path: `wiki/knowledge/concepts/demo/${id}.md`,
      title: id,
      summary: "定义",
      course: "demo",
      chapter: "Ch1",
      section: "§1.1",
      pages: null,
      lesson: null,
      lessonDate: null,
      open,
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
      quiet: true,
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

  it("does not push or write while a concept is collapsed", () => {
    const doc = makeDoc([concept("k1", 0, 0, 260), concept("k2", 0, 308, 260)]);
    const apply = vi.fn<(patch: CanvasPatch) => void>();
    const { rerender } = renderHook(
      ({ current, sizes }: { current: CanvasDoc; sizes: ReadonlyMap<string, CanvasSize> }) =>
        useCanvasPageCardHeight({ doc: current, sizes, apply, far: false }),
      { initialProps: { current: doc, sizes: new Map([["k1", size(260)], ["k2", size(260)]]) } },
    );
    rerender({ current: doc, sizes: new Map([["k1", size(600)], ["k2", size(260)]]) });
    expect(apply).not.toHaveBeenCalled();
    rerender({ current: doc, sizes: new Map([["k1", size(260)], ["k2", size(260)]]) });
    expect(apply).not.toHaveBeenCalled();
  });

  it("pushes and writes only on open, ignores page changes, and restores after 5 toggles", () => {
    const collapsed = makeDoc([concept("k1", 0, 0, 260), concept("k2", 0, 308, 260)]);
    const openDoc = makeDoc([concept("k1", 0, 0, 260, true), concept("k2", 0, 308, 260)]);
    const grownDoc = makeDoc([concept("k1", 0, 0, 600, true), concept("k2", 0, 648, 260)]);
    const collapseDoc = makeDoc([concept("k1", 0, 0, 600, false), concept("k2", 0, 648, 260)]);
    const apply = vi.fn<(patch: CanvasPatch) => void>();
    const { rerender } = renderHook(
      ({ current, sizes }: { current: CanvasDoc; sizes: ReadonlyMap<string, CanvasSize> }) =>
        useCanvasPageCardHeight({ doc: current, sizes, apply, far: false }),
      { initialProps: { current: collapsed, sizes: new Map([["k1", size(260)], ["k2", size(260)]]) } },
    );
    expect(apply).not.toHaveBeenCalled();
    for (let toggle = 0; toggle < 5; toggle += 1) {
      rerender({ current: openDoc, sizes: new Map([["k1", size(260)], ["k2", size(260)]]) });
      expect(apply).toHaveBeenCalledTimes(toggle * 2);
      rerender({ current: openDoc, sizes: new Map([["k1", size(600)], ["k2", size(260)]]) });
      expect(apply).toHaveBeenCalledTimes(toggle * 2 + 1);
      const grown = apply.mock.calls[toggle * 2]?.[0] as CanvasPatch;
      expect(grown.setNodes).toEqual(
        expect.arrayContaining([{ id: "k1", height: 600 }, { id: "k2", y: 648 }]),
      );
      rerender({ current: grownDoc, sizes: new Map([["k1", size(600)], ["k2", size(260)]]) });
      expect(apply).toHaveBeenCalledTimes(toggle * 2 + 1);
      rerender({ current: grownDoc, sizes: new Map([["k1", size(640)], ["k2", size(260)]]) });
      expect(apply).toHaveBeenCalledTimes(toggle * 2 + 1);
      rerender({ current: collapseDoc, sizes: new Map([["k1", size(640)], ["k2", size(260)]]) });
      expect(apply).toHaveBeenCalledTimes(toggle * 2 + 2);
      const collapsedPatch = apply.mock.calls[toggle * 2 + 1]?.[0] as CanvasPatch;
      expect(collapsedPatch.setNodes).toEqual(
        expect.arrayContaining([{ id: "k1", height: 260 }, { id: "k2", y: 308 }]),
      );
      rerender({ current: collapsed, sizes: new Map([["k1", size(260)], ["k2", size(260)]]) });
      expect(apply).toHaveBeenCalledTimes(toggle * 2 + 2);
    }
    const firstGrown = JSON.stringify(apply.mock.calls[0]?.[0]);
    for (let index = 2; index < apply.mock.calls.length; index += 2) {
      expect(JSON.stringify(apply.mock.calls[index]?.[0])).toBe(firstGrown);
    }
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

  it("fold grows, pushes cards below and keeps its own position; shrinking does not move others", () => {
    const fold = buildFoldNode({
      id: "f1",
      lesson: "math/D10",
      topic: "D10 主题",
      open: false,
      at: NOW,
      x: 0,
      y: 0,
    });
    const doc = makeDoc([fold, answer("a1", 0, 200, 100)]);
    const apply = vi.fn<(patch: CanvasPatch) => void>();
    const { rerender } = renderHook(
      ({ current, sizes }: { current: CanvasDoc; sizes: ReadonlyMap<string, CanvasSize> }) =>
        useCanvasPageCardHeight({ doc: current, sizes, apply, far: false }),
      {
        initialProps: {
          current: doc,
          sizes: new Map([
            ["f1", { w: 480, h: 400 }],
            ["a1", size(100)],
          ]),
        },
      },
    );
    expect(apply).toHaveBeenCalledTimes(1);
    const grown = apply.mock.calls[0]?.[0] as CanvasPatch;
    expect(grown.setNodes).toEqual(
      expect.arrayContaining([
        { id: "f1", height: 400 },
        { id: "a1", y: 452 },
      ]),
    );
    expect((grown.setNodes ?? []).some((patch) => patch.id === "f1" && patch.y !== undefined)).toBe(false);
    const grownDoc = makeDoc([{ ...fold, height: 400 }, answer("a1", 0, 452, 100)]);
    rerender({
      current: grownDoc,
      sizes: new Map([
        ["f1", { w: 480, h: 200 }],
        ["a1", size(100)],
      ]),
    });
    expect(apply).toHaveBeenCalledTimes(2);
    expect(apply.mock.calls[1]?.[0]).toEqual({ setNodes: [{ id: "f1", height: 200 }], quiet: true });
  });
});
