// @vitest-environment node
import { describe, expect, it } from "vitest";
import { readBearBaseCss, readBearCss, readBearSkinCss } from "./read-bear-css.js";

const BASE = readBearBaseCss();
const SKIN = readBearSkinCss().replace(/\/\*[\s\S]*?\*\//g, "");
const CSS = readBearCss().replace(/\/\*[\s\S]*?\*\//g, "");
const PREFIX = '[data-skin="bear"] ';
const RULE = /([^{}]+)\{([^{}]*)\}/g;

function rule(selector: string): string {
  for (const match of CSS.matchAll(RULE)) {
    const group = match[1] ?? "";
    if (group.split(",").some((part) => part.trim().replace(/\s+/g, " ") === selector)) return match[2] ?? "";
  }
  throw new Error(`no rule found for ${selector}`);
}

function declarationNames(body: string): string[] {
  return body
    .split(";")
    .map((part) => part.split(":")[0]?.trim() ?? "")
    .filter((name) => name !== "");
}

const MIGRATED = [
  "bear-keys-input",
  "bear-cc-input",
  "bear-cp-input",
  "bear-side-folder-input",
  "bear-card-input",
  "bear-sp-askinput",
  "bear-model-select",
  "bear-ap-input",
  "bear-ap-followup-input",
  "bear-article-check-input",
  "bear-article-ask-input",
  "bear-ri-paste",
  "bear-think-input",
];

const MIGRATED_SELECTORS = [
  `${PREFIX}.bear-rt-add input`,
  `${PREFIX}.bear-canvas-float input`,
  `${PREFIX}.bear-daydlg textarea`,
];

describe("bear inputs in CSS", () => {
  it("moves the input and textarea primitives into base.css", () => {
    expect(BASE).toContain("/* 基础件 · 输入框 */");
    expect(BASE).toContain(`${PREFIX}.bear-input {`);
    expect(BASE).toContain(`${PREFIX}.bear-input--sm {`);
    expect(BASE).toContain(`${PREFIX}.bear-textarea {`);
    expect(BASE).toContain(`${PREFIX}.bear-textarea--body {`);
    expect(BASE).toContain(`${PREFIX}select.bear-input {`);
  });

  it("defines the 32px input and its states", () => {
    const input = rule(`${PREFIX}.bear-input`);
    expect(input).toContain("height:32px");
    expect(input).toContain("padding:0 10px");
    expect(input).toContain("border:1px solid var(--rule)");
    expect(input).toContain("border-radius:var(--r-2)");
    expect(input).toContain("background:var(--card)");
    expect(input).toContain("color:var(--ink)");
    expect(input).toContain("font-family:var(--font-ui)");
    expect(input).toContain("font-size:var(--fs-1b)");
    expect(input).toContain("line-height:var(--lh-1b)");
    expect(input).toContain("min-width:0");
    expect(input).toContain("transition: border-color var(--dur-1) var(--ease-out)");

    const sm = rule(`${PREFIX}.bear-input--sm`);
    expect(sm).toContain("height:28px");
    expect(sm).toContain("font-size:var(--fs-1)");
    expect(sm).toContain("line-height:var(--lh-1)");

    expect(rule(`${PREFIX}.bear-input::placeholder`)).toContain("color:var(--faint)");
    expect(rule(`${PREFIX}.bear-textarea::placeholder`)).toContain("color:var(--faint)");

    const focus = rule(`${PREFIX}.bear-input:focus`);
    expect(focus).toContain("outline:2px solid var(--accent-4)");
    expect(focus).toContain("outline-offset:0");
    expect(focus).toContain("border-color:var(--accent-9)");
    expect(rule(`${PREFIX}.bear-textarea:focus`)).toContain("border-color:var(--accent-9)");

    const disabled = rule(`${PREFIX}.bear-input:disabled`);
    expect(disabled).toContain("background:var(--gray-2)");
    expect(disabled).toContain("color:var(--faint)");
    expect(disabled).toContain("cursor:not-allowed");
    expect(rule(`${PREFIX}.bear-textarea:disabled`)).toContain("background:var(--gray-2)");

    const select = rule(`${PREFIX}select.bear-input`);
    expect(select).toContain("padding-right:28px");
  });

  it("defines the textarea, its body-face modifier and layout", () => {
    const textarea = rule(`${PREFIX}.bear-textarea`);
    expect(textarea).toContain("padding:8px 10px");
    expect(textarea).toContain("border:1px solid var(--rule)");
    expect(textarea).toContain("border-radius:var(--r-2)");
    expect(textarea).toContain("background:var(--gray-1)");
    expect(textarea).toContain("color:var(--ink)");
    expect(textarea).toContain("font-family:var(--font-ui)");
    expect(textarea).toContain("font-size:var(--fs-2)");
    expect(textarea).toContain("line-height:var(--lh-2r)");
    expect(textarea).toContain("resize:vertical");
    expect(textarea).toContain("min-width:0");

    const body = rule(`${PREFIX}.bear-textarea--body`);
    expect(body).toContain("font-family:var(--font-body)");
    expect(body).toContain("font-size:var(--bear-body-size)");
    expect(body).toContain("line-height:1.6");
  });

  it("keeps migrated inputs free of visual declarations in skin.css", () => {
    const forbidden = new Set(["height", "padding", "border", "border-radius", "background", "font-size", "color", "font"]);
    const offenders: string[] = [];
    for (const match of SKIN.matchAll(RULE)) {
      const group = match[1] ?? "";
      const names = declarationNames(match[2] ?? "");
      for (const selector of group.split(",").map((part) => part.trim())) {
        const normalized = selector.replace(/\s+/g, " ");
        const last = (normalized.split(/\s+/).pop() ?? "").replace(/\([^)]*\)/g, "");
        const hit =
          MIGRATED_SELECTORS.includes(normalized) ||
          MIGRATED.find((cls) => new RegExp(`\\.${cls}(?![A-Za-z0-9_-])`).test(last));
        if (!hit) continue;
        const bad = names.filter(
          (name) => forbidden.has(name) || name.startsWith("border-") || name.startsWith("background-"),
        );
        if (bad.length > 0) offenders.push(`${selector} -> ${bad.join(",")}`);
      }
    }
    expect(offenders).toEqual([]);
  });

  it("keeps the subject ask box free of its own frame", () => {
    const body = rule(`${PREFIX}.bear-sp-askbox`);
    expect(declarationNames(body).sort()).toEqual(["align-items", "display", "gap"]);
    expect(body.replace(/\s+/g, " ")).toContain("gap:8px");
    expect(SKIN).not.toContain(`${PREFIX}.bear-sp-askbox:focus-within`);
  });

  it("keeps the tabpanel native-input fallback from out-ranking the primitives", () => {
    const fallback =
      `${PREFIX}.bear-tabpanels :where(input:not(.bear-input), textarea:not(.bear-textarea), select:not(.bear-input))`;
    expect(CSS).toContain(fallback);
    expect(CSS).toContain(
      `${PREFIX}.bear-tabpanels :where(input:not(.bear-input), textarea:not(.bear-textarea)):focus`,
    );
    for (const selector of [
      `${PREFIX}.bear-tabpanels input {`,
      `${PREFIX}.bear-tabpanels textarea {`,
      `${PREFIX}.bear-tabpanels select {`,
    ]) {
      expect(CSS).not.toContain(selector);
    }
  });
});
