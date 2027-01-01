import { describe, expect, it, beforeEach } from "vitest";
import type { CanvasListItem } from "@shared/canvas-doc.js";
import { recentCanvasId } from "./current.js";

function item(id: string, over: Partial<CanvasListItem> = {}): CanvasListItem {
  return {
    id,
    title: id,
    subject: null,
    type: "note",
    created: "2026-12-01T00:00:00.000Z",
    updated: "2026-12-20T09:00:00.000Z",
    worked: "2026-12-20T09:00:00.000Z",
    nodes: 0,
    ...over,
  };
}

beforeEach(() => {
  window.localStorage.clear();
});

describe("recentCanvasId 用 worked 找最近一张", () => {
  it("worked 新的在前，空 worked 排在最后", () => {
    expect(
      recentCanvasId([
        item("a", { updated: "2026-12-30T00:00:00.000Z", worked: "2026-12-01T00:00:00.000Z" }),
        item("b", { updated: "2026-12-02T00:00:00.000Z", worked: "2026-12-29T00:00:00.000Z" }),
        item("c", { updated: "2026-12-31T00:00:00.000Z", worked: "" }),
      ]),
    ).toBe("b");
  });

  it("没有 worked 字段时用 updated", () => {
    const old = item("old", { updated: "2026-12-30T00:00:00.000Z" });
    delete (old as Partial<CanvasListItem>).worked;
    expect(recentCanvasId([old, item("b")])).toBe("old");
  });
});
