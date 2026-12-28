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
  "bear-answer-status-link",
  "bear-ap-more",
  "bear-ap-retry",
  "bear-article-backlink",
  "bear-article-pages",
  "bear-ask-concepts",
  "bear-cc-ask",
  "bear-cc-older",
  "bear-cc-side",
  "bear-change-undo",
  "bear-cp-link",
  "bear-exercise-go",
  "bear-hist-more",
  "bear-keys-add",
  "bear-keys-quiet",
  "bear-lx-open",
  "bear-map-open",
  "bear-notice-action",
  "bear-notice-dismiss",
  "bear-p4-link",
  "bear-p4-more",
  "bear-pb-link",
  "bear-pd-toggle",
  "bear-pg-mats-toggle",
  "bear-pin-collapse",
  "bear-pin-expand",
  "bear-pin-jump",
  "bear-plan-more",
  "bear-sessions-more",
  "bear-sessions-new",
  "bear-shelf-open",
  "bear-side-more",
  "bear-sp-ahead",
  "bear-sp-continue",
  "bear-sp-shelf",
  "bear-turn-tools",
  "bear-up-link",
];

describe("bear links in CSS", () => {
  it("moves the link primitive and modifiers into base.css", () => {
    expect(BASE).toContain("/* 基础件 · 文字链 */");
    expect(BASE).toContain(`${PREFIX}.bear-link {`);
    expect(BASE).toContain(`${PREFIX}.bear-link--soft {`);
    expect(BASE).toContain(`${PREFIX}.bear-link--md {`);
    expect(BASE).toContain(`${PREFIX}.bear-link--inherit {`);
    expect(BASE).toContain(`${PREFIX}.bear-link:disabled {`);
    expect(BASE).toContain(`${PREFIX}.bear-link:focus-visible {`);
  });

  it("defines the accent text link and its states", () => {
    const link = rule(`${PREFIX}.bear-link`);
    expect(link).toContain("display:inline-flex");
    expect(link).toContain("align-items:center");
    expect(link).toContain("gap:4px");
    expect(link).toContain("padding:0");
    expect(link).toContain("border:0");
    expect(link).toContain("background:none");
    expect(link).toContain("color:var(--accent-11)");
    expect(link).toContain("font-family:var(--font-ui)");
    expect(link).toContain("font-size:var(--fs-1)");
    expect(link).toContain("line-height:var(--lh-1)");
    expect(link).toContain("font-weight:500");
    expect(link).toContain("white-space:nowrap");
    expect(link).toContain("cursor:pointer");
    expect(link).toContain("text-decoration:none");

    const hover = rule(`${PREFIX}.bear-link:not(:disabled):hover`);
    expect(hover).toContain("color:var(--accent-11)");
    expect(hover).toContain("text-decoration:underline");

    const soft = rule(`${PREFIX}.bear-link--soft`);
    expect(soft).toContain("color:var(--soft)");
    expect(soft).toContain("font-weight:400");
    expect(rule(`${PREFIX}.bear-link--soft:not(:disabled):hover`)).toContain("color:var(--ink)");

    const md = rule(`${PREFIX}.bear-link--md`);
    expect(md).toContain("font-size:var(--fs-1b)");
    expect(md).toContain("line-height:var(--lh-1b)");

    const inherit = rule(`${PREFIX}.bear-link--inherit`);
    expect(inherit).toContain("font-size:inherit");
    expect(inherit).toContain("line-height:inherit");

    const disabled = rule(`${PREFIX}.bear-link:disabled`);
    expect(disabled).toContain("color:var(--faint)");
    expect(disabled).toContain("cursor:not-allowed");
    expect(disabled).toContain("text-decoration:none");

    const focus = rule(`${PREFIX}.bear-link:focus-visible`);
    expect(focus).toContain("outline:2px solid var(--accent-9)");
  });

  it("restores link alignment and row height with layout properties", () => {
    const flat = (selector: string): string => rule(selector).replace(/\s+/g, "");
    expect(flat(`${PREFIX}.bear-side-more`)).toContain("display:flex");
    expect(flat(`${PREFIX}.bear-side-more`)).toContain("align-items:center");
    expect(flat(`${PREFIX}.bear-side-more`)).toContain("min-height:24px");
    expect(flat(`${PREFIX}.bear-side-more`)).toContain("margin:0006px");
    expect(flat(`${PREFIX}.bear-pin-collapse`)).toContain("min-height:24px");
    expect(flat(`${PREFIX}.bear-pin-expand`)).toContain("min-height:24px");
    expect(flat(`${PREFIX}.bear-exercise-go`)).toContain("min-height:24px");
    expect(flat(`${PREFIX}.bear-ap-more`)).toContain("min-height:20px");
    expect(flat(`${PREFIX}.bear-ap-retry`)).toContain("min-height:20px");
    expect(flat(`${PREFIX}.bear-cc-side`)).toContain("min-height:24px");
    expect(flat(`${PREFIX}.bear-sessions-more`)).toContain("min-height:24px");
    expect(flat(`${PREFIX}.bear-sessions-more`)).toContain("margin:0var(--sp-2)");
    expect(flat(`${PREFIX}.bear-keys .bear-keys-add`)).toContain("min-height:32px");
    expect(flat(`${PREFIX}.bear-keys .bear-keys-add`)).toContain("margin:8px10px0");
    expect(flat(`${PREFIX}.bear-canvas-outline header .bear-link`)).toContain("min-width:24px");
    expect(flat(`${PREFIX}.bear-canvas-outline header .bear-link`)).toContain("min-height:24px");
  });

  it("keeps the 24px answer-status hit height on error lines only", () => {
    const flat = (selector: string): string => rule(selector).replace(/\s+/g, "");
    expect(flat(`${PREFIX}.bear-answer-status[data-kind="error"] .bear-answer-status-link`)).toContain("min-height:24px");
    expect(SKIN).not.toContain(`${PREFIX}.bear-answer-status-link {`);
  });

  it("removes the old accent link modifier", () => {
    expect(CSS.replace(/\/\*[\s\S]*?\*\//g, "")).not.toContain(".bear-link-accent");
  });

  it("keeps migrated link classes free of visual declarations in skin.css", () => {
    const forbidden = new Set(["color", "font-size", "padding", "background", "text-decoration"]);
    const offenders: string[] = [];
    for (const match of SKIN.matchAll(RULE)) {
      const group = match[1] ?? "";
      const names = declarationNames(match[2] ?? "");
      for (const selector of group.split(",").map((part) => part.trim())) {
        const last = (selector.split(/\s+/).pop() ?? "").replace(/\([^)]*\)/g, "");
        const hit = MIGRATED.find((cls) => new RegExp(`\\.${cls}(?![A-Za-z0-9_-])`).test(last));
        if (!hit) continue;
        const bad = names.filter(
          (name) => forbidden.has(name) || name.startsWith("background-"),
        );
        if (bad.length > 0) offenders.push(`${selector} -> ${bad.join(",")}`);
      }
    }
    expect(offenders).toEqual([]);
  });

  it("leaves no color or font-size on any .bear-link selector in skin.css", () => {
    const offenders: string[] = [];
    for (const match of SKIN.matchAll(RULE)) {
      const group = match[1] ?? "";
      const names = declarationNames(match[2] ?? "");
      for (const selector of group.split(",").map((part) => part.trim())) {
        if (!/\.bear-link(?![A-Za-z0-9_-])/.test(selector)) continue;
        const bad = names.filter((name) => name === "color" || name === "font-size");
        if (bad.length > 0) offenders.push(`${selector} -> ${bad.join(",")}`);
      }
    }
    expect(offenders).toEqual([]);
  });
});
