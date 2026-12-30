import { beforeEach, describe, expect, it } from "vitest";
import type { StepChange } from "./undo-step.js";
import {
  clearUndoStore,
  pushRedoStep,
  recordAddedNode,
  recordStep,
  removeUndoStep,
  sealSteps,
  selectRedoStep,
  selectUndoStep,
} from "./undo-store.js";

function textChange(id: string, before: string, after: string): StepChange {
  return { type: "node-field", id, field: "text", before, after };
}

function colorChange(id: string, before: string | null, after: string | null): StepChange {
  return { type: "node-field", id, field: "color", before, after };
}

beforeEach(() => {
  clearUndoStore();
});

describe("undo-store 步骤记录", () => {
  it("同一条笔记连着改文字合成一步，前取最早后取最新", () => {
    const first = recordStep("a", "edit", [textChange("n1", "一", "一二")]);
    const second = recordStep("a", "edit", [textChange("n1", "一二", "一二三")]);
    expect(first).not.toBeNull();
    expect(second).toBe(first);
    const step = selectUndoStep("a");
    expect(step?.changes).toEqual([textChange("n1", "一", "一二三")]);
  });

  it("sealSteps 之后不再和前面的合并；撤回重做也会封住", () => {
    const first = recordStep("a", "edit", [textChange("n1", "一", "二")]);
    sealSteps("a");
    const second = recordStep("a", "edit", [textChange("n1", "二", "三")]);
    expect(second).not.toBe(first);
    expect(selectUndoStep("a")?.id).toBe(second);
  });

  it("合并后前后一样就去掉这一步，不留空步", () => {
    const first = recordStep("a", "edit", [textChange("n1", "一", "二")]);
    expect(first).not.toBeNull();
    const second = recordStep("a", "edit", [textChange("n1", "二", "一")]);
    expect(second).toBeNull();
    expect(selectUndoStep("a")).toBeNull();
  });

  it("不同节点或不同种类的改动不合并", () => {
    const first = recordStep("a", "edit", [textChange("n1", "一", "二")]);
    const second = recordStep("a", "edit", [textChange("n2", "一", "二")]);
    const third = recordStep("a", "color", [colorChange("n1", null, "2")]);
    expect(new Set([first, second, third]).size).toBe(3);
  });

  it("记新的一步清空 redo；封住后新一步也清空", () => {
    const first = recordStep("a", "edit", [textChange("n1", "一", "二")]);
    expect(first).not.toBeNull();
    sealSteps("a");
    pushRedoStep("a", "edit", [textChange("n1", "二", "一")]);
    expect(selectRedoStep("a")).not.toBeNull();
    recordStep("a", "color", [colorChange("n1", null, "2")]);
    expect(selectRedoStep("a")).toBeNull();
  });

  it("每边最多 100 步，超了丢最早的", () => {
    const ids: string[] = [];
    for (let index = 0; index < 101; index += 1) {
      const id = recordStep("a", "color", [colorChange("n1", String(index), String(index + 1))]);
      if (id !== null) ids.push(id);
    }
    expect(ids).toHaveLength(101);
    expect(selectUndoStep("a", ids[0])).toBeNull();
    expect(selectUndoStep("a", ids[1])).not.toBeNull();
    expect(selectUndoStep("a")?.id).toBe(ids[100]);
  });

  it("不同画布互不影响，清空只清指定画布", () => {
    const a = recordStep("a", "color", [colorChange("n1", null, "1")]);
    const b = recordStep("b", "color", [colorChange("n1", null, "2")]);
    expect(selectUndoStep("a")?.id).toBe(a);
    expect(selectUndoStep("b")?.id).toBe(b);
    clearUndoStore("a");
    expect(selectUndoStep("a")).toBeNull();
    expect(selectUndoStep("b")?.id).toBe(b);
  });

  it("recordAddedNode 按画布 id 记放资料加入节点一步，不影响别的画布", () => {
    const id = recordAddedNode("a", "m1");
    expect(id).not.toBeNull();
    const step = selectUndoStep("a");
    expect(step?.kind).toBe("material");
    expect(step?.changes).toEqual([{ type: "node-add", id: "m1" }]);
    expect(selectUndoStep("b")).toBeNull();
  });

  it("按 id 能取出中间一步，不改变顺序", () => {
    const one = recordStep("a", "color", [colorChange("n1", null, "1")]) ?? "";
    const two = recordStep("a", "color", [colorChange("n1", "1", "2")]) ?? "";
    const three = recordStep("a", "color", [colorChange("n1", "2", "3")]) ?? "";
    expect(selectUndoStep("a", two)?.id).toBe(two);
    expect(selectUndoStep("a", one)?.id).toBe(one);
    expect(selectUndoStep("a", three)?.id).toBe(three);
    expect(selectUndoStep("a")?.id).toBe(three);
    expect(selectUndoStep("a", "missing")).toBeNull();
  });

  it("按 id 退中间一步后，后面的步骤留在 undo 里，再退拿最近一步", () => {
    const one = recordStep("a", "color", [colorChange("n1", null, "1")]) ?? "";
    const two = recordStep("a", "color", [colorChange("n1", "1", "2")]) ?? "";
    const three = recordStep("a", "color", [colorChange("n1", "2", "3")]) ?? "";
    removeUndoStep("a", two);
    expect(selectUndoStep("a", two)).toBeNull();
    expect(selectUndoStep("a")?.id).toBe(three);
    removeUndoStep("a", three);
    expect(selectUndoStep("a")?.id).toBe(one);
  });
});
