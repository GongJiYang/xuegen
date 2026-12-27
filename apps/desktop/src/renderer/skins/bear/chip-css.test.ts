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
    if (group.split(",").some((part) => part.trim() === selector)) return match[2] ?? "";
  }
  throw new Error(`no rule found for ${selector}`);
}

function declarationNames(body: string): string[] {
  return body
    .split(";")
    .map((part) => part.split(":")[0]?.trim() ?? "")
    .filter((name) => name !== "");
}

describe("bear chips and tabs in CSS", () => {
  it("moves the chip and tab primitives into base.css", () => {
    expect(BASE).toContain("/* 基础件 · 胶囊与标签页 */");
    expect(BASE).toContain(`${PREFIX}.bear-chip {`);
    expect(BASE).toContain(`${PREFIX}.bear-tabs {`);
    expect(BASE).toContain(`${PREFIX}.bear-tab {`);
  });

  it("defines the 24px pill chip and its states", () => {
    const chip = rule(`${PREFIX}.bear-chip`);
    expect(chip).toContain("height:24px");
    expect(chip).toContain("padding:0 10px");
    expect(chip).toContain("border-radius:var(--r-pill)");
    expect(chip).toContain("border:1px solid var(--rule)");
    expect(chip).toContain("background:none");
    expect(chip).toContain("color:var(--soft)");
    expect(chip).toContain("font-size:var(--fs-1)");
    expect(chip).toContain("line-height:var(--lh-1)");
    expect(chip).toContain("white-space:nowrap");

    const hover = rule(`${PREFIX}button.bear-chip:not(:disabled):hover`);
    expect(hover).toContain("background:var(--gray-3)");
    expect(hover).toContain("color:var(--ink)");

    for (const selected of [
      `${PREFIX}.bear-chip.is-on`,
      `${PREFIX}.bear-chip[aria-pressed="true"]`,
      `${PREFIX}.bear-chip[aria-selected="true"]`,
    ]) {
      const body = rule(selected);
      expect(body).toContain("background:var(--accent-3)");
      expect(body).toContain("border-color:transparent");
      expect(body).toContain("color:var(--accent-11)");
    }

    for (const selected of [
      `${PREFIX}button.bear-chip.is-on:not(:disabled):hover`,
      `${PREFIX}button.bear-chip[aria-pressed="true"]:not(:disabled):hover`,
      `${PREFIX}button.bear-chip[aria-selected="true"]:not(:disabled):hover`,
    ]) {
      const body = rule(selected);
      expect(body).toContain("background:var(--accent-3)");
      expect(body).toContain("color:var(--accent-11)");
    }

    const quiet = rule(`${PREFIX}.bear-chip--quiet`);
    expect(quiet).toContain("border-color:transparent");
    expect(quiet).toContain("background:var(--gray-3)");
  });

  it("defines the accent chip and the joined chip group", () => {
    const accent = rule(`${PREFIX}.bear-chip--accent`);
    expect(accent).toContain("color:var(--accent-11)");
    expect(accent).toContain("border-color:color-mix(in srgb, var(--accent-9) 45%, transparent)");
    const accentHover = rule(`${PREFIX}button.bear-chip--accent:not(:disabled):hover`);
    expect(accentHover).toContain("background:var(--accent-3)");
    expect(accentHover).toContain("color:var(--accent-11)");

    expect(rule(`${PREFIX}.bear-chip-group`)).toContain("display:inline-flex");
    const next = rule(`${PREFIX}.bear-chip-group > .bear-chip:not(:first-child)`);
    expect(next).toContain("margin-left:-1px");
    expect(next).toContain("border-top-left-radius:0");
    expect(next).toContain("border-bottom-left-radius:0");
    const first = rule(`${PREFIX}.bear-chip-group > .bear-chip:not(:last-child)`);
    expect(first).toContain("border-top-right-radius:0");
    expect(first).toContain("border-bottom-right-radius:0");
  });

  it("leaves the lesson chip splitting to the chip group", () => {
    const offenders: string[] = [];
    for (const match of SKIN.matchAll(RULE)) {
      const group = match[1] ?? "";
      const names = declarationNames(match[2] ?? "");
      for (const selector of group.split(",").map((part) => part.trim())) {
        if (!/\.bear-clesson(?![A-Za-z0-9_-])/.test(selector)) continue;
        if (names.includes("margin-left")) offenders.push(selector);
      }
    }
    expect(offenders).toEqual([]);
  });

  it("defines the 32px tab, hover and selected underline", () => {
    const tabs = rule(`${PREFIX}.bear-tabs`);
    expect(tabs).toContain("display:flex");
    expect(tabs).toContain("gap:2px");
    expect(tabs).toContain("border-bottom:1px solid var(--hairline)");

    const tab = rule(`${PREFIX}.bear-tab`);
    expect(tab).toContain("height:32px");
    expect(tab).toContain("padding:0 10px");
    expect(tab).toContain("margin-bottom:-1px");
    expect(tab).toContain("border-bottom:2px solid transparent");
    expect(tab).toContain("color:var(--soft)");
    expect(tab).toContain("font-size:var(--fs-1b)");
    expect(tab).toContain("line-height:var(--lh-1b)");

    expect(rule(`${PREFIX}.bear-tab:not(:disabled):hover`)).toContain("color:var(--ink)");

    for (const selected of [`${PREFIX}.bear-tab[aria-selected="true"]`, `${PREFIX}.bear-tab.is-on`]) {
      const body = rule(selected);
      expect(body).toContain("color:var(--ink)");
      expect(body).toContain("border-bottom-color:var(--ink)");
    }
  });

  it("keeps migrated chips, tabs and tab bars free of visual declarations in skin.css", () => {
    const migrated = [
      "bear-ask-chip",
      "bear-cp-chip",
      "bear-ds-chip",
      "bear-map-chip",
      "bear-pin-chip",
      "bear-sp-kp",
      "bear-clesson",
      "bear-pill",
      "bear-cp-tabs",
      "bear-cp-tab",
      "bear-sp-tabs",
      "bear-sp-tab",
      "bear-study-tabs",
      "bear-study-tab",
    ];
    const forbidden = new Set(["height", "font-size", "border-radius", "background", "padding", "border"]);
    const offenders: string[] = [];
    for (const match of SKIN.matchAll(RULE)) {
      const group = match[1] ?? "";
      const names = declarationNames(match[2] ?? "");
      for (const selector of group.split(",").map((part) => part.trim())) {
        const last = (selector.split(/\s+/).pop() ?? "").replace(/\([^)]*\)/g, "");
        const hit = migrated.find((cls) => new RegExp(`\\.${cls}(?![A-Za-z0-9_-])`).test(last));
        if (!hit) continue;
        const bad = names.filter((name) => forbidden.has(name));
        if (bad.length > 0) offenders.push(`${selector} -> ${bad.join(",")}`);
      }
    }
    expect(offenders).toEqual([]);
  });

  it("leaves the paragraph ask chips with only positioning and visibility in skin.css", () => {
    const migrated = ["bear-article-p-ask", "bear-node-p-ask"];
    const allowed = new Set(["position", "right", "top", "transform", "opacity", "transition", "display"]);
    const offenders: string[] = [];
    for (const match of SKIN.matchAll(RULE)) {
      const group = match[1] ?? "";
      const names = declarationNames(match[2] ?? "");
      for (const selector of group.split(",").map((part) => part.trim())) {
        const last = (selector.split(/\s+/).pop() ?? "").replace(/\([^)]*\)/g, "");
        const hit = migrated.find((cls) => new RegExp(`\\.${cls}(?![A-Za-z0-9_-])`).test(last));
        if (!hit) continue;
        const bad = names.filter((name) => !allowed.has(name));
        if (bad.length > 0) offenders.push(`${selector} -> ${bad.join(",")}`);
      }
    }
    expect(offenders).toEqual([]);
    expect(rule(`${PREFIX}.bear-article-p-ask`)).toContain("position: absolute");
    const acts = rule(`${PREFIX}.bear-node-p-acts`);
    expect(acts).toContain("position: absolute");
    expect(acts).toContain("left: calc(100% - 6px)");
    expect(acts).toContain("right: -32px");
    expect(acts).toContain("display: flex");
    const ask = rule(`${PREFIX}.bear-node-p-ask`);
    expect(ask).toContain("position: absolute");
    expect(ask).toContain("right: -8px");
    expect(ask).toContain("transform: translateX(100%)");
    const mark = rule(`${PREFIX}.bear-node-p-mark`);
    expect(mark).toContain("padding: 0 6px");
    expect(mark).toContain("flex: none");
    expect(mark).not.toContain("right:");
    expect(mark).not.toContain("transform:");
    expect(rule(`${PREFIX}.bear-node-p-acts::after`)).toContain("width: 8px");
  });
});
