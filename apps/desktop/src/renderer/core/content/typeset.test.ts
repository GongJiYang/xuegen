import { describe, expect, it } from "vitest";
import type { Element } from "hast";
import { markdownToHast } from "./markdown-to-hast.js";
import { markTerms } from "../terms/mark-terms.js";
import type { TermIndex } from "../terms/term-index.js";
import { typesetHast } from "./typeset.js";

const CLASSES = { glue: "bear-glue", number: "bear-num" };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function collect(
  node: unknown,
  predicate: (record: Record<string, unknown>) => boolean,
): Record<string, unknown>[] {
  const found: Record<string, unknown>[] = [];
  const visit = (current: unknown): void => {
    if (!isRecord(current)) return;
    if (predicate(current)) found.push(current);
    if (Array.isArray(current.children)) current.children.forEach(visit);
  };
  visit(node);
  return found;
}

function classesOf(node: Record<string, unknown>): string[] {
  const properties = isRecord(node.properties) ? node.properties : {};
  const className = properties.className;
  if (Array.isArray(className)) return className.map(String);
  if (typeof className === "string") return className.split(/\s+/).filter(Boolean);
  return [];
}

function byClass(tree: unknown, className: string): Element[] {
  return collect(
    tree,
    (node) => node.type === "element" && classesOf(node).includes(className),
  ) as unknown as Element[];
}

function byTag(tree: unknown, tagName: string): Element[] {
  return collect(tree, (node) => node.type === "element" && node.tagName === tagName) as unknown as Element[];
}

function elementText(element: Element): string {
  let value = "";
  const visit = (node: unknown): void => {
    if (!isRecord(node)) return;
    if (node.type === "text" && typeof node.value === "string") value += node.value;
    if (Array.isArray(node.children)) node.children.forEach(visit);
  };
  visit(element);
  return value;
}

function baseTexts(tree: unknown): string[] {
  return byClass(tree, "base").map(elementText);
}

function visibleText(tree: unknown): string {
  let value = "";
  const visit = (node: unknown): void => {
    if (!isRecord(node)) return;
    if (node.type === "text" && typeof node.value === "string") {
      value += node.value;
      return;
    }
    if (!Array.isArray(node.children)) return;
    if (node.type === "element" && classesOf(node).some((name) => name.includes("katex"))) return;
    node.children.forEach(visit);
  };
  visit(tree);
  return value;
}

function typeset(markdown: string) {
  return typesetHast(markdownToHast(markdown), CLASSES);
}

function quoteStates(text: string): string[] {
  return [...text].filter((character) => character === '"' || character === "“" || character === "”");
}

describe("typesetHast — straight quotes", () => {
  it("pairs quotes across emphasis, links and inline math", () => {
    const tree = typeset('他说"第 $k$ 个"和"**最后**一个"');
    expect(visibleText(tree)).toBe("他说“第  个”和“最后一个”");
    expect(byTag(tree, "strong")).toHaveLength(1);
  });

  it("keeps only the final unmatched quote straight", () => {
    expect(visibleText(typeset('"a'))).toBe('"a');
    expect(visibleText(typeset('他说"一"，又说"二'))).toBe('他说“一”，又说"二');
    const mixed = typeset('他说"第 $k$ 个"和"最后');
    expect(visibleText(mixed)).toBe('他说“第  个”和"最后');
  });

  it("treats a quote after a digit as inches until another quote opens", () => {
    expect(visibleText(typeset('14" 的屏幕叫"大屏"'))).toBe('14" 的屏幕叫“大屏”');
    expect(visibleText(typeset('他说"有 14"'))).toBe('他说“有 14”');
  });

  it("never turns paired quotes back to straight while the text grows", () => {
    const sample = '他说"第 $k$ 个"和"**最后**一个"，还有"第三对"结束';
    let previous = quoteStates(visibleText(typeset("")));
    for (let end = 1; end <= sample.length; end += 1) {
      const current = quoteStates(visibleText(typeset(sample.slice(0, end))));
      expect(current.filter((character) => character === "“")).toHaveLength(
        current.filter((character) => character === "”").length,
      );
      expect(current.length).toBeGreaterThanOrEqual(previous.length);
      previous.forEach((state, index) => {
        if (state === "“" || state === "”") expect(current[index]).toBe(state);
      });
      previous = current;
    }
    expect(previous).toHaveLength(6);
    expect(previous).not.toContain('"');
  });

  it("does not touch quotes inside inline code or fenced code", () => {
    const inline = typeset('`"a"`');
    expect(elementText(byTag(inline, "code")[0] as Element)).toBe('"a"');
    expect(visibleText(inline)).toBe('"a"');
    const block = typeset('```\nlet x = "a";\n```');
    expect(byTag(block, "pre")).toHaveLength(1);
    expect(visibleText(block)).toContain('"a"');
    expect(visibleText(block)).not.toContain("“");
  });
});

describe("typesetHast — formula glue", () => {
  it("wraps a following period with the formula", () => {
    const tree = typeset("得到 $2^k$。");
    const glue = byClass(tree, "bear-glue");
    expect(glue).toHaveLength(1);
    expect(glue[0]?.children.some((child) => child.type === "text" && child.value === "。")).toBe(true);
    expect(visibleText(tree)).toBe("得到 。");
  });

  it("wraps both opening and closing punctuation around a single-base formula", () => {
    const tree = typeset("（$k$）");
    const glue = byClass(tree, "bear-glue");
    expect(glue).toHaveLength(1);
    expect(visibleText(glue[0] as Element)).toBe("（）");
    expect(
      byTag(glue[0] as Element, "span").some((el) =>
        classesOf(el as unknown as Record<string, unknown>).includes("katex"),
      ),
    ).toBe(true);
  });

  it("does not wrap a formula without adjacent punctuation", () => {
    const tree = typeset("第 $k$ 个");
    expect(byClass(tree, "bear-glue")).toHaveLength(0);
  });

  it("moves trailing punctuation into strong around the last formula", () => {
    const tree = typeset("**第 $k$ 个是 $2^k$**。");
    const strong = byTag(tree, "strong")[0] as Element;
    const glues = byClass(strong, "bear-glue");
    expect(glues).toHaveLength(1);
    expect(visibleText(glues[0] as Element)).toBe("。");
    expect(visibleText(tree)).toBe("第  个是 。");
  });

  it("moves opening and closing punctuation into strong around a formula", () => {
    const tree = typeset("（**$k$**）");
    const strong = byTag(tree, "strong")[0] as Element;
    const glues = byClass(strong, "bear-glue");
    expect(glues).toHaveLength(1);
    expect(visibleText(glues[0] as Element)).toBe("（）");
    expect(visibleText(tree)).toBe("（）");
  });

  it("moves punctuation through nested emphasis to the formula", () => {
    const tree = typeset("**第 *$2^k$***。");
    const strong = byTag(tree, "strong")[0] as Element;
    const em = byTag(strong, "em")[0] as Element;
    const glues = byClass(em, "bear-glue");
    expect(glues).toHaveLength(1);
    expect(visibleText(glues[0] as Element)).toBe("。");
  });

  it("does not move punctuation into a link", () => {
    const tree = typeset("[$k$](https://a.b)。");
    const link = byTag(tree, "a")[0] as Element;
    expect(byClass(link, "bear-glue")).toHaveLength(0);
    expect(visibleText(link)).not.toContain("。");
    expect(visibleText(tree)).toContain("。");
  });

  it("splits a long formula so only the last base travels with a trailing period", () => {
    const markdown = "得 $a=b=c$。";
    const original = markdownToHast(markdown);
    const tree = typeset(markdown);
    const glue = byClass(tree, "bear-glue");
    expect(glue).toHaveLength(1);
    expect(baseTexts(glue[0])).toEqual(["c"]);
    expect(visibleText(glue[0])).toBe("。");
    const outside = baseTexts(tree).slice(0, -1);
    expect(outside).toEqual(["a=", "b="]);
    expect(baseTexts(tree)).toEqual(baseTexts(original));
  });

  it("splits a long formula into opening and closing segments", () => {
    const markdown = "（$a=b=c$）";
    const original = markdownToHast(markdown);
    const tree = typeset(markdown);
    const glue = byClass(tree, "bear-glue");
    expect(glue).toHaveLength(2);
    expect(baseTexts(glue[0])).toEqual(["a="]);
    expect(baseTexts(glue[1])).toEqual(["c"]);
    expect(visibleText(glue[0])).toBe("（");
    expect(visibleText(glue[1])).toBe("）");
    expect(baseTexts(tree)).toEqual(baseTexts(original));
  });

  it("omits the middle segment when a long formula has two bases", () => {
    const tree = typeset("（$a=b$）");
    const glue = byClass(tree, "bear-glue");
    expect(glue).toHaveLength(2);
    expect(baseTexts(glue[0])).toEqual(["a="]);
    expect(baseTexts(glue[1])).toEqual(["b"]);
    expect(visibleText(glue[0])).toBe("（");
    expect(visibleText(glue[1])).toBe("）");
    expect(byClass(tree, "katex")).toHaveLength(2);
    expect(byClass(tree, "base")).toHaveLength(2);
  });

  it("keeps a single-base formula whole inside glue", () => {
    const tree = typeset("$x$。");
    const glue = byClass(tree, "bear-glue");
    expect(glue).toHaveLength(1);
    expect(byClass(tree, "katex")).toHaveLength(1);
    expect(baseTexts(glue[0])).toEqual(["x"]);
    expect(byClass(glue[0] as Element, "katex-mathml")).toHaveLength(1);
    expect(visibleText(glue[0])).toBe("。");
  });

  it("splits a long formula inside strong and only glues the last segment", () => {
    const markdown = "**得 $a=b=c$**。";
    const original = markdownToHast(markdown);
    const tree = typeset(markdown);
    const strong = byTag(tree, "strong")[0] as Element;
    const glue = byClass(strong, "bear-glue");
    expect(glue).toHaveLength(1);
    expect(baseTexts(glue[0])).toEqual(["c"]);
    expect(visibleText(glue[0])).toBe("。");
    expect(byClass(tree, "bear-glue")).toHaveLength(1);
    expect(baseTexts(strong)).toEqual(["a=", "b=", "c"]);
    expect(baseTexts(tree)).toEqual(baseTexts(original));
  });

  it("keeps one katex-mathml per formula after splitting", () => {
    for (const markdown of ["得 $a=b=c$。", "（$a=b=c$）", "（$a=b$）", "**得 $a=b=c$**。"]) {
      const before = byClass(markdownToHast(markdown), "katex-mathml");
      const after = byClass(typeset(markdown), "katex-mathml");
      expect(before).toHaveLength(1);
      expect(after).toHaveLength(1);
    }
  });

  it("splits identically on repeated renders without changing the input", () => {
    const tree = markdownToHast("得 $a=b=c$。");
    const before = JSON.stringify(tree);
    const first = typesetHast(tree, CLASSES);
    const second = typesetHast(tree, CLASSES);
    expect(JSON.stringify(tree)).toBe(before);
    expect(JSON.stringify(second)).toBe(JSON.stringify(first));
  });
});

describe("typesetHast — numeric inline code", () => {
  it("turns numeric inline code into a plain span", () => {
    const tree = typeset("得到 `2, 4, 8, 16` 和 `1 − 2 × 3 ÷ 4 = …`。");
    expect(byTag(tree, "code")).toHaveLength(0);
    const numbers = byClass(tree, "bear-num");
    expect(numbers).toHaveLength(2);
    expect(numbers.map(elementText)).toEqual(["2, 4, 8, 16", "1 − 2 × 3 ÷ 4 = …"]);
  });

  it("keeps code with letters as code", () => {
    const tree = typeset("`X=5`、`2^n`、`1+x`、`count`");
    expect(byTag(tree, "code")).toHaveLength(4);
    expect(byClass(tree, "bear-num")).toHaveLength(0);
  });

  it("does not convert a fenced code block", () => {
    const tree = typeset("```\n42\n```");
    expect(byTag(tree, "code")).toHaveLength(1);
    expect(byClass(tree, "bear-num")).toHaveLength(0);
  });
});

describe("typesetHast — immutability and edge cases", () => {
  const markdown = '他说"第 $k$ 个"，得到 `2, 4, 8, 16`。';

  it("returns a new tree and never changes the input", () => {
    const tree = markdownToHast(markdown);
    const before = JSON.stringify(tree);
    const first = typesetHast(tree, CLASSES);
    const second = typesetHast(tree, CLASSES);
    expect(first).not.toBe(tree);
    expect(JSON.stringify(tree)).toBe(before);
    expect(JSON.stringify(second)).toBe(JSON.stringify(first));
  });

  it("handles empty text, only a formula and an English paragraph", () => {
    expect(() => typeset("")).not.toThrow();
    expect(() => typeset("$x$")).not.toThrow();
    expect(() => typeset("$$T(n)=c$$")).not.toThrow();
    expect(visibleText(typeset("Hello, world."))).toBe("Hello, world.");
  });
});

describe("typesetHast — after markTerms", () => {
  it("keeps term marks while quotes and glue are applied", () => {
    const index: TermIndex = {
      byKey: new Map([
        [
          "全称例示",
          {
            key: "全称例示",
            term: "全称例示",
            en: "universal instantiation",
            definition: "从全称命题推出一个实例。",
            page: "全称例示",
            path: "/wiki/discrete/全称例示.md",
            subjectId: "discrete",
            subjectTitle: "离散数学",
            lesson: "D5",
            date: "2026-11-17",
          },
        ],
      ]),
      keys: ["全称例示"],
    };
    const marked = markTerms(markdownToHast('他说"全称例示"和 $k$。'), new Set(["全称例示"]), index);
    const tree = typesetHast(marked, CLASSES);
    const terms = collect(tree, (node) => node.type === "element" && classesOf(node).includes("xg-term"));
    expect(terms).toHaveLength(1);
    expect(visibleText(tree)).toBe("他说“全称例示”和 。");
    expect(byClass(tree, "bear-glue")).toHaveLength(1);
  });
});
