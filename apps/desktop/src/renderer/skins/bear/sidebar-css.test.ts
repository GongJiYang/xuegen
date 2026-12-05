// @vitest-environment node
/**
 * Guard: the sidebar grid must fill the window height. `.bear-app` is a grid, and
 * without an explicit `grid-template-rows` its only row is `auto`, so `.bear-root`'s
 * `height:100%` no longer resolves and the whole page grows to content height — the
 * control panel composer ends up below the viewport.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const CSS = readFileSync(join(fileURLToPath(new URL(".", import.meta.url)), "skin.css"), "utf8");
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

describe("bear sidebar layout in CSS", () => {
  it("pins the grid to one viewport-height row", () => {
    const body = rule(`${PREFIX}.bear-app`);
    expect(body.replace(/\s+/g, " ")).toContain("grid-template-rows:minmax(0,1fr)");
    expect(body.replace(/\s+/g, " ")).toContain("height:100%");
  });

  it("lets .bear-root shrink inside the grid", () => {
    const body = rule(`${PREFIX}.bear-app > .bear-root`);
    expect(body.replace(/\s+/g, " ")).toContain("min-height:0");
  });

  it("enlarges the sidebar logo and its collapsed column", () => {
    expect(rule(`${PREFIX}.bear-side-logo`).replace(/\s+/g, " ")).toContain("height:44px");
    expect(rule(`${PREFIX}.bear-side[data-collapsed] .bear-side-logo`).replace(/\s+/g, " ")).toContain("height:36px");
    expect(rule(`${PREFIX}.bear-app[data-side="collapsed"]`).replace(/\s+/g, " ")).toContain("grid-template-columns:60px minmax(0,1fr)");
  });

  it("gives the card panel heading a gap before its action", () => {
    const body = rule(`${PREFIX}.bear-cards .bear-section`).replace(/\s+/g, " ");
    expect(body).toContain("display:flex");
    expect(body).toContain("gap:var(--sp-3)");
  });

  it("separates the shelf progress sub-heading from the block above", () => {
    const body = rule(`${PREFIX}.bear-page-sub`).replace(/\s+/g, " ");
    expect(body).toContain("border-top:1px solid var(--hairline)");
  });

  it("hides the session-list caret on full pages", () => {
    expect(rule(`${PREFIX}.bear-app[data-page] .bear-title-caret`).replace(/\s+/g, " ")).toContain("display:none");
  });

  it("resets the today card inside the transcript to panel type", () => {
    const body = rule(`${PREFIX}.bear-body .bear-today-card`).replace(/\s+/g, " ");
    expect(body).toContain("font-family:var(--font-ui)");
    expect(body).toContain("font-size:var(--fs-2)");
    expect(body).toContain("line-height:var(--lh-2)");
  });

  it("drops the markdown ### prefix and heading margins inside the today card", () => {
    const flat = CSS.replace(/\s+/g, " ");
    expect(flat).toContain(`${PREFIX}.bear-body .bear-today-card h2::before,`);
    expect(flat).toMatch(/\.bear-body \.bear-today-card h4::before \{ content:none; \}/);
    expect(flat).toContain(`${PREFIX}.bear-body .bear-today-card h2,`);
    expect(flat).toMatch(/\.bear-body \.bear-today-card h4 \{ margin:0; \}/);
  });
});
