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
    const title = '[data-skin="bear"] .bear-canvas-title-btn';
    expect(decl(title, "font-size")).toBe("var(--fs-2)");
    expect(decl(title, "font-weight")).toBe("600");
    expect(decl(title, "color")).toBe("var(--ink)");
    expect(ruleBody(`${title}:hover`)).toContain("background");
    expect(decl('[data-skin="bear"] .bear-canvas-title-btn[data-empty]', "color")).toBe("var(--soft)");
  });

  it("uncolored page notes drop the left bar and use a faint dot", () => {
    const note = '[data-skin="bear"] .bear-canvas[data-canvas-mode="page"] .bear-node[data-kind="note"]:not([data-color])';
    expect(decl(`${note}::before`, "display")).toBe("none");
    expect(decl(`${note} .bear-node-dot`, "background")).toBe("var(--faint)");
  });

  it("uncolored page links use the flow gray, thicker than flow", () => {
    const link = '[data-skin="bear"] .bear-canvas[data-canvas-mode="page"] .bear-canvas-edge[data-kind="link"]';
    expect(decl(link, "stroke")).toBe("var(--nc, var(--gray-7))");
    expect(decl(link, "stroke-width")).toBe("2.5");
  });
});
