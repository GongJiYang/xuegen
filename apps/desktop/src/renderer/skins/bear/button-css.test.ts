// @vitest-environment node
import { describe, expect, it } from "vitest";
import { readBearBaseCss, readBearCss, readBearSkinCss } from "./read-bear-css.js";

const CSS = readBearCss();
const PREFIX = '[data-skin="bear"] ';

function rule(selector: string): string {
  const head = `${selector} {`;
  const start = CSS.indexOf(head);
  expect(start, `no rule found for ${head}`).toBeGreaterThan(-1);
  const bodyStart = start + head.length;
  const end = CSS.indexOf("}", bodyStart);
  expect(end, `rule ${head} has no closing brace`).toBeGreaterThan(-1);
  return CSS.slice(bodyStart, end);
}

function declarationNames(body: string): string[] {
  return body
    .split(";")
    .map((part) => part.split(":")[0]?.trim() ?? "")
    .filter((name) => name !== "");
}

const stripped = CSS.replace(/\/\*[\s\S]*?\*\//g, "");

describe("bear buttons in CSS", () => {
  it("defines the 13px step and the shared radius and duration tokens", () => {
    expect(stripped).toContain("--fs-1b: 13px");
    expect(stripped).toContain("--lh-1b: 18px");
    expect(stripped).toContain("--r-3: 16px");
    expect(stripped).toContain("--r-pill: 999px");
    expect(stripped).toContain("--dur-1: 120ms");
    expect(stripped).toContain("--ease-out: ease-out");
  });

  it("gives the base button the 28px small size and UI face", () => {
    const body = rule(`${PREFIX}.bear-btn`);
    expect(body).toContain("height:28px");
    expect(body).toContain("padding:0 10px");
    expect(body).toContain("border-radius:var(--r-2)");
    expect(body).toContain("font-family:var(--font-ui)");
    expect(body).toContain("font-size:var(--fs-1)");
    expect(body).toContain("line-height:var(--lh-1)");
  });

  it("gives the md size 32px and the 13px step", () => {
    const body = rule(`${PREFIX}.bear-btn--md`);
    expect(body).toContain("height:32px");
    expect(body).toContain("padding:0 14px");
    expect(body).toContain("font-size:var(--fs-1b)");
    expect(body).toContain("line-height:var(--lh-1b)");
  });

  it("only lets the base button, md size, icon button and the compact table row set button dimensions", () => {
    const offenders: string[] = [];
    const RULE = /([^{}]+)\{([^{}]*)\}/g;
    for (const match of stripped.matchAll(RULE)) {
      const group = match[1] ?? "";
      const body = match[2] ?? "";
      const names = declarationNames(body);
      for (const selector of group.split(",").map((part) => part.trim())) {
        if (!selector.includes(".bear-btn")) continue;
        if (selector === `${PREFIX}.bear-btn` || selector === `${PREFIX}.bear-btn--md`) continue;
        if (selector === `${PREFIX}.bear-sp-krowline .bear-btn`) continue;
        if (selector.startsWith(`${PREFIX}.bear-btn-icon`)) continue;
        if (names.some((name) => name === "height" || name === "font-size" || name === "border-radius")) {
          offenders.push(selector);
        }
      }
    }
    expect(offenders).toEqual([]);
  });

  it("keeps the compact table row button as the only size exception", () => {
    const body = rule(`${PREFIX}.bear-sp-krowline .bear-btn`);
    expect(body).toContain("min-height:24px");
    expect(body).toContain("height:24px");
    expect(body).toContain("padding:0 6px");
    expect(declarationNames(body).sort()).toEqual(["height", "min-height", "padding"]);
  });

  it("defines the four button variants with the shared colors", () => {
    const primary = rule(`${PREFIX}.bear-btn-primary`);
    expect(primary).toContain("background:var(--accent-11)");
    expect(primary).toContain("color:var(--card)");
    expect(rule(`${PREFIX}.bear-btn-primary:not(:disabled):hover`)).toContain("background:var(--gray-12)");
    const primaryDisabled = rule(`${PREFIX}.bear-btn-primary:disabled`);
    expect(primaryDisabled).toContain("background:var(--gray-4)");
    expect(primaryDisabled).toContain("color:var(--gray-8)");

    const secondary = rule(`${PREFIX}.bear-btn-secondary`);
    expect(secondary).toContain("border:1px solid var(--rule)");
    expect(secondary).toContain("color:var(--ink)");
    const secondaryHover = rule(`${PREFIX}.bear-btn-secondary:not(:disabled):hover`);
    expect(secondaryHover).toContain("background:var(--gray-3)");
    expect(secondaryHover).toContain("border-color:var(--gray-8)");
    expect(rule(`${PREFIX}.bear-btn-secondary:disabled`)).toContain("border-color:var(--hairline)");

    expect(rule(`${PREFIX}.bear-btn-ghost`)).toContain("color:var(--soft)");
    const ghostHover = rule(`${PREFIX}.bear-btn-ghost:not(:disabled):hover`);
    expect(ghostHover).toContain("background:var(--gray-3)");
    expect(ghostHover).toContain("color:var(--ink)");

    expect(rule(`${PREFIX}.bear-btn-accent`)).toContain("color:var(--accent-11)");
    const accentHover = rule(`${PREFIX}.bear-btn-accent:not(:disabled):hover`);
    expect(accentHover).toContain("background:var(--accent-3)");
    expect(accentHover).toContain("color:var(--accent-11)");
    expect(accentHover).not.toContain("underline");
  });

  it("starts skin.css with the base import", () => {
    const first = readBearSkinCss()
      .replace(/\/\*[\s\S]*?\*\//g, "")
      .trim()
      .split("\n")[0]
      ?.trim();
    expect(first).toBe('@import "./base.css";');
  });

  it("moves variables, the button reset and button primitives into base.css", () => {
    const base = readBearBaseCss();
    expect(base).toContain("/* 变量 */");
    expect(base).toContain("/* 重置 */");
    expect(base).toContain("/* 基础件 · 按钮 */");
    expect(base).toContain('[data-skin="bear"] {');
    expect(base).toContain("--fs-1b: 13px");
    expect(base).toContain(`${PREFIX}.bear-btn {`);
    expect(base).toContain(`${PREFIX}.bear-btn-icon {`);
    expect(base).toContain(`${PREFIX}button {`);
  });

  it("defines the circular icon button and its md, hover and primary variants", () => {
    const icon = rule(`${PREFIX}.bear-btn-icon`);
    expect(icon).toContain("width:28px");
    expect(icon).toContain("padding:0");
    expect(icon).toContain("border-radius:50%");
    expect(icon).toContain("color:var(--soft)");
    expect(icon).toContain("font-size:15px");
    expect(rule(`${PREFIX}.bear-btn-icon.bear-btn--md`)).toContain("width:32px");
    const hover = rule(`${PREFIX}.bear-btn-icon:not(:disabled):hover`);
    expect(hover).toContain("background:var(--gray-3)");
    expect(hover).toContain("color:var(--ink)");
    expect(rule(`${PREFIX}.bear-btn-icon.bear-btn-primary`)).toContain("color:var(--card)");
  });

  it("keeps migrated buttons free of dimensions and paint in skin.css", () => {
    const migrated = [
      "bear-ap-submit",
      "bear-lx-go",
      "bear-think-send",
      "bear-up-btn",
      "bear-keys-btn",
      "bear-ap-back",
      "bear-mr-act",
      "bear-pb-btn",
      "bear-sp-trash-restore",
      "bear-csend",
      "bear-cplus",
      "bear-study-hide",
      "bear-side-toggle",
      "bear-side-searchicon",
      "bear-map-x",
      "bear-mm-btn",
    ];
    const migratedSelectors = [
      `${PREFIX}.bear-lesson-card > button`,
      `${PREFIX}.bear-ap-acts button:not(.bear-ap-submit)`,
      `${PREFIX}.bear-ap-followup-row button`,
    ];
    const forbidden = new Set(["height", "font-size", "border-radius", "background", "padding", "border", "color"]);
    const skin = readBearSkinCss().replace(/\/\*[\s\S]*?\*\//g, "");
    const offenders: string[] = [];
    const RULE = /([^{}]+)\{([^{}]*)\}/g;
    for (const match of skin.matchAll(RULE)) {
      const group = match[1] ?? "";
      const body = match[2] ?? "";
      const names = declarationNames(body);
      for (const selector of group.split(",").map((part) => part.trim())) {
        const normalized = selector.replace(/\s+/g, " ");
        const last = (normalized.split(/\s+/).pop() ?? "").replace(/\([^)]*\)/g, "");
        const selectorHit = migratedSelectors.some(
          (hook) => normalized === hook || normalized.startsWith(`${hook}:`),
        );
        const hit =
          selectorHit || migrated.find((cls) => new RegExp(`\\.${cls}(?![A-Za-z0-9_-])`).test(last));
        if (!hit) continue;
        const allowed = selector.includes(".bear-csend.is-stop") ? names.filter((name) => name !== "background") : names;
        const bad = allowed.filter(
          (name) =>
            forbidden.has(name) || name.startsWith("border-") || name.startsWith("background-"),
        );
        if (bad.length > 0) offenders.push(`${selector} -> ${bad.join(",")}`);
      }
    }
    expect(offenders).toEqual([]);
  });
});
