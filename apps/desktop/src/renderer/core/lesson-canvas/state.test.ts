import { describe, expect, it } from "vitest";
import { CANVAS_LIMIT, CANVAS_NOTE_MAX, emptyCanvasState } from "@shared/lesson-canvas.js";
import type { CanvasLink, CanvasNote, CanvasState } from "@shared/lesson-canvas.js";
import { canvasReduce } from "./state.js";

function note(id: string, overrides: Partial<CanvasNote> = {}): CanvasNote {
  return { id, parent: null, paragraph: null, quote: null, text: "", shape: "box", ...overrides };
}

function link(id: string, from: string, to: string): CanvasLink {
  return { id, from, to, color: null, label: "" };
}

function base(): CanvasState {
  return {
    version: 1,
    positions: { "card:1": { x: 1, y: 2 }, "note:a": { x: 3, y: 4 } },
    colors: { "card:1": "2", "note:a": "3" },
    notes: [note("note:a", { parent: "card:1", text: "旧" }), note("note:b", { parent: "note:a" })],
    links: [link("link:1", "card:1", "note:a"), link("link:2", "note:a", "card:2")],
  };
}

describe("canvasReduce", () => {
  it("move 把坐标四舍五入到整数并返回新状态", () => {
    const before = base();
    const after = canvasReduce(before, { type: "move", id: "card:1", to: { x: 10.6, y: -2.4 } });
    expect(after.positions["card:1"]).toEqual({ x: 11, y: -2 });
    expect(after.positions["card:2"]).toBeUndefined();
    expect(before.positions["card:1"]).toEqual({ x: 1, y: 2 });
    expect(after).not.toBe(before);
  });

  it("unpin 删掉坐标，回到自动排", () => {
    const before = base();
    const after = canvasReduce(before, { type: "unpin", id: "note:a" });
    expect(after.positions).toEqual({ "card:1": { x: 1, y: 2 } });
    expect(before.positions["note:a"]).toEqual({ x: 3, y: 4 });
  });

  it("color 上色和用 null 清掉", () => {
    const before = base();
    const colored = canvasReduce(before, { type: "color", id: "note:b", color: "5" });
    expect(colored.colors["note:b"]).toBe("5");
    const cleared = canvasReduce(colored, { type: "color", id: "note:a", color: null });
    expect("note:a" in cleared.colors).toBe(false);
    expect(cleared.colors["card:1"]).toBe("2");
    expect(before.colors["note:a"]).toBe("3");
  });

  it("add-note 在 at 给定时同时记坐标，不给时只加节点", () => {
    const before = base();
    const placed = canvasReduce(before, {
      type: "add-note",
      note: note("note:c", { text: "新" }),
      at: { x: 7.6, y: 8.2 },
    });
    expect(placed.notes.at(-1)?.id).toBe("note:c");
    expect(placed.positions["note:c"]).toEqual({ x: 8, y: 8 });
    const plain = canvasReduce(before, { type: "add-note", note: note("note:d"), at: null });
    expect(plain.positions["note:d"]).toBeUndefined();
    expect(before.notes).toHaveLength(2);
  });

  it("add-note 达到上限后不再加", () => {
    const before: CanvasState = {
      ...emptyCanvasState(),
      notes: Array.from({ length: CANVAS_LIMIT }, (_, index) => note(`note:${index}`)),
    };
    const after = canvasReduce(before, { type: "add-note", note: note("note:extra"), at: null });
    expect(after).toBe(before);
  });

  it("edit-note 改文字并截到上限", () => {
    const before = base();
    const edited = canvasReduce(before, { type: "edit-note", id: "note:a", text: "新文字" });
    expect(edited.notes.find((item) => item.id === "note:a")?.text).toBe("新文字");
    expect(before.notes.find((item) => item.id === "note:a")?.text).toBe("旧");
    const long = canvasReduce(before, {
      type: "edit-note",
      id: "note:a",
      text: "字".repeat(CANVAS_NOTE_MAX + 3),
    });
    expect(long.notes.find((item) => item.id === "note:a")?.text).toBe(`${"字".repeat(CANVAS_NOTE_MAX)}…`);
  });

  it("shape 改笔记形状", () => {
    const before = base();
    const after = canvasReduce(before, { type: "shape", id: "note:a", shape: "sticky" });
    expect(after.notes.find((item) => item.id === "note:a")?.shape).toBe("sticky");
    expect(before.notes.find((item) => item.id === "note:a")?.shape).toBe("box");
  });

  it("remove 删笔记、坐标、颜色、相关连线以及递归的子笔记", () => {
    const before = base();
    const after = canvasReduce(before, { type: "remove", id: "note:a" });
    expect(after.notes).toEqual([]);
    expect(after.positions).toEqual({ "card:1": { x: 1, y: 2 } });
    expect(after.colors).toEqual({ "card:1": "2" });
    expect(after.links).toEqual([]);
    expect(before.notes).toHaveLength(2);
  });

  it("remove 只删以 note: 开头的节点，卡和提问返回原状态", () => {
    const before = base();
    for (const id of ["card:1", "ask:1:0", "q:u1", "root"]) {
      expect(canvasReduce(before, { type: "remove", id })).toBe(before);
    }
  });

  it("link 拒绝自连、同向重复和超过上限，反向可以加", () => {
    const before = base();
    expect(canvasReduce(before, { type: "link", link: link("l3", "note:b", "note:b") })).toBe(before);
    expect(canvasReduce(before, { type: "link", link: link("l3", "card:1", "note:a") })).toBe(before);
    const reverse = canvasReduce(before, { type: "link", link: link("l3", "note:a", "card:1") });
    expect(reverse.links).toHaveLength(3);
    expect(reverse.links.at(-1)?.id).toBe("l3");
    const full: CanvasState = {
      ...emptyCanvasState(),
      links: Array.from({ length: CANVAS_LIMIT }, (_, index) => link(`l${index}`, "a", "b")),
    };
    expect(canvasReduce(full, { type: "link", link: link("extra", "c", "d") })).toBe(full);
  });

  it("link-color / link-label 改指定连线，label 截到 80", () => {
    const before = base();
    const colored = canvasReduce(before, { type: "link-color", id: "link:1", color: "1" });
    expect(colored.links.find((item) => item.id === "link:1")?.color).toBe("1");
    const cleared = canvasReduce(colored, { type: "link-color", id: "link:1", color: null });
    expect(cleared.links.find((item) => item.id === "link:1")?.color).toBeNull();
    const labeled = canvasReduce(before, {
      type: "link-label",
      id: "link:2",
      label: "注".repeat(90),
    });
    expect(labeled.links.find((item) => item.id === "link:2")?.label).toBe(`${"注".repeat(80)}…`);
    expect(before.links.find((item) => item.id === "link:1")?.color).toBeNull();
  });

  it("unlink 删掉一条连线", () => {
    const before = base();
    const after = canvasReduce(before, { type: "unlink", id: "link:1" });
    expect(after.links.map((item) => item.id)).toEqual(["link:2"]);
    expect(before.links).toHaveLength(2);
  });

  it("不匹配的 id 不改东西", () => {
    const before = base();
    expect(canvasReduce(before, { type: "edit-note", id: "note:x", text: "hi" })).toBe(before);
    expect(canvasReduce(before, { type: "shape", id: "note:x", shape: "pill" })).toBe(before);
    expect(canvasReduce(before, { type: "link-color", id: "link:x", color: "1" })).toBe(before);
    expect(canvasReduce(before, { type: "link-label", id: "link:x", label: "hi" })).toBe(before);
    expect(canvasReduce(before, { type: "unlink", id: "link:x" })).toBe(before);
    expect(canvasReduce(before, { type: "unpin", id: "missing" })).toBe(before);
  });
});
