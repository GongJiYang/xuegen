// @vitest-environment node
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { readBearBaseCss, readBearCss, readBearSkinCss } from "./read-bear-css.js";

const BASE = readBearBaseCss();
const BASE_RULES = BASE.replace(/\/\*[\s\S]*?\*\//g, "");
const SKIN = readBearSkinCss().replace(/\/\*[\s\S]*?\*\//g, "");
const CSS = readBearCss().replace(/\/\*[\s\S]*?\*\//g, "");
const PREFIX = '[data-skin="bear"] ';
const RULE = /([^{}]+)\{([^{}]*)\}/g;

function splitSelectors(group: string): string[] {
  const out: string[] = [];
  let depth = 0;
  let start = 0;
  for (let i = 0; i < group.length; i += 1) {
    const ch = group[i];
    if (ch === "(" || ch === "[") depth += 1;
    else if (ch === ")" || ch === "]") depth = Math.max(0, depth - 1);
    else if (ch === "," && depth === 0) {
      out.push(group.slice(start, i));
      start = i + 1;
    }
  }
  out.push(group.slice(start));
  return out;
}

function rulesFrom(text: string): Array<{ selector: string; body: string }> {
  const out: Array<{ selector: string; body: string }> = [];
  for (const match of text.matchAll(RULE)) {
    const group = match[1] ?? "";
    const body = match[2] ?? "";
    for (const part of splitSelectors(group)) {
      out.push({ selector: part.trim().replace(/\s+/g, " "), body });
    }
  }
  return out;
}

function rule(text: string, selector: string): string {
  const bodies = rulesFrom(text)
    .filter((entry) => entry.selector === selector)
    .map((entry) => entry.body);
  if (bodies.length === 0) throw new Error(`no rule found for ${selector}`);
  return bodies.join("\n");
}

function declarationNames(body: string): string[] {
  return body
    .split(";")
    .map((part) => part.split(":")[0]?.trim() ?? "")
    .filter((name) => name !== "");
}

const HOOKS = [
  "bear-canvas-float",
  "bear-sessions",
  "bear-term-pop",
  "bear-cp-addbook",
  "bear-slash",
  "bear-slash-item",
  "bear-lm",
  "bear-side-folder-menu",
];

const PADDING_EXCEPTIONS = new Set([`${PREFIX}.bear-sessions`]);
const FONT_SIZE_EXCEPTIONS = new Set([`${PREFIX}.bear-term-pop`]);

function finalCompound(selector: string): string {
  const parts = selector.split(/\s+/);
  return (parts[parts.length - 1] ?? "").replace(/\([^)]*\)/g, "");
}

function isHookSubject(selector: string): boolean {
  const last = finalCompound(selector);
  const hookClass = (cls: string): RegExp => new RegExp(`\\.${cls}(?![A-Za-z0-9_-])`);
  if (HOOKS.some((cls) => hookClass(cls).test(last))) return true;
  if (/^button(?:[.:#[]|$)/.test(last)) {
    const before = selector.slice(0, selector.length - last.length).trim();
    if (HOOKS.some((cls) => hookClass(cls).test(before))) return true;
  }
  return false;
}

describe("bear floats, menus and popovers in CSS", () => {
  it("adds the float and menu primitives to base.css", () => {
    expect(BASE).toContain("/* 基础件 · 浮条 */");
    expect(BASE).toContain("/* 基础件 · 菜单与弹出卡 */");

    const float = rule(BASE_RULES, `${PREFIX}.bear-float`);
    expect(float).toContain("display:flex");
    expect(float).toContain("align-items:center");
    expect(float).toContain("gap:4px");
    expect(float).toContain("padding:4px 6px");
    expect(float).toContain("border:1px solid var(--rule)");
    expect(float).toContain("border-radius:10px");
    expect(float).toContain("background:color-mix(in srgb, var(--pane) 96%, transparent)");
    expect(float).toContain("box-shadow:var(--shadow-3)");
    expect(float).toContain("color:var(--ink)");
    expect(float).toContain("font-family:var(--font-ui)");
    expect(float).toContain("font-size:var(--fs-1)");
    expect(float).toContain("line-height:var(--lh-1)");

    const btn = rule(BASE_RULES, `${PREFIX}.bear-float-btn`);
    expect(btn).toContain("display:inline-flex");
    expect(btn).toContain("align-items:center");
    expect(btn).toContain("min-height:24px");
    expect(btn).toContain("padding:3px 8px");
    expect(btn).toContain("border-radius:6px");
    expect(btn).toContain("color:var(--soft)");
    expect(btn).toContain("font-family:var(--font-ui)");
    expect(btn).toContain("font-size:var(--fs-1)");
    expect(btn).toContain("line-height:var(--lh-1)");
    expect(btn).toContain("white-space:nowrap");
    expect(btn).toContain("transition: background var(--dur-1) var(--ease-out), color var(--dur-1) var(--ease-out)");

    expect(rule(BASE_RULES, `${PREFIX}.bear-float-btn:not(:disabled):hover`)).toContain("background:var(--gray-3)");
    expect(rule(BASE_RULES, `${PREFIX}.bear-float-btn:not(:disabled):hover`)).toContain("color:var(--ink)");
    const pressed = rule(BASE_RULES, `${PREFIX}.bear-float-btn[aria-pressed="true"]`);
    expect(pressed).toContain("background:var(--accent-3)");
    expect(pressed).toContain("color:var(--accent-11)");
    expect(pressed).toBe(rule(BASE_RULES, `${PREFIX}.bear-float-btn[aria-pressed="true"]:not(:disabled):hover`));
    const focus = rule(BASE_RULES, `${PREFIX}.bear-float-btn:focus-visible`);
    expect(focus).toContain("outline:2px solid var(--accent-9)");
    expect(focus).toContain("outline-offset:1px");

    const sep = rule(BASE_RULES, `${PREFIX}.bear-float-sep`);
    expect(sep).toContain("flex:none");
    expect(sep).toContain("width:1px");
    expect(sep).toContain("height:16px");
    expect(sep).toContain("margin:0 4px");
    expect(sep).toContain("background:var(--rule)");
  });

  it("defines the 3 shadow tokens for light and dark", () => {
    expect(BASE).toContain("--shadow-1: 0 1px 2px rgb(0 0 0 / 0.06)");
    expect(BASE).toContain("--shadow-2: 0 8px 24px rgb(0 0 0 / 0.12)");
    expect(BASE).toContain("--shadow-3: 0 16px 40px -12px rgb(0 0 0 / 0.35)");
    expect(BASE).toContain("--shadow-1: 0 1px 2px rgb(0 0 0 / 0.3)");
    expect(BASE).toContain("--shadow-2: 0 8px 24px rgb(0 0 0 / 0.45)");
    expect(BASE).toContain("--shadow-3: 0 16px 40px -12px rgb(0 0 0 / 0.7)");
  });

  it("never puts backdrop-filter on .bear-float", () => {
    const float = rule(BASE_RULES, `${PREFIX}.bear-float`);
    expect(float).not.toContain("backdrop-filter");
  });

  it("moves the global keyboard focus rules into the base reset", () => {
    const base = readBearBaseCss();
    expect(SKIN).not.toContain(`${PREFIX}:focus-visible {`);
    expect(SKIN).not.toContain(`${PREFIX}:focus:not(:focus-visible)`);
    const focusIndex = base.indexOf(`${PREFIX}:focus-visible {`);
    const buttonsIndex = base.indexOf("/* 基础件 · 按钮 */");
    expect(focusIndex).toBeGreaterThan(-1);
    expect(buttonsIndex).toBeGreaterThan(focusIndex);
    const focus = rule(BASE_RULES, `${PREFIX}:focus-visible`);
    expect(focus).toContain("outline: 2px solid var(--accent-11)");
    expect(focus).toContain("outline-offset: 2px");
    expect(focus).toContain("border-radius: var(--r-1)");
    expect(rule(BASE_RULES, `${PREFIX}:focus:not(:focus-visible)`)).toContain("outline: none");
  });

  it("moves menus and popovers into base.css", () => {
    const shared = rule(BASE_RULES, `${PREFIX}.bear-menu`);
    expect(shared).toContain("border:1px solid var(--gray-6)");
    expect(shared).toContain("border-radius:var(--r-2)");
    expect(shared).toContain("background:var(--card)");
    expect(shared).toContain("box-shadow:var(--shadow-2)");
    expect(shared).toContain("color:var(--ink)");
    expect(shared).toContain("font-family:var(--font-ui)");
    expect(shared).toContain("font-size:var(--fs-2)");
    expect(shared).toContain("line-height:var(--lh-2)");
    expect(shared).toContain("z-index:40");

    const pop = rule(BASE_RULES, `${PREFIX}.bear-pop`);
    expect(pop).toContain("border:1px solid var(--gray-6)");
    expect(pop).toContain("padding:12px 16px");
    const menu = rule(BASE_RULES, `${PREFIX}.bear-menu`);
    expect(menu).toContain("border:1px solid var(--gray-6)");
    expect(menu).toContain("padding:4px");
    expect(menu).toContain("min-width:168px");
    expect(menu).toContain("max-height:min(var(--radix-dropdown-menu-content-available-height, 70vh), 70vh)");
    expect(menu).toContain("overflow-y:auto");
    expect(menu).toContain("overscroll-behavior:contain");

    const item = rule(BASE_RULES, `${PREFIX}.bear-menu-item`);
    expect(item).toContain("display:flex");
    expect(item).toContain("align-items:baseline");
    expect(item).toContain("gap:8px");
    expect(item).toContain("padding:6px 10px");
    expect(item).toContain("border-radius:6px");
    expect(item).toContain("color:var(--ink)");
    expect(item).toContain("cursor:default");
    expect(item).not.toContain("outline:none");
    expect(item).toContain("user-select:none");
    const roleItem = rule(
      BASE_RULES,
      `${PREFIX}.bear-menu :where([role="menuitem"], [role="menuitemcheckbox"], [role="menuitemradio"])`,
    );
    expect(roleItem).toContain("outline:none");

    const sm = rule(BASE_RULES, `${PREFIX}.bear-menu-item--sm`);
    expect(sm).toContain("padding:4px 8px");
    expect(sm).toContain("min-height:24px");
    expect(sm).toContain("font-size:var(--fs-1)");
    expect(sm).toContain("line-height:var(--lh-1)");

    expect(rule(BASE_RULES, `${PREFIX}.bear-menu-item:not(:disabled):hover`)).toContain("background:var(--menu-hi, var(--gray-4))");
    expect(rule(BASE_RULES, `${PREFIX}.bear-menu-item:not(:disabled):hover`)).toContain("color:var(--ink)");
    expect(rule(BASE_RULES, `${PREFIX}.bear-menu-item[data-selected="true"]`)).toContain(
      "background:var(--menu-hi, var(--gray-4))",
    );
    expect(rule(BASE_RULES, `${PREFIX}.bear-menu :where([data-highlighted])`)).toContain(
      "background:var(--menu-hi, var(--gray-4))",
    );
    expect(rule(BASE_RULES, `${PREFIX}.bear-menu-item--accent`)).toContain("color:var(--accent-11)");
    expect(rule(BASE_RULES, `${PREFIX}.bear-menu .bear-menu-item--accent[data-highlighted]`)).toContain(
      "color:var(--accent-11)",
    );
    expect(rule(BASE_RULES, `${PREFIX}.bear-menu :where([data-disabled])`)).toContain("color:var(--gray-8)");

    const sep = rule(BASE_RULES, `${PREFIX}.bear-menu-sep`);
    expect(sep).toContain("height:1px");
    expect(sep).toContain("margin:4px 0");
    expect(sep).toContain("background:var(--hairline)");

    const label = rule(BASE_RULES, `${PREFIX}.bear-menu-label`);
    expect(label).toContain("padding:6px 10px 2px");
    expect(label).toContain("font-size:var(--fs-1)");
    expect(label).toContain("line-height:var(--lh-1)");
    expect(label).toContain("font-weight:600");
    expect(label).toContain("color:var(--soft)");
    expect(rule(BASE_RULES, `${PREFIX}.bear-menu-label[data-down="true"]`)).toContain("color:var(--faint)");

    const sub = rule(BASE_RULES, `${PREFIX}.bear-subtrigger::after`);
    expect(sub).toContain('content:"▸"');
    expect(sub).toContain("margin-left:auto");
    expect(sub).toContain("color:var(--soft)");
  });

  it("keeps hook classes free of visual declarations in skin.css", () => {
    const forbidden = new Set(["border", "border-radius", "box-shadow", "color", "font-family"]);
    const offenders: string[] = [];
    for (const entry of rulesFrom(SKIN)) {
      if (!isHookSubject(entry.selector)) continue;
      for (const name of declarationNames(entry.body)) {
        const badVisual =
          forbidden.has(name) || name.startsWith("border-") || name.startsWith("background");
        if (badVisual) offenders.push(`${entry.selector} -> ${name}`);
        if (name === "padding" && !PADDING_EXCEPTIONS.has(entry.selector)) {
          offenders.push(`${entry.selector} -> padding`);
        }
        if (name === "font-size" && !FONT_SIZE_EXCEPTIONS.has(entry.selector)) {
          offenders.push(`${entry.selector} -> font-size`);
        }
      }
    }
    expect(offenders).toEqual([]);
  });

  it("removes the retired classes from bear CSS and TSX", () => {
    const dir = join(process.cwd(), "src/renderer/skins/bear");
    const retired = ["bear-submenu", "bear-menu-manage", "bear-lm-sep", "bear-canvas-tool-sep"];
    const files = readdirSync(dir).filter(
      (name) => name.endsWith(".css") || (name.endsWith(".tsx") && !name.endsWith(".test.tsx")),
    );
    const offenders: string[] = [];
    for (const file of files) {
      const text = readFileSync(join(dir, file), "utf8");
      for (const cls of retired) {
        if (text.includes(cls)) offenders.push(`${file} -> ${cls}`);
      }
    }
    expect(offenders).toEqual([]);
  });

  it("has no .bear-pop p / .bear-pop button selectors leaking to every popover", () => {
    const offenders = rulesFrom(CSS)
      .map((entry) => entry.selector)
      .filter((selector) => /\.bear-pop\s+(?:p|button)(?![A-Za-z0-9_-])/.test(selector));
    expect(offenders).toEqual([]);
  });
});
