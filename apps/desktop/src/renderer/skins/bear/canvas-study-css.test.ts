// @vitest-environment node
import { describe, expect, it } from "vitest";
import { readBearCss } from "./read-bear-css.js";

const CSS = readBearCss();
const PREFIX = '[data-skin="bear"] ';

function ruleBody(selector: string): string {
  const start = CSS.indexOf(`${selector} {`);
  expect(start, `missing ${selector}`).toBeGreaterThan(-1);
  const end = CSS.indexOf("}", start);
  return CSS.slice(start + selector.length + 2, end);
}

function darkBlock(): string {
  const head = "@media (prefers-color-scheme: dark)";
  const start = CSS.indexOf(head);
  expect(start).toBeGreaterThan(-1);
  const open = CSS.indexOf("{", start);
  const close = CSS.indexOf("\n  }", open);
  return CSS.slice(open, close);
}

function baseRoot(): string {
  return ruleBody('[data-skin="bear"]');
}

function tokenName(raw: string): string {
  const match = /var\(\s*(--[A-Za-z0-9_-]+)/.exec(raw);
  return match?.[1] ?? raw.trim();
}

describe("canvas study panel CSS", () => {
  it("keeps every text size at least 12px and pairs font size with line height", () => {
    const offenders: string[] = [];
    for (const match of CSS.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
      const selector = match[1] ?? "";
      const body = match[2] ?? "";
      if (!/bear-cstudy|data-canvas-study|bear-canvas-study/.test(selector)) continue;
      const size = /font-size:\s*(\d+(?:\.\d+)?)px/.exec(body);
      if (size !== null && Number(size[1]) < 12) offenders.push(selector.trim());
      if (/font-size:\s*var\(--fs-/.test(body)) {
        expect(body, `${selector.trim()} should pair line-height`).toMatch(/line-height:\s*var\(--lh-/);
      }
    }
    expect(offenders).toEqual([]);
    expect(ruleBody(`${PREFIX}.bear-cstudy-term`)).toContain("font-size:var(--fs-1b)");
    expect(ruleBody(`${PREFIX}.bear-cstudy-term-en`)).toContain("font-size:var(--fs-1)");
    expect(ruleBody(`${PREFIX}.bear-cstudy-status`)).toContain("font-size:var(--fs-1)");
  });

  it("uses only tokens that have light and dark values", () => {
    const light = baseRoot();
    const dark = darkBlock();
    const used = new Set<string>();
    for (const match of CSS.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
      const selector = match[1] ?? "";
      const body = match[2] ?? "";
      if (!/bear-cstudy|data-canvas-study|bear-canvas-study/.test(selector)) continue;
      for (const token of body.matchAll(/var\(\s*(--[A-Za-z0-9_-]+)/g)) used.add(token[1]!);
    }
    expect(used.size).toBeGreaterThan(0);
    for (const name of used) {
      const defined = new RegExp(`${name}:\\s*([^;]+);`).exec(light);
      expect(defined, `${name} should exist in the light root`).not.toBeNull();
      if (name.startsWith("--fs-") || name.startsWith("--lh-") || name.startsWith("--sp-") || name.startsWith("--r-") || name.startsWith("--font-")) continue;
      const darkDirect = new RegExp(`${name}:\\s*([^;]+);`).exec(dark);
      if (darkDirect !== null) continue;
      const value = defined?.[1] ?? "";
      if (!value.includes("var(")) {
        expect(darkDirect, `${name} has no dark value`).not.toBeNull();
        continue;
      }
      const alias = tokenName(value);
      expect(new RegExp(`${alias}:\\s*[^;]+;`).test(dark), `${name} -> ${alias} missing in dark`).toBe(true);
    }
  });

  it("scrolls inside the panel body and floats on narrow windows without blocking canvas chrome", () => {
    const body = ruleBody(`${PREFIX}.bear-study-body`);
    expect(body).toContain("overflow-y:auto");
    expect(body).toContain("overscroll-behavior-y:none");
    expect(CSS).toContain(".bear-study[data-canvas-study] { top:96px; }");
    expect(CSS).toContain(".bear-app:has(.bear-study[data-canvas-study]) .bear-canvas-tools { right:376px; }");
    expect(CSS).toContain(".bear-app:has(.bear-study[data-canvas-study]) .bear-canvas-ask");
    expect(ruleBody(`${PREFIX}.bear-study-slot > .bear-study`)).toContain("position:static");
  });
});
