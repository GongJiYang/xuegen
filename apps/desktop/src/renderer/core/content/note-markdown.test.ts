import { describe, expect, it } from "vitest";
import type { Element } from "hast";
import { markdownToHast } from "./markdown-to-hast.js";
import { parseNote } from "./note-markdown.js";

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

function treeText(tree: unknown): string {
  let value = "";
  const visit = (node: unknown): void => {
    if (typeof node !== "object" || node === null) return;
    const record = node as { type?: string; value?: unknown; children?: unknown[] };
    if (record.type === "text" && typeof record.value === "string") value += record.value;
    if (Array.isArray(record.children)) record.children.forEach(visit);
  };
  visit(tree);
  return value;
}

function hasClass(tree: unknown, className: string): boolean {
  let found = false;
  const visit = (node: unknown): void => {
    if (typeof node !== "object" || node === null) return;
    const record = node as { properties?: { className?: unknown }; children?: unknown[] };
    const classes = record.properties?.className;
    if (Array.isArray(classes) && classes.includes(className)) found = true;
    if (Array.isArray(record.children)) record.children.forEach(visit);
  };
  visit(tree);
  return found;
}

function mathCount(tree: unknown): number {
  let count = 0;
  const visit = (node: unknown): void => {
    if (typeof node !== "object" || node === null) return;
    const record = node as { type?: string; properties?: { className?: unknown }; children?: unknown[] };
    const classes = record.properties?.className;
    if (Array.isArray(classes) && classes.includes("katex")) count += 1;
    if (Array.isArray(record.children)) record.children.forEach(visit);
  };
  visit(tree);
  return count;
}

function annotationTexts(tree: unknown): string[] {
  return collect(tree, "annotation")
    .map((element) => treeText(element).trim())
    .filter((text) => text !== "");
}

describe("parseNote — raw symbols", () => {
  it("shows angle brackets and html-like text as characters", () => {
    const angle = parseNote("vector<int> v;", false);
    expect(treeText(angle.tree)).toContain("vector<int> v;");
    const div = parseNote("<div>块里的字</div>", false);
    expect(treeText(div.tree)).toContain("<div>块里的字</div>");
    expect(collect(div.tree, "div")).toHaveLength(0);
  });

  it("keeps money amounts as text and only parses real formulas", () => {
    const prices = parseNote("价格 $5，涨到 $8", false);
    expect(mathCount(prices.tree)).toBe(0);
    expect(plainText(prices.tree)).toBe("价格 $5，涨到 $8");
    const mixed = parseNote("$5，公式 $x+1$ 和 $8", false);
    expect(mathCount(mixed.tree)).toBe(1);
    expect(annotationTexts(mixed.tree)).toEqual(["x+1"]);
    expect(plainText(mixed.tree)).toContain("$5，公式");
    expect(plainText(mixed.tree)).toContain("和 $8");
    const formula = parseNote(String.raw`行内 $e^{i\pi}+1=0$ 收尾`, false);
    expect(mathCount(formula.tree)).toBe(1);
    expect(annotationTexts(formula.tree)[0]).toContain("e^{i\\pi}+1=0");
  });

  it("leaves dollars inside inline code and code blocks untouched", () => {
    const inline = parseNote("价格 `$5` 和 `$8`", false);
    const inlineCode = collect(inline.tree, "code");
    expect(inlineCode).toHaveLength(2);
    expect(treeText(inlineCode[0])).toBe("$5");
    expect(treeText(inlineCode[1])).toBe("$8");
    const block = parseNote("```\n价格 $5 和 $8\n```", false);
    const code = collect(block.tree, "code");
    expect(code).toHaveLength(1);
    expect(treeText(code[0])).toBe("价格 $5 和 $8\n");
  });

  it("parses single-line and multi-line display math as standalone formulas", () => {
    for (const source of ["$$x+1$$", "$$\nx+1\n$$"]) {
      const result = parseNote(source, false);
      expect(hasClass(result.tree, "katex-display")).toBe(true);
      expect(mathCount(result.tree)).toBe(1);
    }
  });
});

describe("parseNote — line breaks and blocks", () => {
  it("turns single newlines into breaks inside one paragraph", () => {
    const result = parseNote("第一行\n第二行\n第三行", false);
    expect(collect(result.tree, "p")).toHaveLength(1);
    expect(collect(result.tree, "br")).toHaveLength(2);
  });

  it("uses a blank line for a new paragraph", () => {
    const result = parseNote("第一段\n\n第二段", false);
    expect(collect(result.tree, "p")).toHaveLength(2);
  });

  it("treats four leading spaces as a paragraph and fenced code as pre", () => {
    const indented = parseNote("    code", false);
    expect(collect(indented.tree, "p")).toHaveLength(1);
    expect(collect(indented.tree, "pre")).toHaveLength(0);
    const fenced = parseNote("```\n  a\n    b\n```", false);
    expect(collect(fenced.tree, "pre")).toHaveLength(1);
    expect(treeText(collect(fenced.tree, "pre")[0])).toBe("  a\n    b\n");
  });

  it("does not use --- as a heading underline", () => {
    const result = parseNote("标题样子\n---\n下面", false);
    expect(collect(result.tree, "h1")).toHaveLength(0);
    expect(collect(result.tree, "h2")).toHaveLength(0);
    expect(collect(result.tree, "p")).toHaveLength(2);
    expect(collect(result.tree, "hr")).toHaveLength(1);
  });

  it("keeps # headings and rejects #tag", () => {
    const heading = parseNote("# 标题", false);
    expect(collect(heading.tree, "h1")).toHaveLength(1);
    const tag = parseNote("#标签", false);
    expect(collect(tag.tree, "h1")).toHaveLength(0);
    expect(treeText(tag.tree)).toBe("#标签");
  });
});

describe("parseNote — long numbers and ordered lists", () => {
  it("keeps four or more digits at the line start as text, not an ordered list", () => {
    for (const source of ["2026. 是年份", "2026) 是年份", "  2026. 是年份"]) {
      const result = parseNote(source, false);
      expect(collect(result.tree, "ol")).toHaveLength(0);
      expect(treeText(result.tree).trim()).toBe(source.trim());
    }
    const line = parseNote("第一行\n2026. 是年份\n下一行", false);
    expect(collect(line.tree, "ol")).toHaveLength(0);
    expect(treeText(line.tree)).toContain("2026. 是年份");
  });

  it("still parses 1., 12. and 100. as ordered lists", () => {
    for (const [source, text] of [
      ["1. 一", "一"],
      ["12. 十二", "十二"],
      ["100. 一百", "一百"],
    ] as const) {
      const result = parseNote(source, false);
      expect(collect(result.tree, "ol")).toHaveLength(1);
      expect(collect(result.tree, "li")).toHaveLength(1);
      expect(treeText(result.tree).trim()).toBe(text);
    }
  });

  it("does not touch long numbers inside fenced code", () => {
    const result = parseNote("```\n2026. 是年份\n```", false);
    const pre = collect(result.tree, "pre")[0];
    expect(pre).toBeDefined();
    expect(treeText(pre)).toBe("2026. 是年份\n");
    expect(treeText(pre)).not.toContain("\\");
  });
});

describe("parseNote — asterisks and underscores", () => {
  it("keeps multiplication asterisks literal", () => {
    for (const source of ["3*4*5 = 60", "2**3**4", "a * b"]) {
      const result = parseNote(source, false);
      expect(treeText(result.tree)).toBe(source);
      expect(collect(result.tree, "em")).toHaveLength(0);
      expect(collect(result.tree, "strong")).toHaveLength(0);
    }
  });

  it("still parses real emphasis and bold", () => {
    const em = parseNote("这*重点*是", false);
    expect(collect(em.tree, "em")).toHaveLength(1);
    const strong = parseNote("**粗体**", false);
    expect(collect(strong.tree, "strong")).toHaveLength(1);
  });

  it("keeps underscore delimiters literal while formatting inside them", () => {
    for (const source of ["__init__", "snake_case_name", "_x_"]) {
      const result = parseNote(source, false);
      expect(treeText(result.tree)).toBe(source);
      expect(collect(result.tree, "em")).toHaveLength(0);
      expect(collect(result.tree, "strong")).toHaveLength(0);
    }
    const nested = parseNote("_**x**_", false);
    expect(collect(nested.tree, "em")).toHaveLength(0);
    const strong = collect(nested.tree, "strong");
    expect(strong).toHaveLength(1);
    expect(treeText(strong[0])).toBe("x");
    const paragraph = collect(nested.tree, "p")[0];
    expect(paragraph?.children[0]).toMatchObject({ type: "text", value: "_" });
    expect(paragraph?.children[2]).toMatchObject({ type: "text", value: "_" });
  });
});

describe("parseNote — shared markdown constructs", () => {
  for (const source of [
    "- 甲\n- 乙",
    "- [x] 完成",
    "> 引用一句话",
    "~~删掉~~",
    "[文字](https://example.com/a)",
    "看 [[概念]] 和 [[wiki/a|标签]]",
  ]) {
    it(`matches markdownToHast for ${JSON.stringify(source)}`, () => {
      expect(parseNote(source, false).tree).toEqual(markdownToHast(source));
    });
  }
});

describe("parseNote — singleLine", () => {
  it("keeps only one paragraph with inline formatting and literal block marks", () => {
    const result = parseNote("# 一\n- 二 **三** $x$", true);
    expect(collect(result.tree, "h1")).toHaveLength(0);
    expect(collect(result.tree, "ul")).toHaveLength(0);
    expect(collect(result.tree, "p")).toHaveLength(1);
    expect(collect(result.tree, "strong")).toHaveLength(1);
    expect(mathCount(result.tree)).toBe(1);
    const text = treeText(result.tree);
    expect(text).toContain("一");
    expect(text).toContain("- 二");
  });

  it("drops one to six leading heading marks at the start only", () => {
    for (const source of ["# 标题", "###### 标题", "  ## 标题"]) {
      const result = parseNote(source, true);
      expect(treeText(result.tree)).toBe("标题");
      expect(result.plain).toBe("标题");
    }
    for (const source of ["#", "# "]) {
      const result = parseNote(source, true);
      expect(treeText(result.tree).trim()).toBe("");
      expect(result.plain).toBe("");
    }
    for (const source of ["#标签", "####### 七", "甲 # 乙"]) {
      const result = parseNote(source, true);
      expect(treeText(result.tree)).toBe(source);
      expect(result.plain).toBe(source);
    }
    expect(collect(parseNote("# 标题", false).tree, "h1")).toHaveLength(1);
    expect(parseNote("# 标题", false).plain).toBe("标题");
  });

  it("keeps ordered list, quote and triple backticks as text", () => {
    for (const source of ["1. 一", "> 一", "```code```"]) {
      const result = parseNote(source, true);
      expect(collect(result.tree, "p")).toHaveLength(1);
      expect(collect(result.tree, "pre")).toHaveLength(0);
      expect(collect(result.tree, "blockquote")).toHaveLength(0);
      expect(collect(result.tree, "ol")).toHaveLength(0);
      expect(treeText(result.tree)).toBe(source);
    }
  });
});

describe("parseNote — plain", () => {
  it("returns one flattened line with plain math once", () => {
    const result = parseNote("# 标题\n**粗** `c` $x^2$", false);
    expect(result.plain).toBe("标题 粗 c x²");
    expect(result.plain).not.toContain("#");
    expect(result.plain).not.toContain("*");
    expect(result.plain).not.toContain("`");
    expect(result.plain.match(/x²/g)).toHaveLength(1);
  });

  it("handles empty and whitespace-only input", () => {
    for (const source of ["", "   "]) {
      const full = parseNote(source, false);
      expect(full.plain).toBe("");
      const single = parseNote(source, true);
      expect(single.plain).toBe("");
    }
  });
});

describe("parseNote — safety", () => {
  it("never produces script elements or javascript links", () => {
    const script = parseNote("<script>alert(1)</script>", false);
    expect(collect(script.tree, "script")).toHaveLength(0);
    const link = parseNote("[x](javascript:alert(1))", false);
    const links = collect(link.tree, "a");
    for (const element of links) {
      expect(String(element.properties?.href ?? "")).not.toContain("javascript:");
    }
  });

  it("网址里的 $ 不多出反斜杠", () => {
    const url = "https://a.example/c_d?x=$5&y=$6";
    expect(parseNote(url, false).plain).toBe(url);
    expect(JSON.stringify(parseNote(url, false).tree)).not.toContain("%5C");
    expect(parseNote(`${url} 花了 $5`, true).plain).toBe(`${url} 花了 $5`);
  });

  it("钱数不和后面行内代码里的 $ 配成公式", () => {
    expect(parseNote("`$a` 和 $5 `$b`", false).plain).toBe("$a 和 $5 $b");
  });
});

function plainText(tree: unknown): string {
  let value = "";
  const visit = (node: unknown): void => {
    if (typeof node !== "object" || node === null) return;
    const record = node as {
      type?: string;
      tagName?: string;
      value?: unknown;
      properties?: { className?: unknown };
      children?: unknown[];
    };
    const classes = record.properties?.className;
    if (record.type === "element" && Array.isArray(classes) && classes.includes("katex")) return;
    if (record.type === "text" && typeof record.value === "string") value += record.value;
    if (Array.isArray(record.children)) record.children.forEach(visit);
  };
  visit(tree);
  return value;
}
