import { afterEach, describe, expect, it, vi } from "vitest";
import type { CanvasPoint } from "@shared/lesson-canvas.js";
import {
  applyFastDrag,
  cancelFastDrag,
  captureFastDrag,
  finishFastDrag,
} from "./canvas-fast-drag.js";

function makeSlot(root: HTMLElement, id: string): { slot: HTMLElement; node: HTMLElement } {
  const slot = document.createElement("div");
  slot.dataset.nodeSlot = id;
  const node = document.createElement("section");
  node.className = "bear-node";
  slot.appendChild(node);
  root.appendChild(slot);
  return { slot, node };
}

function makeEdge(root: HTMLElement, id: string, from: string, to: string, label: boolean): {
  path: SVGPathElement;
  hit: SVGPathElement;
  tag: HTMLElement | null;
} {
  const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
  path.setAttribute("class", "bear-canvas-edge");
  path.setAttribute("data-kind", "link");
  path.dataset.edgeId = id;
  path.dataset.edgeFrom = from;
  path.dataset.edgeTo = to;
  path.dataset.linkId = id;
  path.setAttribute("d", "M0,0 C10,0 20,20 30,20");
  root.appendChild(path);
  const hit = document.createElementNS("http://www.w3.org/2000/svg", "path");
  hit.setAttribute("class", "bear-canvas-edge-hit");
  hit.dataset.edgeId = id;
  hit.dataset.edgeFrom = from;
  hit.dataset.edgeTo = to;
  hit.dataset.linkId = id;
  hit.setAttribute("d", "M0,0 C10,0 20,20 30,20");
  root.appendChild(hit);
  if (!label) return { path, hit, tag: null };
  const tag = document.createElement("span");
  tag.className = "bear-canvas-edge-tag";
  tag.dataset.edgeId = id;
  tag.style.left = "15px";
  tag.style.top = "10px";
  root.appendChild(tag);
  return { path, hit, tag };
}

function pointsOf(ids: readonly string[]): Map<string, CanvasPoint> {
  const map = new Map<string, CanvasPoint>();
  ids.forEach((id, index) => {
    map.set(id, { x: (index % 20) * 420, y: Math.floor(index / 20) * 220 });
  });
  return map;
}

afterEach(() => {
  vi.restoreAllMocks();
  document.body.innerHTML = "";
});

describe("canvas-fast-drag 纯函数", () => {
  it("两头都在组里的线平移整条，d 不变；只有一头在组里的线重算；都不在的不碰", () => {
    const root = document.createElement("div");
    makeSlot(root, "a");
    const b = makeSlot(root, "b");
    makeSlot(root, "c");
    const inside = makeEdge(root, "link:in", "a", "b", true);
    const outside = makeEdge(root, "link:out", "b", "c", true);
    const untouched = makeEdge(root, "link:none", "c", "c", true);
    const points = new Map<string, CanvasPoint>([
      ["a", { x: 0, y: 0 }],
      ["b", { x: 400, y: 0 }],
      ["c", { x: 800, y: 300 }],
    ]);
    vi.spyOn(HTMLElement.prototype, "offsetWidth", "get").mockReturnValue(340);
    vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockReturnValue(80);
    const drag = captureFastDrag(root, ["b"], (id) => points.get(id));
    expect(drag).not.toBeNull();
    if (drag === null) return;
    const outsideBefore = outside.path.getAttribute("d");
    const outsideTagLeft = outside.tag?.style.left;
    const untouchedBefore = untouched.path.getAttribute("d");
    const from = { x: 400, y: 0 };
    applyFastDrag(drag, { x: 430, y: 20 }, from);
    expect(b.slot.style.transform).toContain("30px");
    expect(outside.path.getAttribute("d")).not.toBe(outsideBefore);
    expect(outside.tag?.style.left).not.toBe(outsideTagLeft);
    expect(untouched.path.getAttribute("d")).toBe(untouchedBefore);
    cancelFastDrag(drag);
    expect(b.slot.style.transform).toBe("");
    expect(outside.path.getAttribute("d")).toBe(outsideBefore);
    expect(outside.tag?.style.left).toBe(outsideTagLeft);

    const both = captureFastDrag(root, ["a", "b"], (id) => points.get(id));
    expect(both).not.toBeNull();
    if (both === null) return;
    const insideBefore = inside.path.getAttribute("d");
    const insideHitBefore = inside.hit.getAttribute("d");
    applyFastDrag(both, { x: 30, y: 20 }, { x: 0, y: 0 });
    expect(inside.path.getAttribute("d")).toBe(insideBefore);
    expect(inside.hit.getAttribute("d")).toBe(insideHitBefore);
    expect(inside.path.style.transform).toContain("30px");
    expect(inside.hit.style.transform).toContain("30px");
    expect(inside.tag?.style.transform).toContain("30px");
    finishFastDrag(both, { x: 30, y: 20 }, { x: 0, y: 0 });
    expect(inside.path.getAttribute("d")).not.toBe(insideBefore);
    expect(inside.hit.getAttribute("d")).not.toBe(insideHitBefore);
    expect(inside.path.style.transform).toBe("");
    expect(inside.hit.style.transform).toBe("");
    expect(inside.tag?.style.transform).toBe("");
    expect(inside.tag?.style.left).not.toBe("15px");
  });

  it("400 张卡、380 条线的收集不超过 50 毫秒（CI 放宽到 400）", () => {
    const root = document.createElement("div");
    const ids: string[] = [];
    for (let index = 0; index < 400; index += 1) {
      const id = `n${index}`;
      ids.push(id);
      makeSlot(root, id);
    }
    for (let index = 0; index < 380; index += 1) {
      makeEdge(root, `link:e${index}`, ids[index] ?? "n0", ids[index + 1] ?? "n1", true);
    }
    document.body.appendChild(root);
    vi.spyOn(HTMLElement.prototype, "offsetWidth", "get").mockReturnValue(340);
    vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockReturnValue(80);
    const points = pointsOf(ids);
    let elapsed = Number.POSITIVE_INFINITY;
    let drag = null;
    for (let run = 0; run < 3; run += 1) {
      const started = performance.now();
      drag = captureFastDrag(root, ids, (id) => points.get(id));
      elapsed = Math.min(elapsed, performance.now() - started);
    }
    expect(drag).not.toBeNull();
    expect(drag?.nodes).toHaveLength(400);
    expect(drag?.edges).toHaveLength(380);
    expect(elapsed).toBeLessThan(process.env.CI ? 400 : 50);
  });

  it("收集时 querySelector 的次数不随线的条数涨", () => {
    const build = (edgeCount: number): { root: HTMLElement; points: Map<string, CanvasPoint> } => {
      const root = document.createElement("div");
      makeSlot(root, "a");
      makeSlot(root, "b");
      for (let index = 0; index < edgeCount; index += 1) {
        makeEdge(root, `link:e${index}`, "a", "b", true);
      }
      document.body.appendChild(root);
      const points = new Map<string, CanvasPoint>([
        ["a", { x: 0, y: 0 }],
        ["b", { x: 400, y: 0 }],
      ]);
      return { root, points };
    };
    vi.spyOn(HTMLElement.prototype, "offsetWidth", "get").mockReturnValue(340);
    vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockReturnValue(80);
    const queryOne = vi.spyOn(Element.prototype, "querySelector");
    const queryAll = vi.spyOn(Element.prototype, "querySelectorAll");
    const count = (root: HTMLElement, points: Map<string, CanvasPoint>): number => {
      queryOne.mockClear();
      queryAll.mockClear();
      captureFastDrag(root, ["a", "b"], (id) => points.get(id));
      return queryOne.mock.calls.length + queryAll.mock.calls.length;
    };
    const few = build(5);
    const many = build(120);
    const fewCount = count(few.root, few.points);
    const manyCount = count(many.root, many.points);
    expect(manyCount).toBe(fewCount);
  });
});
