// @vitest-environment jsdom
/**
 * Guard: a subject title row (`.bear-side-folder-headrow`) holds two sibling
 * buttons — the caret and the name. Each used to paint its own hover chip
 * (`.bear-side-caret-btn:hover` a dark 24px square, `.bear-side-item:hover` a
 * lighter bar), so hovering showed two misaligned backgrounds of different
 * height and corner radius. The row must be the only chip: `--side-hi`, 32px
 * tall, 7px corners, on hover and on the open subject alike.
 *
 * The real sheet is injected, so the paint checks are computed styles rather
 * than selector text. Two jsdom limits shape the assertions: there is no
 * `:hover` state (the painted case drives the `:has(> .is-on)` branch, and the
 * `:hover` selector is checked in the sheet) and a `var()` inside `background`
 * is reported unresolved (so the reference is followed through the token block
 * to a concrete colour, which is what a browser paints).
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

// jsdom serves `import.meta.url` over http, so the sheet is read from the app root.
const CSS = readFileSync(join(process.cwd(), "src/renderer/skins/bear/skin.css"), "utf8");
/** Comments are dropped first: one sits between two selectors of a rule. */
const SHEET = CSS.replace(/\/\*[\s\S]*?\*\//g, "");
const TRANSPARENT = new Set(["", "none", "transparent", "rgba(0, 0, 0, 0)", "buttonface"]);

const RULES = [...SHEET.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((match) => ({
  selectors: (match[1] ?? "").split(",").map((selector) => selector.trim()),
  body: match[2] ?? "",
}));

/** The first (light-theme) declaration of a custom property, `var()` chain followed. */
function resolveToken(name: string, depth = 0): string {
  const start = CSS.indexOf(`${name}:`);
  expect(start, `no ${name} token`).toBeGreaterThan(-1);
  const raw = CSS.slice(start + name.length + 1, CSS.indexOf(";", start)).trim();
  const nested = /^var\((--[\w-]+)\)$/.exec(raw);
  if (nested === null) return raw;
  expect(depth, `${name} token chain loops`).toBeLessThan(8);
  return resolveToken(nested[1] as string, depth + 1);
}

function mount(selected: boolean): void {
  document.documentElement.dataset.skin = "bear";
  const style = document.createElement("style");
  style.textContent = SHEET;
  document.head.replaceChildren(style);
  document.body.innerHTML = `
    <div class="bear-side-folder-headrow">
      <button type="button" class="bear-side-caret-btn"></button>
      <button type="button" class="bear-side-item bear-side-folder-head${selected ? " is-on" : ""}"></button>
    </div>`;
}

function styleOf(selector: string): CSSStyleDeclaration {
  const element = document.querySelector<HTMLElement>(selector);
  expect(element, `missing ${selector}`).not.toBeNull();
  return getComputedStyle(element as HTMLElement);
}

/** Whatever the element actually paints with, longhand and shorthand both read. */
function paintOf(selector: string): string[] {
  const style = styleOf(selector);
  return [style.backgroundColor, style.background]
    .map((value) => value.trim())
    .filter((value) => !TRANSPARENT.has(value));
}

describe("bear sidebar subject row hover", () => {
  it("paints one --side-hi chip of 32px with 7px corners behind the whole row", () => {
    mount(true);
    const row = styleOf(".bear-side-folder-headrow");

    expect(row.height).toBe("32px");
    expect(row.borderRadius).toBe("7px");

    // The row paints, and it paints with --side-hi (not some inherited colour).
    const paint = paintOf(".bear-side-folder-headrow");
    expect(paint).toHaveLength(1);
    const value = paint[0] as string;
    expect(value.includes("var(--side-hi)") || value === resolveToken("--side-hi")).toBe(true);
    expect(resolveToken("--side-hi")).toMatch(/^#[0-9a-f]{6}$/i);
  });

  it("leaves the row unpainted while no subject inside it is open", () => {
    mount(false);
    expect(paintOf(".bear-side-folder-headrow")).toHaveLength(0);
  });

  it("keeps the name button transparent so the row stays the only chip", () => {
    mount(true);
    expect(paintOf(".bear-side-folder-head")).toHaveLength(0);
    expect(styleOf(".bear-side-folder-head").height).toBe("32px");
  });

  it("keeps the caret transparent at row height and only inks its glyph on hover", () => {
    mount(true);
    expect(paintOf(".bear-side-caret-btn")).toHaveLength(0);
    expect(styleOf(".bear-side-caret-btn").height).toBe("32px");

    const glyphHover = RULES.filter((rule) =>
      rule.selectors.includes('[data-skin="bear"] .bear-side-caret-btn:hover .bear-side-caret'),
    );
    expect(glyphHover, "no glyph-only hover rule for the caret").toHaveLength(1);
    const body = (glyphHover[0]?.body ?? "").replace(/\s+/g, " ");
    expect(body).not.toContain("background");
    expect(body).toContain("color:var(--ink)");
    expect(
      RULES.some((rule) => rule.selectors.includes('[data-skin="bear"] .bear-side-caret-btn:hover')),
      "the caret button itself must not paint on hover",
    ).toBe(false);
  });

  it("pairs the hover state with the open state on the same declaration", () => {
    const shared = RULES.filter((rule) =>
      rule.selectors.includes('[data-skin="bear"] .bear-side-folder-headrow:hover'),
    );
    expect(shared, "no hover rule for .bear-side-folder-headrow").toHaveLength(1);
    expect(shared[0]?.selectors).toContain(
      '[data-skin="bear"] .bear-side-folder-headrow:has(> .bear-side-folder-head.is-on)',
    );
    expect((shared[0]?.body ?? "").replace(/\s+/g, " ")).toContain("background:var(--side-hi)");
  });
});
