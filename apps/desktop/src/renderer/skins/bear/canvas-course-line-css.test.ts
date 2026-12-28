// @vitest-environment node
import { describe, expect, it } from "vitest";
import { readBearCss } from "./read-bear-css.js";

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

describe("course line CSS", () => {
  it("row is 40 high, aligns left with the top bar and has gray-6 borders", () => {
    const body = rule(`${PREFIX}.bear-course-line`);
    expect(body).toContain("height: 40px");
    expect(body).toContain("padding: 0 16px 0 1.4em");
    expect(body).toContain("border-top: 1px solid var(--gray-6)");
    expect(body).toContain("border-bottom: 1px solid var(--gray-6)");
    expect(rule(`${PREFIX}.bear-bar`)).toContain("1.4em");
    expect(rule(`${PREFIX}.bear-canvas-page-title`)).toContain("left:1.4em");
    expect(rule(`${PREFIX}.bear-canvas[data-course-line]`)).toContain("top: 40px");
  });

  it("menu is 440 wide, at most 420 high and scrolls by itself", () => {
    const body = rule(`${PREFIX}.bear-course-menu`);
    expect(body).toContain("width: 440px");
    expect(body).toContain("max-height: 420px");
    expect(body).toContain("overflow-y: auto");
    expect(body).toContain("overscroll-behavior: contain");
  });

  it("no text in the course line or menu is below 12px", () => {
    const RULE = /([^{}]+)\{([^{}]*)\}/g;
    const offenders: string[] = [];
    for (const match of CSS.matchAll(RULE)) {
      const selector = match[1] ?? "";
      const body = match[2] ?? "";
      if (!selector.includes("bear-course-line") && !selector.includes("bear-course-menu")) continue;
      const size = /font-size:\s*(\d+(?:\.\d+)?)px/.exec(body);
      if (size === null) continue;
      if (Number(size[1]) < 12) offenders.push(selector.trim());
    }
    expect(offenders).toEqual([]);
    expect(rule(`${PREFIX}.bear-course-line-text`)).toContain("font-size: var(--fs-1b)");
    expect(rule(`${PREFIX}.bear-course-line-text`)).toContain("line-height: var(--lh-1b)");
    expect(rule(`${PREFIX}.bear-course-line-actions`)).toContain("font-size: var(--fs-1b)");
    expect(rule(`${PREFIX}.bear-course-menu-course`)).toContain("font-size: var(--fs-1b)");
    expect(rule(`${PREFIX}.bear-course-menu-group small`)).toContain("font-size: var(--fs-1)");
    expect(rule(`${PREFIX}.bear-course-menu-item`)).toContain("font-size: var(--fs-1b)");
  });
});
