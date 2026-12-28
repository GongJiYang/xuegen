import { describe, expect, it, vi } from "vitest";
import { createStartGate } from "./start-gate.js";

describe("createStartGate", () => {
  it("启动完成前排队，完成后按先后执行一次", () => {
    const gate = createStartGate();
    const seen: string[] = [];
    gate.run(() => seen.push("init"));
    gate.run(() => seen.push("open-session"));
    expect(seen).toEqual([]);
    gate.open();
    expect(seen).toEqual(["init", "open-session"]);
    gate.open();
    expect(seen).toEqual(["init", "open-session"]);
  });

  it("启动完成后立刻执行", () => {
    const gate = createStartGate();
    gate.open();
    const task = vi.fn();
    gate.run(task);
    expect(task).toHaveBeenCalledTimes(1);
  });

  it("启动失败时一直不执行，不会回一个空的「准备好了」", () => {
    const gate = createStartGate();
    const task = vi.fn();
    gate.run(task);
    expect(task).not.toHaveBeenCalled();
  });
});
