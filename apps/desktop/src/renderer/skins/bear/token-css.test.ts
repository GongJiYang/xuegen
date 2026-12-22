// @vitest-environment node
import postcss from "postcss";
import { describe, expect, it } from "vitest";
import { readBearBaseCss, readBearSkinCss } from "./read-bear-css.js";

const BASE = readBearBaseCss().replace(/\/\*[\s\S]*?\*\//g, "");
const SKIN = readBearSkinCss().replace(/\/\*[\s\S]*?\*\//g, "");
const CSS = `${BASE}\n${SKIN}`;

type WhitelistItem = { selector: string; property: string; value: string };

function normalizeSelector(selector: string): string {
  return selector.replace(/\s+/g, " ").replace(/\[data-skin="bear"\] /g, "").trim();
}

function normalizeValue(value: string): string {
  return value.replace(/\s+/g, " ").trim();
}

function key(selector: string, property: string, value: string): string {
  return `${normalizeSelector(selector)} | ${property} | ${normalizeValue(value)}`;
}

function whitelistKey(item: WhitelistItem): string {
  return `${item.selector} | ${item.property} | ${item.value}`;
}

const FONT_WHITELIST: WhitelistItem[] = [
  { selector: ".bear-btn-icon", property: "font-size", value: "15px" },
  { selector: ".bear-cinput", property: "font-size", value: "15px" },
  { selector: ".bear-side-name", property: "font-size", value: "22px" },
  { selector: ".bear-cc-box", property: "font-size", value: "11px" },
];

const LINE_WHITELIST: WhitelistItem[] = [
  { selector: ".bear-cinput", property: "line-height", value: "22px" },
  { selector: ".bear-side-name", property: "line-height", value: "30px" },
  { selector: ".bear-mm-close", property: "line-height", value: "24px" },
  { selector: ".bear-mcal-flag", property: "line-height", value: "2px" },
];

const RADIUS_WHITELIST: WhitelistItem[] = [
  { selector: ".bear-link:focus-visible", property: "border-radius", value: "2px" },
  { selector: ".bear-float", property: "border-radius", value: "10px" },
  { selector: ".bear-float-btn", property: "border-radius", value: "6px" },
  {
    selector:
      '.bear-menu-item, .bear-menu :where([role="menuitem"], [role="menuitemcheckbox"], [role="menuitemradio"])',
    property: "border-radius",
    value: "6px",
  },
  { selector: ".bear-ccard", property: "border-radius", value: "20px" },
  { selector: ".bear-swk-legend i", property: "border-radius", value: "2px" },
  { selector: ".bear-swk-list-books i", property: "border-radius", value: "2px" },
  { selector: ".bear-map-legend i", property: "border-radius", value: "3px" },
  { selector: ".bear-node[data-kind=\"card\"]::before", property: "border-radius", value: "0 0 3px 3px" },
  {
    selector:
      '.bear-node[data-kind="ask"]::before, .bear-node[data-kind="question"]::before, .bear-node[data-kind="note"]::before',
    property: "border-radius",
    value: "0 3px 3px 0",
  },
  {
    selector: '.bear-node[data-kind="note"][data-shape="sticky"]',
    property: "border-radius",
    value: "3px",
  },
  {
    selector: ".bear-column:has(.bear-canvas) > .bear-composer .bear-ccard",
    property: "border-radius",
    value: "20px",
  },
];

function keysOf(items: WhitelistItem[]): Set<string> {
  return new Set(items.map(whitelistKey));
}

function stripColorMix(value: string): string {
  let out = "";
  let i = 0;
  while (i < value.length) {
    if (value.startsWith("color-mix(", i)) {
      let depth = 0;
      let j = i;
      while (j < value.length) {
        if (value[j] === "(") depth += 1;
        else if (value[j] === ")") {
          depth -= 1;
          if (depth === 0) {
            j += 1;
            break;
          }
        }
        j += 1;
      }
      i = j;
      continue;
    }
    out += value[i];
    i += 1;
  }
  return out;
}

type Kind = "font-size" | "line-height" | "border-radius" | "box-shadow";

function matchesKind(property: string, kind: Kind): boolean {
  if (kind === "border-radius") return /^border(-[a-z-]+)?-radius$/.test(property);
  return property === kind;
}

function hasPx(value: string): boolean {
  return /\d(?:\.\d+)?px/.test(value);
}

function violations(cssText: string, kind: Kind, whitelist: Set<string>): string[] {
  const root = postcss.parse(cssText);
  const found: string[] = [];
  root.walkDecls((decl) => {
    if (!matchesKind(decl.prop, kind)) return;
    const parent = decl.parent;
    if (parent === undefined || !("selector" in parent)) return;
    const selector = normalizeSelector(String(parent.selector));
    const value = normalizeValue(decl.value);
    const entry = key(selector, decl.prop, value);
    if (whitelist.has(entry)) return;
    if (kind === "box-shadow") {
      if (/\brgba?\(/.test(stripColorMix(value))) found.push(entry);
      return;
    }
    if (hasPx(value)) found.push(entry);
  });
  return found;
}

function allKeys(cssText: string): Set<string> {
  const root = postcss.parse(cssText);
  const present = new Set<string>();
  root.walkDecls((decl) => {
    const parent = decl.parent;
    if (parent === undefined || !("selector" in parent)) return;
    present.add(key(String(parent.selector), decl.prop, normalizeValue(decl.value)));
  });
  return present;
}

describe("bear tokens in CSS", () => {
  it("defines the loose line-height tokens", () => {
    expect(BASE).toContain("--lh-1r: 18px");
    expect(BASE).toContain("--lh-1br: 20px");
    expect(BASE).toContain("--lh-2r: 22px");
  });

  it("uses tokens for every font-size", () => {
    expect(violations(CSS, "font-size", keysOf(FONT_WHITELIST))).toEqual([]);
  });

  it("uses tokens for every line-height", () => {
    expect(violations(CSS, "line-height", keysOf(LINE_WHITELIST))).toEqual([]);
  });

  it("uses tokens for every border-radius", () => {
    expect(violations(CSS, "border-radius", keysOf(RADIUS_WHITELIST))).toEqual([]);
  });

  it("uses shadow tokens instead of rgb box-shadows", () => {
    expect(violations(CSS, "box-shadow", new Set())).toEqual([]);
  });

  it("keeps every whitelist entry present in the CSS", () => {
    const present = allKeys(CSS);
    for (const item of [...FONT_WHITELIST, ...LINE_WHITELIST, ...RADIUS_WHITELIST]) {
      const entry = whitelistKey(item);
      expect(present.has(entry), `stale whitelist entry: ${entry}`).toBe(true);
    }
  });

  it("rejects a hard-coded font-size fed to the checker", () => {
    expect(violations(".bear-x { font-size: 12px }", "font-size", new Set())).toEqual([
      ".bear-x | font-size | 12px",
    ]);
  });
});
