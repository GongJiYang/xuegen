import { describe, expect, it } from "vitest";
import type { Element } from "hast";
import { userTextHast, userTextSegments } from "./user-text.js";

function collect(tree: unknown, tagName: string): Element[] {
  const found: Element[] = [];
  const visit = (node: unknown): void => {
    if (typeof node !== "object" || node === null) return;
    const record = node as { type?: string; tagName?: string; children?: unknown[] };
    if (record.type === "element" && record.tagName === tagName) found.push(node as Element);
    if (Array.isArray(record.children)) record.children.forEach(visit);
  };
  visit(tree);
  return found;
}

function hasKatex(tree: unknown): boolean {
  return collect(tree, "span").some((element) => {
    const className = element.properties?.className;
    return Array.isArray(className) && className.includes("katex");
  });
}

describe("userTextSegments", () => {
  it("把一段话里的公式切出来，文字原样保留", () => {
    expect(userTextSegments("求 $(-253)\\text{ mod }7$ 怎么算")).toEqual([
      { kind: "text", value: "求 " },
      { kind: "math", value: "(-253)\\text{ mod }7", display: false },
      { kind: "text", value: " 怎么算" },
    ]);
  });

  it("$$…$$ 是独立成段的公式", () => {
    expect(userTextSegments("$$a^2+b^2$$")).toEqual([
      { kind: "math", value: "a^2+b^2", display: true },
    ]);
  });

  it("钱数里的 $ 不算公式", () => {
    expect(userTextSegments("花了 $5 和 $6")).toEqual([{ kind: "text", value: "花了 $5 和 $6" }]);
  });

  it("\\$ 是字面的 $", () => {
    expect(userTextSegments("价格 \\$5")).toEqual([{ kind: "text", value: "价格 $5" }]);
  });

  it("没有公式时就是一段文字", () => {
    expect(userTextSegments("没有公式")).toEqual([{ kind: "text", value: "没有公式" }]);
  });

  it("未闭合的 $ 留在文字里", () => {
    expect(userTextSegments("未闭合 $x+1")).toEqual([{ kind: "text", value: "未闭合 $x+1" }]);
  });

  it("$ 后面紧跟空格不算公式", () => {
    expect(userTextSegments("$ x $")).toEqual([{ kind: "text", value: "$ x $" }]);
  });

  it("同一段里行内公式与成段公式都切出来", () => {
    expect(userTextSegments("a $x$, b $$y$$ c")).toEqual([
      { kind: "text", value: "a " },
      { kind: "math", value: "x", display: false },
      { kind: "text", value: ", b " },
      { kind: "math", value: "y", display: true },
      { kind: "text", value: " c" },
    ]);
  });

  it("Markdown 记号原样留在文字里", () => {
    expect(userTextSegments("*不是* [[链接]]")).toEqual([
      { kind: "text", value: "*不是* [[链接]]" },
    ]);
  });
});

describe("userTextHast", () => {
  it("把行内公式排成 KaTeX", () => {
    const tree = userTextHast("求 $(-253)\\text{ mod }7$ 怎么算");
    expect(hasKatex(tree)).toBe(true);
  });

  it("只有文字时整棵树都是文字节点", () => {
    const tree = userTextHast("*不是* [[链接]]");
    expect(tree.children.every((child) => child.type === "text")).toBe(true);
    expect(JSON.stringify(tree)).toContain("*不是* [[链接]]");
  });
});
