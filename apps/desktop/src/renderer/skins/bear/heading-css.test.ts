// @vitest-environment node
import { describe, expect, it } from "vitest";
import { readBearBaseCss, readBearCss } from "./read-bear-css.js";

const CSS = readBearCss();
const BASE = readBearBaseCss();
const PLAIN = CSS.replace(/\/\*[\s\S]*?\*\//g, "");
const BASE_PLAIN = BASE.replace(/\/\*[\s\S]*?\*\//g, "");
const PREFIX = '[data-skin="bear"] ';
const RULE = /([^{}]+)\{([^{}]*)\}/g;

function splitSelectors(group: string): string[] {
  const out: string[] = [];
  let depth = 0;
  let start = 0;
  for (let i = 0; i < group.length; i += 1) {
    const ch = group[i];
    if (ch === "(" || ch === "[") depth += 1;
    else if (ch === ")" || ch === "]") depth = Math.max(0, depth - 1);
    else if (ch === "," && depth === 0) {
      out.push(group.slice(start, i));
      start = i + 1;
    }
  }
  out.push(group.slice(start));
  return out;
}

function rulesFrom(text: string): Array<{ selector: string; body: string }> {
  const out: Array<{ selector: string; body: string }> = [];
  for (const match of text.matchAll(RULE)) {
    const group = match[1] ?? "";
    const body = match[2] ?? "";
    for (const part of splitSelectors(group)) {
      out.push({ selector: part.trim().replace(/\s+/g, " "), body });
    }
  }
  return out;
}

const RULES = rulesFrom(PLAIN);
const BASE_RULES = rulesFrom(BASE_PLAIN);

function bodyFor(selector: string): string {
  const bodies = RULES.filter((entry) => entry.selector === selector).map((entry) => entry.body);
  expect(bodies.length, `no rule for ${selector}`).toBeGreaterThan(0);
  return bodies.join("\n");
}

function flat(text: string): string {
  return text.replace(/\s+/g, " ").replace(/:\s+/g, ":").trim();
}

function specificity(selector: string): [number, number, number] {
  const counts: [number, number, number] = [0, 0, 0];
  let index = 0;
  while (index < selector.length) {
    const ch = selector[index] ?? "";
    if (ch === "[") {
      let depth = 1;
      index += 1;
      while (index < selector.length && depth > 0) {
        const next = selector[index];
        if (next === "[") depth += 1;
        else if (next === "]") depth -= 1;
        index += 1;
      }
      counts[1] += 1;
      continue;
    }
    if (ch === "#" || ch === ".") {
      if (ch === "#") counts[0] += 1;
      else counts[1] += 1;
      index += 1;
      while (index < selector.length && /[A-Za-z0-9_-]/.test(selector[index] ?? "")) index += 1;
      continue;
    }
    if (ch === ":") {
      if (selector[index + 1] === ":") {
        counts[2] += 1;
        index += 2;
      } else {
        counts[1] += 1;
        index += 1;
      }
      while (index < selector.length && /[A-Za-z0-9_-]/.test(selector[index] ?? "")) index += 1;
      continue;
    }
    if (/[A-Za-z]/.test(ch)) {
      counts[2] += 1;
      while (index < selector.length && /[A-Za-z0-9_-]/.test(selector[index] ?? "")) index += 1;
      continue;
    }
    index += 1;
  }
  return counts;
}

function greater(left: [number, number, number], right: [number, number, number]): boolean {
  for (let index = 0; index < 3; index += 1) {
    if ((left[index] ?? 0) !== (right[index] ?? 0)) return (left[index] ?? 0) > (right[index] ?? 0);
  }
  return false;
}

describe("Bear 正文标题和正文样式", () => {
  it("标题前不再显示 # 前缀，今日卡和文章标题也不再写 content: none", () => {
    expect(PLAIN).not.toMatch(/content\s*:\s*["']#{2,4}/);
    expect(PLAIN).not.toMatch(/\.bear-today-card[^{}]*::before/);
    expect(PLAIN).not.toMatch(/\.bear-article-title::before/);
  });

  it("正文行高 1.8、段距 0.9em、列表项之间 0.4em", () => {
    expect(flat(bodyFor(`${PREFIX}.bear-body`))).toContain("line-height:1.8");
    expect(flat(bodyFor(`${PREFIX}.bear-body p`))).toContain("margin:0 0 0.9em");
    expect(flat(bodyFor(`${PREFIX}.bear-body li + li`))).toContain("margin-top:0.4em");
  });

  it("h1/h2 1.3em、h3 1.17em、h4 1em，用黑体 600，行高 1.4", () => {
    const cases = [
      ["h1", "1.3em"],
      ["h2", "1.3em"],
      ["h3", "1.17em"],
      ["h4", "1em"],
    ] as const;
    for (const [tag, size] of cases) {
      const body = flat(bodyFor(`${PREFIX}.bear-body ${tag}`));
      expect(body, tag).toContain("font-family:var(--font-head)");
      expect(body, tag).toContain("font-weight:600");
      expect(body, tag).toContain(`font-size:${size}`);
      expect(body, tag).toContain("line-height:1.4");
      expect(body, tag).toContain("margin:1.5em 0 0.5em");
    }
    const first = RULES.find(
      (entry) =>
        entry.selector.startsWith(`${PREFIX}.bear-body`) &&
        entry.selector.includes(":first-child") &&
        flat(entry.body).includes("margin-top:0.4em"),
    );
    expect(first).toBeDefined();
  });

  it("公式大小、粘住标点、单独成行的公式居中且过宽时自己横向滚动", () => {
    expect(flat(bodyFor(`${PREFIX}.bear-body .katex`))).toContain("font-size:1.08em");
    expect(flat(bodyFor(`${PREFIX}.bear-body .katex .base`))).toContain("padding-block:0.14em");
    expect(flat(bodyFor(`${PREFIX}.bear-body .bear-glue`))).toContain("white-space:nowrap");
    const display = flat(bodyFor(`${PREFIX}.bear-body .katex-display`));
    expect(display).toContain("text-align:center");
    expect(display).toContain("overflow-x:auto");
  });

  it("行内 code 用 --code-bg、4px 圆角、0.1em 0.3em 内边距，pre 里的不加", () => {
    const code = flat(bodyFor(`${PREFIX}.bear-body :not(pre) > code`));
    expect(code).toContain("background:var(--code-bg)");
    expect(code).toContain("border-radius:var(--r-1)");
    expect(code).toContain("padding:0.1em 0.3em");
    expect(bodyFor(`${PREFIX}.bear-body code`)).not.toContain("background");
  });

  it("今日卡、确认框、下课卡复位成界面字体，正文样式不漏进去", () => {
    const today = flat(bodyFor(`${PREFIX}.bear-body .bear-today-card`));
    expect(today).toContain("font-family:var(--font-ui)");
    expect(today).toContain("font-size:var(--fs-2)");
    expect(today).toContain("line-height:var(--lh-2)");
    expect(flat(bodyFor(`${PREFIX}.bear-body .bear-today-card p`))).toContain("margin:0 0 0.7em");
    expect(flat(bodyFor(`${PREFIX}.bear-body .bear-today-card h3`))).toContain("font-size:inherit");

    expect(flat(bodyFor(`${PREFIX}.bear-body .bear-ask:not(.bear-canvas-ask-dock)`))).toContain("line-height:1.75");
    expect(flat(bodyFor(`${PREFIX}.bear-body .bear-ask p`))).toContain("margin:0 0 0.7em");

    const end = `${PREFIX}.bear-body .bear-end-card:not(.bear-end-bar)`;
    expect(flat(bodyFor(end))).toContain("line-height:1.75");
    expect(flat(bodyFor(`${end} p`))).toContain("margin:0 0 0.7em");
  });
});

describe("BearTextNum 数字字体", () => {
  it("注册常规和粗体两档，范围不含中文引号和省略号", () => {
    const faces = [...BASE_PLAIN.matchAll(/@font-face\s*\{([^}]*)\}/g)].map((match) => match[1] ?? "");
    const num = faces.filter((body) => /font-family:\s*["']?BearTextNum["']?/.test(body));
    expect(num).toHaveLength(2);
    expect(num.some((body) => /font-weight:\s*400\b/.test(body))).toBe(true);
    expect(num.some((body) => /font-weight:\s*(?:600\s+700|700)\b/.test(body))).toBe(true);
    for (const body of num) {
      expect(body).toMatch(/size-adjust:\s*108%/);
      const range = /unicode-range:\s*([^;]+)/.exec(body)?.[1] ?? "";
      expect(range).not.toBe("");
      for (const match of range.matchAll(/U\+([0-9A-Fa-f]+)(?:-([0-9A-Fa-f]+))?/g)) {
        const start = parseInt(match[1] ?? "0", 16);
        const end = match[2] === undefined ? start : parseInt(match[2], 16);
        for (const forbidden of [0x201c, 0x201d, 0x2026]) {
          expect(start <= forbidden && forbidden <= end, `range includes U+${forbidden.toString(16)}`).toBe(false);
        }
      }
    }
    const all = num.join("\n");
    expect(all).toContain("KaTeX_Main-Regular.woff2");
    expect(all).toContain("KaTeX_Main-Bold.woff2");
  });

  it("苹方那档不带 BearTextNum，宋体和楷体最前面加 BearTextNum，并定义 --font-head", () => {
    const root = /\[data-skin="bear"\]\s*\{([^}]*)\}/.exec(BASE_PLAIN)?.[1] ?? "";
    const fontBody = /--font-body:\s*([^;]+);/.exec(root)?.[1] ?? "";
    expect(fontBody).toContain('"PingFang SC"');
    expect(fontBody).not.toContain("BearTextNum");
    expect(root).toContain('--font-head: "PingFang SC", -apple-system, sans-serif');
    for (const font of ["kai", "song"]) {
      const entry = BASE_RULES.find(
        (rule) => rule.selector === `[data-skin="bear"][data-body-font="${font}"]`,
      );
      expect(entry, font).toBeDefined();
      expect(flat(entry?.body ?? "")).toMatch(/^--font-body:["']?BearTextNum/);
    }
  });
});

describe("画布卡片标题优先级", () => {
  it(".bear-node-title 的规则优先级高于 .bear-body h3，且不用 !important", () => {
    const heading = specificity(`${PREFIX}.bear-body h3`);
    const node = RULES.filter(
      (entry) =>
        entry.selector.endsWith(".bear-node-title") &&
        flat(entry.body).includes("max(var(--fs-6), 1.4em)"),
    );
    expect(node.length).toBeGreaterThan(0);
    for (const entry of node) {
      const body = flat(entry.body);
      expect(body).toContain("margin:4px 40px 14px");
      expect(body).toContain("line-height:1.3");
      expect(body).not.toContain("!important");
      expect(greater(specificity(entry.selector), heading), entry.selector).toBe(true);
    }
  });
});
