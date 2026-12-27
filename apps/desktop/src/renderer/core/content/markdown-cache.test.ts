import { describe, expect, it } from "vitest";
import type { Element } from "hast";
import { markdownToHast } from "./markdown-to-hast.js";
import { MARKDOWN_CACHE_LIMIT, markdownToHastCached } from "./markdown-cache.js";
import { markTerms } from "../terms/mark-terms.js";
import { typesetHast } from "./typeset.js";

function collectTerms(tree: unknown): Element[] {
  const found: Element[] = [];
  const visit = (node: unknown): void => {
    if (typeof node !== "object" || node === null) return;
    const record = node as { type?: string; tagName?: string; properties?: { className?: unknown }; children?: unknown[] };
    const classes = record.properties?.className;
    if (record.type === "element" && Array.isArray(classes) && classes.includes("xg-term")) {
      found.push(node as Element);
    }
    if (Array.isArray(record.children)) record.children.forEach(visit);
  };
  visit(tree);
  return found;
}

describe("markdownToHastCached", () => {
  it("同一 Markdown 两次调用返回同一个对象", () => {
    const first = markdownToHastCached("缓存命中测试：**同一段**");
    const second = markdownToHastCached("缓存命中测试：**同一段**");
    expect(second).toBe(first);
    expect(collectTerms(first)).toHaveLength(0);
  });

  it("超过上限时淘汰最旧的一条", () => {
    const first = markdownToHastCached("淘汰最旧：起点");
    for (let index = 0; index < MARKDOWN_CACHE_LIMIT; index += 1) {
      markdownToHastCached(`淘汰最旧：填充 ${index}`);
    }
    const again = markdownToHastCached("淘汰最旧：起点");
    expect(again).not.toBe(first);
  });

  it("markTerms 不修改缓存里的树", () => {
    const markdown = "缓存隔离：全称例示很重要。";
    const cached = markdownToHastCached(markdown);
    const before = JSON.stringify(cached);
    const marked = markTerms(cached, new Set(["全称例示"]));
    expect(marked).not.toBe(cached);
    expect(collectTerms(marked)).toHaveLength(1);
    expect(collectTerms(cached)).toHaveLength(0);
    expect(JSON.stringify(cached)).toBe(before);
    expect(markdownToHastCached(markdown)).toBe(cached);
    expect(markdownToHast(markdown)).not.toBe(cached);
  });

  it("typesetHast 不修改缓存里的树", () => {
    const markdown = '缓存隔离：他说"第 $k$ 个"，得到 `2, 4`。';
    const cached = markdownToHastCached(markdown);
    const before = JSON.stringify(cached);
    const classes = { glue: "bear-glue", number: "bear-num" };
    const first = typesetHast(cached, classes);
    const second = typesetHast(markdownToHastCached(markdown), classes);
    expect(JSON.stringify(cached)).toBe(before);
    expect(JSON.stringify(second)).toBe(JSON.stringify(first));
  });
});
