import { describe, expect, it } from "vitest";
import { scrollOwner } from "./wheel-owner.js";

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
