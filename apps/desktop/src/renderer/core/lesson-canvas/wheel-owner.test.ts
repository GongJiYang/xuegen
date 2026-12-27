import { describe, expect, it, vi } from "vitest";
import { scrollOwner, wheelOwner, type WheelOwnerMemory } from "./wheel-owner.js";

function scrollable(diff: number, axis: "y" | "x" = "y") {
  const root = document.createElement("div");
  const element = document.createElement("div");
  element.style[axis === "y" ? "overflowY" : "overflowX"] = "auto";
  if (axis === "y") {
    Object.defineProperty(element, "scrollHeight", { value: 300, configurable: true });
    Object.defineProperty(element, "clientHeight", { value: 300 - diff, configurable: true });
  } else {
    Object.defineProperty(element, "scrollWidth", { value: 300, configurable: true });
    Object.defineProperty(element, "clientWidth", { value: 300 - diff, configurable: true });
  }
  const target = document.createElement("span");
  element.appendChild(target);
  root.appendChild(element);
  return { root, target, element };
}

describe("scrollOwner", () => {
  it("内容比框大 1 像素不算能滚，归画布", () => {
    const { root, target } = scrollable(1);
    expect(scrollOwner(target, root, 0, 120)).toBeNull();
  });

  it("内容比框大 2 像素算能滚，归那个元素", () => {
    const { root, target, element } = scrollable(2);
    expect(scrollOwner(target, root, 0, 120)).toBe(element);
  });

  it("横向也按 2 像素算", () => {
    const one = scrollable(1, "x");
    expect(scrollOwner(one.target, one.root, 120, 0)).toBeNull();
    const two = scrollable(2, "x");
    expect(scrollOwner(two.target, two.root, 120, 0)).toBe(two.element);
  });
});

describe("wheelOwner", () => {
  it("uses the given finder and keeps the owner for 160ms", () => {
    const root = document.createElement("div");
    const first = document.createElement("span");
    const second = document.createElement("span");
    const owner = document.createElement("div");
    root.append(first, second, owner);
    document.body.append(root);
    const memory: WheelOwnerMemory = { owner: null, time: null };
    const find = vi.fn((target: Element) => (target === first ? owner : null));
    expect(wheelOwner(memory, first, root, 0, 60, 1000, find)).toBe(owner);
    expect(find).toHaveBeenCalledTimes(1);
    expect(wheelOwner(memory, second, root, 0, 60, 1100, find)).toBe(owner);
    expect(find).toHaveBeenCalledTimes(1);
    expect(wheelOwner(memory, second, root, 0, 60, 1300, find)).toBeNull();
    expect(find).toHaveBeenCalledTimes(2);
    expect(wheelOwner(memory, first, root, 0, 60, 1400, find)).toBeNull();
    expect(find).toHaveBeenCalledTimes(2);
    root.remove();
  });
});
