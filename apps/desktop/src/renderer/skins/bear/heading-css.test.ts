// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { readBearBaseCss, readBearCss } from "./read-bear-css.js";

const CSS = readBearCss();
const BASE = readBearBaseCss();
const PLAIN = CSS.replace(/\/\*[\s\S]*?\*\//g, "");
const BASE_PLAIN = BASE.replace(/\/\*[\s\S]*?\*\//g, "");
const PREFIX = '[data-skin="bear"] ';
const PROSE = ":is(.bear-answer > div, .bear-node-p, .bear-article-p, .bear-callout, .bear-think-full, .bear-think-fb, .bear-note-md)";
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

  it("正文行高 1.8、段距 0.9em，列表项之间 0.4em 只写给正文直接子元素", () => {
    expect(flat(bodyFor(`${PREFIX}.bear-body`))).toContain("line-height:1.8");
    expect(flat(bodyFor(`${PREFIX}.bear-body p`))).toContain("margin:0 0 0.9em");
    expect(RULES.some((rule) => rule.selector === `${PREFIX}.bear-body li + li`)).toBe(false);
    const list = flat(bodyFor(`${PREFIX}${PROSE} > :is(ul, ol) > li + li`));
    expect(list).toContain("margin-top:0.4em");
  });

  it("普通标题回到 1em、600、1.3em 0 0.6em，不放回 # 前缀", () => {
    for (const tag of ["h1", "h2", "h3", "h4"]) {
      const body = flat(bodyFor(`${PREFIX}.bear-body ${tag}`));
      expect(body, tag).toContain("font-size:1em");
      expect(body, tag).toContain("font-weight:600");
      expect(body, tag).toContain("margin:1.3em 0 0.6em");
      expect(body, tag).not.toContain("font-family");
      expect(body, tag).not.toContain("line-height");
    }
  });

  it("正文的直接子元素标题用黑体分层次，行高 1.4，上下 1.5em/0.5em", () => {
    const base = flat(bodyFor(`${PREFIX}${PROSE} > :is(h1, h2, h3, h4)`));
    expect(base).toContain("font-family:var(--font-head)");
    expect(base).toContain("font-weight:600");
    expect(base).toContain("line-height:1.4");
    expect(base).toContain("margin:1.5em 0 0.5em");
    expect(flat(bodyFor(`${PREFIX}${PROSE} > :is(h1, h2)`))).toContain("font-size:1.3em");
    expect(flat(bodyFor(`${PREFIX}${PROSE} > h3`))).toContain("font-size:1.17em");
    expect(flat(bodyFor(`${PREFIX}${PROSE} > h4`))).toContain("font-size:1em");
  });

  it("只有整张卡或整条回答开头的标题上边是 0.4em", () => {
    const selector = `${PREFIX}:is(.bear-node-paras > .bear-node-p:first-child, .bear-answer > div:first-child) > :is(h1, h2, h3, h4):first-child`;
    expect(flat(bodyFor(selector))).toContain("margin-top:0.4em");
    expect(PLAIN).not.toMatch(/\.bear-body\s+(?::where\([^)]*\)|:is\(h1[^)]*\)):first-child/);
  });

  it("正文新规则都用直接子元素，工具步骤不会被碰到", () => {
    const proseRules = RULES.filter((entry) => entry.selector.includes(PROSE));
    expect(proseRules.length).toBeGreaterThanOrEqual(6);
    for (const entry of proseRules) {
      expect(entry.selector, entry.selector).toMatch(/\)\s*>/);
    }
    const first = RULES.find((entry) =>
      entry.selector.includes(":is(.bear-node-paras > .bear-node-p:first-child, .bear-answer > div:first-child)"),
    );
    expect(first, "no first-child prose rule").toBeDefined();
    expect(first?.selector).toMatch(/\)\s*>/);
  });

  it("公式大小、粘住标点、单独成行的公式居中且过宽时自己横向滚动", () => {
    for (const selector of [
      `${PREFIX}.bear-body .katex`,
      `${PREFIX}.bear-lesson-p .katex`,
      `${PREFIX}.bear-lx-reader .katex`,
      `${PREFIX}.bear-reader-body.is-page .katex`,
    ]) {
      expect(flat(bodyFor(selector)), selector).toContain("font-size:1.08em");
    }
    expect(flat(bodyFor(`${PREFIX}.bear-body .katex .base`))).toContain("padding-block:0.14em");
    expect(flat(bodyFor(`${PREFIX}.bear-lesson-p .katex .base`))).toContain("padding-block:0");
    expect(flat(bodyFor(`${PREFIX}.bear-glue`))).toContain("white-space:nowrap");
    expect(RULES.some((rule) => rule.selector === `${PREFIX}.bear-body .bear-glue`)).toBe(false);
    for (const selector of [
      `${PREFIX}.bear-body .katex-display`,
      `${PREFIX}.bear-lesson-p .katex-display`,
      `${PREFIX}.bear-lx-reader .katex-display`,
      `${PREFIX}.bear-reader-body.is-page .katex-display`,
    ]) {
      const display = flat(bodyFor(selector));
      expect(display, selector).toContain("text-align:center");
      expect(display, selector).toContain("overflow-x:auto");
    }
  });

  it("行内 code 的浅灰底只给正文、表格和三处阅读区，pre 里的不加", () => {
    const selectors = [
      `${PREFIX}${PROSE} > :is(p, ul, ol, blockquote, h1, h2, h3, h4) code:not(pre > code)`,
      `${PREFIX}.bear-table :not(pre) > code`,
      `${PREFIX}.bear-lesson-p :not(pre) > code`,
      `${PREFIX}.bear-lx-reader :not(pre) > code`,
      `${PREFIX}.bear-reader-body.is-page :not(pre) > code`,
    ];
    for (const selector of selectors) {
      const body = flat(bodyFor(selector));
      expect(body, selector).toContain("background:var(--code-bg)");
      expect(body, selector).toContain("border-radius:var(--r-1)");
      expect(body, selector).toContain("padding:0.1em 0.3em");
    }
    expect(flat(bodyFor(`${PREFIX}.bear-body code`))).toContain("font-family:var(--font-mono)");
    expect(flat(bodyFor(`${PREFIX}.bear-body code`))).toContain("font-size:0.86em");
    expect(bodyFor(`${PREFIX}.bear-body code`)).not.toContain("background");
    expect(RULES.some((rule) => rule.selector === `${PREFIX}.bear-body :not(pre) > code`)).toBe(false);
  });

  it("段落里直接写的行内 code 选得中，代码块里的选不中", () => {
    const selector = `${PREFIX}${PROSE} > :is(p, ul, ol, blockquote, h1, h2, h3, h4) code:not(pre > code)`;
    const host = document.createElement("div");
    host.innerHTML =
      '<div data-skin="bear"><div class="bear-node-p"><p><code id="a"></code></p><ul><li><pre><code id="b"></code></pre></li></ul></div></div>';
    expect(host.querySelector("#a")?.matches(selector)).toBe(true);
    expect(host.querySelector("#b")?.matches(selector)).toBe(false);
  });

  it("讲义里的小标题和对话、画布一样用黑体", () => {
    expect(flat(bodyFor(`${PREFIX}.bear-lx-reader :is(h1, h2, h3, h4)`))).toContain("font-family:var(--font-head)");
  });

  it("下课卡和确认框里学根写的话保持 14px 界面字体", () => {
    for (const parent of [".bear-end-report", ".bear-ask-wrote-body"]) {
      const body = flat(bodyFor(`${PREFIX}${parent} .bear-answer`));
      expect(body, parent).toContain("font-family:var(--font-ui)");
      expect(body, parent).toContain("font-size:var(--fs-2)");
      expect(body, parent).toContain("line-height:var(--lh-2)");
    }
  });

  it("上课画布的卡片标题用黑体，卡片中间的小标题上边是 0.7em 加段距", () => {
    expect(flat(bodyFor(`${PREFIX}.bear-body h3.bear-node-title`))).toContain("font-family:var(--font-head)");
    expect(flat(bodyFor(`${PREFIX}.bear-node-p + .bear-node-p > :is(h1, h2, h3, h4):first-child`))).toContain(
      "margin-top:0.7em",
    );
  });

  it("今日卡、确认框、下课卡的行高和段距复位仍然保留", () => {
    const today = flat(bodyFor(`${PREFIX}.bear-body .bear-today-card`));
    expect(today).toContain("font-family:var(--font-ui)");
    expect(today).toContain("font-size:var(--fs-2)");
    expect(today).toContain("line-height:var(--lh-2)");
    expect(flat(bodyFor(`${PREFIX}.bear-body .bear-today-card p`))).toContain("margin:0 0 0.7em");
    expect(flat(bodyFor(`${PREFIX}.bear-body .bear-today-card h3`))).toContain("margin:0");
    expect(flat(bodyFor(`${PREFIX}.bear-body .bear-ask:not(.bear-canvas-ask-dock)`))).toContain("line-height:1.75");
    expect(flat(bodyFor(`${PREFIX}.bear-body .bear-ask p`))).toContain("margin:0 0 0.7em");
    const end = `${PREFIX}.bear-body .bear-end-card:not(.bear-end-bar)`;
    expect(flat(bodyFor(end))).toContain("line-height:1.75");
    expect(flat(bodyFor(`${end} p`))).toContain("margin:0 0 0.7em");
  });

  it("对话里的 .bear-answer 不设字体、字号和左右 padding，画布回答节点保持原样", () => {
    const canvas = `${PREFIX}.bear-node[data-kind="answer"] .bear-answer`;
    const canvasBody = flat(bodyFor(canvas));
    expect(canvasBody).toContain("padding:0 var(--sp-4) var(--sp-3)");
    expect(canvasBody).toContain("font-family:var(--font-ui)");
    expect(canvasBody).toContain("font-size:var(--fs-2)");
    expect(canvasBody).toContain("line-height:var(--lh-2)");
    for (const entry of RULES) {
      const last = entry.selector.split(/\s+/).pop() ?? "";
      if (!/^\.bear-answer(?:\[[^\]]*\]|:[A-Za-z0-9_-]+)*$/.test(last)) continue;
      if (entry.selector.includes('.bear-node[data-kind="answer"]')) continue;
      if (/\.bear-(end-report|ask-wrote-body) \.bear-answer$/.test(entry.selector)) continue;
      const body = flat(entry.body);
      expect(body, entry.selector).not.toContain("font-family");
      expect(body, entry.selector).not.toContain("font-size");
      expect(body, entry.selector).not.toMatch(/\bpadding(?:-(?:left|right))?:/);
    }
  });

  it(".bear-node-p 段距是 0.9em，最后一段和「想一想」不贴上", () => {
    const block = flat(bodyFor(`${PREFIX}.bear-node-p`));
    expect(block).toContain("margin:0 -8px calc(0.9em - 4px)");
    expect(flat(bodyFor(`${PREFIX}.bear-node-p > :last-child`))).toContain("margin-bottom:0");
    expect(flat(bodyFor(`${PREFIX}.bear-node-p:has(> .bear-node-p-acts) > :nth-last-child(2)`))).toContain("margin-bottom:0");
    expect(flat(bodyFor(`${PREFIX}.bear-node-p:last-child`))).toContain("margin-bottom:calc(0.9em + 12px)");
    expect(flat(bodyFor(`${PREFIX}.bear-node-p:hover`))).toContain("background:color-mix");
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

  it("范围含 § 与 –，不含 —", () => {
    const faces = [...BASE_PLAIN.matchAll(/@font-face\s*\{([^}]*)\}/g)].map((match) => match[1] ?? "");
    const num = faces.filter((body) => /font-family:\s*["']?BearTextNum["']?/.test(body));
    expect(num).toHaveLength(2);
    for (const body of num) {
      const range = /unicode-range:\s*([^;]+)/.exec(body)?.[1] ?? "";
      expect(range).toMatch(/U\+A7/);
      expect(range).toMatch(/U\+2013/);
      expect(range).not.toMatch(/U\+2014/);
    }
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

describe("画布卡片标题", () => {
  it("原 .bear-node-title 和 .bear-body 里的覆盖规则都在", () => {
    const original = flat(bodyFor(`${PREFIX}.bear-node-title`));
    expect(original).toContain("margin:4px 40px 14px");
    expect(original).toContain("font-size:var(--fs-6)");
    expect(original).toContain("line-height:var(--lh-6)");
    const override = flat(bodyFor(`${PREFIX}.bear-body h3.bear-node-title`));
    expect(override).toContain("margin:4px 40px 14px");
    expect(override).toContain("font-size:max(var(--fs-6), 1.4em)");
    expect(override).toContain("line-height:1.3");
    expect(override).not.toContain("!important");
  });

  it("覆盖规则优先级高于 .bear-body h3", () => {
    const heading = specificity(`${PREFIX}.bear-body h3`);
    const override = `${PREFIX}.bear-body h3.bear-node-title`;
    expect(greater(specificity(override), heading)).toBe(true);
  });
});
