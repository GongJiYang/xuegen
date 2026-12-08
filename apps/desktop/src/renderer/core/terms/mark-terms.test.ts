import { describe, expect, it } from "vitest";
import type { DomainGlossary, DomainTerm } from "@shared/data-protocol.js";
import type { Element, Root } from "hast";
import { markdownToHast } from "../content/markdown-to-hast.js";
import { buildTermIndex } from "./term-index.js";
import { markTerms, planTerms } from "./mark-terms.js";

function term(name: string): DomainTerm {
  return {
    term: name,
    en: null,
    path: `/wiki/${name}.md`,
    page: name,
    kind: "page",
    definition: null,
  };
}

function indexOf(...names: string[]): ReturnType<typeof buildTermIndex> {
  const glossary: DomainGlossary = {
    subject: "test",
    title: "测试",
    summary: null,
    groups: [],
    other: names.map(term),
  };
  return buildTermIndex([glossary]);
}

function collectTerms(tree: Root): Element[] {
  const found: Element[] = [];
  const visit = (node: Root | Element): void => {
    for (const child of node.children) {
      if (child.type !== "element") continue;
      if (child.properties?.dataTerm !== undefined) found.push(child);
      visit(child);
    }
  };
  visit(tree);
  return found;
}

describe("planTerms — 只标第一次出现", () => {
  it("puts a key in the first block that contains it and no later block", () => {
    const index = indexOf("闭包", "存储");
    const plan = planTerms(["第一块讲闭包。", "第二块又讲闭包，还有存储。", "第三块也有闭包。"], index);
    expect(plan[0]?.has("闭包")).toBe(true);
    expect(plan[1]?.has("闭包")).toBe(false);
    expect(plan[1]?.has("存储")).toBe(true);
    expect(plan[2]?.has("闭包")).toBe(false);
  });

  it("ignores terms inside inline code, math, and wikilinks", () => {
    const index = indexOf("闭包");
    const plan = planTerms(["`闭包` 与 $闭包$ 与 $$闭包$$ 与 [[闭包]]。"], index);
    expect(plan[0]?.size).toBe(0);
  });

  it("does not mark a shorter key that only appears inside an already-placed longer key", () => {
    const index = indexOf("全称肯定前件式", "肯定前件式");
    const plan = planTerms(["讲全称肯定前件式。"], index);
    expect(plan[0]?.has("全称肯定前件式")).toBe(true);
    expect(plan[0]?.has("肯定前件式")).toBe(false);
  });
});

describe("markTerms — 在 HAST 里包 span", () => {
  it("marks only the first occurrence, leaving code and links alone", () => {
    const tree = markdownToHast("先讲全称例示，再讲 `全称例示` 和 [全称例示](x)");
    const marked = markTerms(tree, new Set(["全称例示"]));
    const spans = collectTerms(marked);
    expect(spans).toHaveLength(1);
    expect(spans[0]?.properties?.dataTerm).toBe("全称例示");

    const text = spans[0]?.children[0];
    expect(text?.type === "text" ? text.value : null).toBe("全称例示");
    expect(collectTerms(tree)).toHaveLength(0);
  });

  it("marks two different words in the same text node", () => {
    const tree = markdownToHast("先讲甲词，再讲乙词。");
    const marked = markTerms(tree, new Set(["甲词", "乙词"]));
    expect(collectTerms(marked).map((span) => span.properties?.dataTerm)).toEqual(["甲词", "乙词"]);
  });

  it("prefers the longer word when two start at the same position", () => {
    const tree = markdownToHast("全称肯定前件式");
    const marked = markTerms(tree, new Set(["全称肯定", "全称肯定前件式"]));
    const spans = collectTerms(marked);
    expect(spans).toHaveLength(1);
    expect(spans[0]?.properties?.dataTerm).toBe("全称肯定前件式");
  });
});
