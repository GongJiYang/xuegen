import { describe, expect, it } from "vitest";
import { readBearCss } from "./read-bear-css.js";

const CSS = readBearCss();

function ruleBody(selector: string): string {
  const start = CSS.indexOf(`${selector} {`);
  expect(start, `missing ${selector}`).toBeGreaterThan(-1);
  const end = CSS.indexOf("}", start);
  return CSS.slice(start + selector.length + 2, end);
}

function decl(selector: string, property: string): string | null {
  const match = ruleBody(selector).match(new RegExp(`${property}:\\s*([^;]+);`));
  return match?.[1]?.trim() ?? null;
}

describe("canvas page visual rules", () => {
  it("title is stronger and lines up with the top bar text", () => {
    expect(decl('[data-skin="bear"] .bear-canvas-page-title', "left")).toBe("1.4em");
    expect(decl('[data-skin="bear"] .bear-canvas-page-title', "max-width")).toContain("calc(100% - 380px)");
    const title = '[data-skin="bear"] .bear-canvas-title-btn';
    expect(decl(title, "justify-content")).toBe("flex-start");
    expect(decl(title, "font-size")).toBe("var(--fs-2)");
    expect(decl(title, "font-weight")).toBe("600");
    expect(decl(title, "color")).toBe("var(--ink)");
    expect(ruleBody(`${title}:hover`)).toContain("background");
    expect(decl('[data-skin="bear"] .bear-canvas-title-btn[data-empty]', "color")).toBe("var(--soft)");
    const titleText = '[data-skin="bear"] .bear-canvas-title-text';
    expect(decl(titleText, "overflow")).toBe("hidden");
    expect(decl(titleText, "text-overflow")).toBe("ellipsis");
    expect(decl(titleText, "min-width")).toBe("0");
  });

  it("uncolored page notes and materials drop the left bar and use a faint dot", () => {
    const note = '[data-skin="bear"] .bear-canvas[data-canvas-mode="page"] .bear-node[data-kind="note"]:not([data-color])';
    expect(decl(`${note}::before`, "display")).toBe("none");
    expect(decl(`${note} .bear-node-dot`, "background")).toBe("var(--faint)");
    const material = '[data-skin="bear"] .bear-canvas[data-canvas-mode="page"] .bear-node[data-kind="material"]:not([data-color]) .bear-node-dot';
    expect(decl(material, "background")).toBe("var(--faint)");
  });

  it("material list rows share a 28px single-line height, indent three levels and leave room under 打开原文", () => {
    const row = ruleBody('[data-skin="bear"] .bear-mat-sec');
    expect(row).toContain("align-items:center");
    expect(row).toContain("min-height:28px");
    expect(row).toContain("padding:0 8px");
    expect(row).not.toContain("margin");
    expect(decl('[data-skin="bear"] .bear-mat-tri', "height")).toBe("28px");
    expect(decl('[data-skin="bear"] .bear-mat-tri-gap', "width")).toBe("16px");
    expect(decl('[data-skin="bear"] .bear-mat-tri-gap', "height")).toBe("28px");
    expect(decl('[data-skin="bear"] .bear-mat-sec[data-level="3"]', "padding-left")).toBe("40px");
    expect(ruleBody('[data-skin="bear"] .bear-mat-foot')).toContain("var(--sp-3)");
  });

  it("shelf dialog rows are compact single-line rows with separators and a fixed footer", () => {
    const dlg = '[data-skin="bear"] .bear-dlg.bear-mat-dlg';
    expect(ruleBody(dlg)).toContain("display:flex");
    expect(ruleBody(dlg)).toContain("overflow:hidden");
    const groups = '[data-skin="bear"] .bear-mat-groups';
    expect(decl(groups, "overflow-y")).toBe("auto");
    expect(ruleBody(groups)).toContain("min-height:0");
    expect(decl('[data-skin="bear"] .bear-mat-choice-text b', "font-size")).toBe("var(--fs-2)");
    expect(decl('[data-skin="bear"] .bear-mat-choice-text b', "text-overflow")).toBe("ellipsis");
    expect(decl('[data-skin="bear"] .bear-mat-choice-text small', "text-overflow")).toBe("ellipsis");
    expect(decl('[data-skin="bear"] .bear-mat-choice .bear-cc-box', "flex")).toBe("none");
    expect(decl('[data-skin="bear"] .bear-mat-dlg-foot', "flex")).toBe("none");
    expect(ruleBody('[data-skin="bear"] .bear-mat-choice')).toContain("border-bottom");
  });

  it("material row actions show on hover or focus, page range yields without shifting, and status colors are fixed", () => {
    expect(CSS).toContain('[data-skin="bear"] .bear-mat-end { display:grid;');
    expect(CSS).toContain('[data-skin="bear"] .bear-mat-end > * { grid-area:1 / 1; }');
    expect(CSS).toContain('[data-skin="bear"] .bear-mat-act--hover { opacity:0; pointer-events:none; }');
    expect(CSS).toContain('[data-skin="bear"] .bear-mat-sec:hover .bear-mat-act--hover');
    expect(CSS).toContain('[data-skin="bear"] .bear-mat-sec:focus-within .bear-mat-act--hover');
    expect(CSS).toContain('[data-skin="bear"] .bear-mat-sec:hover .bear-mat-end .bear-mat-range');
    const hoverRange = '[data-skin="bear"] .bear-mat-sec:hover .bear-mat-end .bear-mat-range';
    const focusRange = '[data-skin="bear"] .bear-mat-sec:focus-within .bear-mat-end .bear-mat-range';
    expect(decl(hoverRange, "visibility")).toBe("hidden");
    expect(decl(hoverRange, "pointer-events")).toBe("none");
    expect(decl(focusRange, "visibility")).toBe("hidden");
    expect(decl(focusRange, "pointer-events")).toBe("none");
    expect(CSS).toContain('[data-skin="bear"] .bear-mat-act--status[data-status="teaching"] { color:var(--accent-11); }');
    expect(CSS).toContain('[data-skin="bear"] .bear-mat-act--status[data-status="done"] { color:var(--soft); }');
    expect(CSS).toContain('[data-skin="bear"] .bear-lesson-check {');
    expect(CSS).toContain("border-top:1px solid var(--rule)");
  });

  it("uncolored page links use the flow gray, thicker than flow", () => {
    const link = '[data-skin="bear"] .bear-canvas[data-canvas-mode="page"] .bear-canvas-edge[data-kind="link"]';
    expect(decl(link, "stroke")).toBe("var(--nc, var(--gray-8))");
    expect(decl(link, "stroke-width")).toBe("2.5");
  });
});

describe("canvas page far zoom rules", () => {
  it("shows only titles on lesson and material cards when far, keeping notes unchanged", () => {
    const prefix = '[data-skin="bear"] .bear-canvas[data-canvas-mode="page"][data-far]';
    for (const selector of [
      `${prefix} .bear-node[data-kind="card"] .bear-node-head`,
      `${prefix} .bear-node[data-kind="card"] .bear-lesson-p`,
      `${prefix} .bear-node[data-kind="card"] .bear-lesson-check`,
      `${prefix} .bear-node[data-kind="card"] .bear-lesson-foot`,
      `${prefix} .bear-node[data-kind="material"] .bear-node-head`,
      `${prefix} .bear-node[data-kind="material"] .bear-mat-meta`,
      `${prefix} .bear-node[data-kind="material"] .bear-mat-list`,
      `${prefix} .bear-node[data-kind="material"] .bear-mat-foot`,
    ]) {
      expect(decl(selector, "visibility")).toBe("hidden");
    }
    const title = `${prefix} .bear-node[data-kind="card"] .bear-node-title`;
    expect(decl(title, "color")).toBe("transparent");
    expect(decl(title, "position")).toBe("relative");
    expect(decl(title, "font-size")).toBeNull();
    const titleOverlay = `${title}::after`;
    expect(decl(titleOverlay, "content")).toBe("attr(data-title)");
    expect(decl(titleOverlay, "position")).toBe("absolute");
    expect(decl(titleOverlay, "font-size")).toContain("var(--fs-6)");
    expect(decl(titleOverlay, "line-height")).toContain("var(--lh-6)");
    expect(decl(titleOverlay, "-webkit-line-clamp")).toBe("3");
    expect(decl(titleOverlay, "overflow")).toBe("hidden");
    const materialTitle = `${prefix} .bear-node[data-kind="material"] .bear-mat-title`;
    expect(decl(materialTitle, "color")).toBe("transparent");
    expect(decl(materialTitle, "position")).toBe("relative");
    expect(decl(materialTitle, "font-size")).toBeNull();
    const materialOverlay = `${materialTitle}::after`;
    expect(decl(materialOverlay, "content")).toBe("attr(data-title)");
    expect(decl(materialOverlay, "position")).toBe("absolute");
    expect(decl(materialOverlay, "font-size")).toContain("var(--fs-3)");
    expect(decl(materialOverlay, "line-height")).toContain("var(--lh-3)");
    expect(decl(materialOverlay, "-webkit-line-clamp")).toBe("3");
    expect(decl(materialOverlay, "overflow")).toBe("hidden");
    expect(CSS).not.toContain(`${prefix} .bear-node[data-kind="note"]`);
  });
});

describe("canvas page stack and tidy visual rules", () => {
  it("only programmatic moves transition with dur-3 and ease-em; capsule stays above the card corner", () => {
    const moving = '[data-skin="bear"] .bear-canvas[data-canvas-mode="page"] .bear-canvas-slot.is-moving';
    const body = ruleBody(moving);
    expect(body).toContain("transition");
    expect(body).toContain("var(--dur-3)");
    expect(body).toContain("var(--ease-em)");
    expect(ruleBody('[data-skin="bear"] .bear-canvas-slot')).not.toContain("transition");
    const cap = '[data-skin="bear"] .bear-canvas-stack-cap';
    expect(decl(cap, "position")).toBe("absolute");
    expect(decl(cap, "top")).toBe("-28px");
    expect(decl(cap, "right")).toBe("0");
    expect(decl(cap, "background")).toBe("var(--card)");
    expect(decl(cap, "border-color")).toBe("var(--rule)");
    expect(decl(cap, "color")).toBe("var(--ink)");
    expect(decl(cap, "font-size")).toBe("var(--fs-1)");
    expect(decl(cap, "font-weight")).toBe("600");
    expect(ruleBody('[data-skin="bear"] button.bear-canvas-stack-cap:not(:disabled):hover')).toContain("var(--accent");
  });
});
