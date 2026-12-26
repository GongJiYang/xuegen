// @vitest-environment node
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { readBearBaseCss, readBearSkinCss } from "./read-bear-css.js";

const BASE = readBearBaseCss();
const BASE_RULES = BASE.replace(/\/\*[\s\S]*?\*\//g, "");
const SKIN = readBearSkinCss().replace(/\/\*[\s\S]*?\*\//g, "");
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

function flat(body: string): string {
  return body.replace(/\s+/g, " ").replace(/:\s+/g, ":").trim();
}

function finalCompound(selector: string): string {
  const parts = selector.split(/\s+/);
  return (parts[parts.length - 1] ?? "").replace(/\([^)]*\)/g, "");
}

const HOOKS = [
  "bear-daydlg",
  "bear-daydlg-scrim",
  "bear-pin-pop",
  "bear-ap-card",
  "bear-mm-detail",
  "bear-article-card",
];

const PADDING_EXCEPTIONS = new Set([
  `${PREFIX}.bear-sl-detail .bear-mm-detail`,
  `${PREFIX}.bear-article-card`,
]);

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


const CARD_HOOKS = [
  "bear-shelf-list",
  "bear-sp-ch",
  "bear-rt-list",
  "bear-dgm",
  "bear-today-card",
  "bear-cc",
  "bear-draft",
  "bear-art",
  "bear-end-card",
  "bear-reading",
  "bear-keys-form",
  "bear-ask",
  "bear-ask-done",
  "bear-feed-card",
  "bear-lesson-card",
  "bear-up-bar",
  "bear-cp-mode",
  "bear-canvas-error",
  "bear-canvas-failure",
  "bear-cc-extract",
  "bear-ask-opt",
  "bear-draft-choice",
  "bear-rf-pick",
  "bear-activity",
  "bear-rf-preview",
  "bear-ri-file",
  "bear-map-lane",
  "bear-lv-item",
  "bear-article-row",
  "bear-keys-banner",
  "bear-keys-warn",
  "bear-notice",
  "bear-nc-cycle",
  "bear-nc-banner",
  "bear-p4-done",
  "bear-up-notes",
  "bear-lx-bar",
  "bear-draft-why",
  "bear-cp-banner",
  "bear-mr-banner",
  "bear-ri-notice",
  "bear-article-doubt",
];

const CARD_VISUAL_EXCEPTIONS = new Map<string, Set<string>>([
  [`${PREFIX}.bear-sp-ch.is-skip`, new Set(["border-style", "background"])],
  [`${PREFIX}.bear-cp .bear-cc`, new Set(["border", "background", "padding"])],
  [`${PREFIX}.bear-today-card[data-floating]`, new Set(["box-shadow"])],
  [`${PREFIX}.bear-article-row`, new Set(["padding"])],
  [`${PREFIX}.bear-article-row:hover`, new Set(["background"])],
  [`${PREFIX}.bear-up-notes`, new Set(["padding-left"])],
]);

function isCardSubject(selector: string): boolean {
  const last = finalCompound(selector);
  return CARD_HOOKS.some((cls) => new RegExp(`\\.${cls}(?![A-Za-z0-9_-])`).test(last));
}

function isCardVisual(name: string): boolean {
  return (
    name.startsWith("border") ||
    name.startsWith("background") ||
    name.startsWith("padding") ||
    name === "box-shadow"
  );
}

describe("bear large cards and dialogs in CSS", () => {
  it("adds the large-card and dialog primitives to base.css", () => {
    expect(BASE).toContain("/* 基础件 · 大卡与弹框 */");
    const menuAt = BASE.indexOf("/* 基础件 · 菜单与弹出卡 */");
    const cardsAt = BASE.indexOf("/* 基础件 · 大卡与弹框 */");
    expect(cardsAt).toBeGreaterThan(menuAt);

    const card = rule(BASE_RULES, `${PREFIX}.bear-card-lg`);
    expect(card).toContain("padding:16px 20px");
    expect(card).toContain("border-radius:var(--r-3)");
    expect(card).toContain("background:var(--pane-2)");

    const overlay = rule(BASE_RULES, `${PREFIX}.bear-dlg-overlay`);
    expect(overlay).toContain("position:fixed");
    expect(overlay).toContain("inset:0");
    expect(overlay).toContain("z-index:45");
    expect(overlay).toContain("background:rgb(0 0 0 / 0.24)");

    const dlg = rule(BASE_RULES, `${PREFIX}.bear-dlg`);
    expect(dlg).toContain("position:fixed");
    expect(dlg).toContain("top:50%");
    expect(dlg).toContain("left:50%");
    expect(dlg).toContain("transform:translate(-50%, -50%)");
    expect(dlg).toContain("z-index:46");
    expect(dlg).toContain("box-sizing:border-box");
    expect(dlg).toContain("width:min(640px, calc(100vw - 2 * var(--sp-5)))");
    expect(dlg).toContain("max-height:calc(100vh - 2 * var(--sp-6))");
    expect(dlg).toContain("overflow:auto");
    expect(dlg).toContain("padding:var(--sp-4) var(--sp-5)");
    expect(dlg).toContain("border:1px solid var(--gray-6)");
    expect(dlg).toContain("border-radius:var(--r-3)");
    expect(dlg).toContain("background:var(--card)");
    expect(dlg).toContain("box-shadow:var(--shadow-2)");
    expect(dlg).toContain("color:var(--ink)");
    expect(dlg).toContain("font-family:var(--font-ui)");

    const top = rule(BASE_RULES, `${PREFIX}.bear-dlg-top`);
    expect(top).toContain("display:flex");
    expect(top).toContain("align-items:baseline");
    expect(top).toContain("justify-content:space-between");
    expect(top).toContain("margin-bottom:var(--sp-3)");

    const title = rule(BASE_RULES, `${PREFIX}.bear-dlg-title`);
    expect(title).toContain("margin:0");
    expect(title).toContain("font-size:var(--fs-4)");
    expect(title).toContain("line-height:var(--lh-4)");
    expect(title).toContain("font-weight:600");
  });


  it("adds the content-card primitives before the large-card section", () => {
    expect(BASE).toContain("/* 基础件 · 卡片 */");
    const cardAt = BASE.indexOf("/* 基础件 · 卡片 */");
    const largeAt = BASE.indexOf("/* 基础件 · 大卡与弹框 */");
    expect(cardAt).toBeGreaterThan(-1);
    expect(largeAt).toBeGreaterThan(cardAt);

    const card = flat(rule(BASE_RULES, `${PREFIX}.bear-card`));
    expect(card).toContain("padding:12px 16px");
    expect(card).toContain("border:1px solid var(--gray-6)");
    expect(card).toContain("border-radius:var(--r-2)");
    expect(card).toContain("background:var(--card)");

    expect(flat(rule(BASE_RULES, `${PREFIX}.bear-card--sm`))).toContain("padding:8px 12px");
    expect(flat(rule(BASE_RULES, `${PREFIX}.bear-card--flush`))).toContain("padding:0");

    const fill = flat(rule(BASE_RULES, `${PREFIX}.bear-card--fill`));
    expect(fill).toContain("border-color:transparent");
    expect(fill).toContain("background:var(--pane-2)");

    const accent = flat(rule(BASE_RULES, `${PREFIX}.bear-card--accent`));
    expect(accent).toContain("border-color:transparent");
    expect(accent).toContain("background:var(--accent-3)");

    const warn = flat(rule(BASE_RULES, `${PREFIX}.bear-card--warn`));
    expect(warn).toContain("border-color:color-mix(in srgb, var(--warn-9) 40%, transparent)");
    expect(warn).toContain("background:color-mix(in srgb, var(--warn-9) 12%, transparent)");

    const pick = flat(rule(BASE_RULES, `${PREFIX}.bear-card--pick`));
    expect(pick).toContain("color:var(--ink)");
    expect(pick).toContain("text-align:left");
    expect(pick).toContain("cursor:pointer");
    expect(pick).toContain(
      "transition:background var(--dur-1) var(--ease-out), border-color var(--dur-1) var(--ease-out)",
    );

    const hover = flat(rule(BASE_RULES, `${PREFIX}.bear-card--pick:not(:disabled):hover`));
    expect(hover).toContain("border-color:var(--gray-8)");
    expect(hover).toContain("background:var(--gray-3)");
    expect(hover).toContain("color:var(--ink)");

    for (const selector of [
      `${PREFIX}.bear-card--pick[aria-pressed="true"]`,
      `${PREFIX}.bear-card--pick[data-state="checked"]`,
      `${PREFIX}.bear-card--pick[aria-pressed="true"]:not(:disabled):hover`,
      `${PREFIX}.bear-card--pick[data-state="checked"]:not(:disabled):hover`,
    ]) {
      const selected = flat(rule(BASE_RULES, selector));
      expect(selected).toContain("border-color:var(--accent-9)");
      expect(selected).toContain("background:var(--accent-3)");
    }

    const focus = flat(rule(BASE_RULES, `${PREFIX}.bear-card--pick:focus-visible`));
    expect(focus).toContain("outline:2px solid var(--accent-9)");
    expect(focus).toContain("outline-offset:1px");
  });

  it("keeps migrated content-card hooks free of visual declarations in skin.css", () => {
    const offenders: string[] = [];
    for (const entry of rulesFrom(SKIN)) {
      if (!isCardSubject(entry.selector)) continue;
      const allowed = CARD_VISUAL_EXCEPTIONS.get(entry.selector);
      for (const name of declarationNames(entry.body)) {
        if (!isCardVisual(name)) continue;
        if (allowed?.has(name) === true) continue;
        offenders.push(`${entry.selector} -> ${name}`);
      }
    }
    expect(offenders).toEqual([]);
  });

  it("keeps secondary text colors on migrated cards", () => {
    expect(flat(rule(SKIN, `${PREFIX}.bear-lesson-card`))).toContain("color:var(--soft)");
    expect(flat(rule(SKIN, `${PREFIX}.bear-draft .bear-draft-why`))).toContain("color:var(--soft)");
    expect(flat(rule(SKIN, `${PREFIX}.bear-ask-done`))).toContain("color:var(--soft)");
    expect(flat(rule(SKIN, `${PREFIX}.bear-article-row`))).toContain("color:var(--gray-11)");
  });

  it("uses the shared radius token on cards that only change corners", () => {
    for (const selector of [
      `${PREFIX}.bear-mm-card`,
      `${PREFIX}.bear-map-nowcard`,
      `${PREFIX}.bear-ri-drop`,
      `${PREFIX}.bear-today-strip`,
    ]) {
      const body = flat(rule(SKIN, selector));
      expect(body).toContain("border-radius:var(--r-2)");
    }
    const check = flat(rule(SKIN, `${PREFIX}.bear-article-check`));
    expect(check).toContain("border-radius:0 var(--r-2) var(--r-2) 0");
  });

  it("removes the standalone dialog rules from skin.css", () => {
    for (const selector of [".bear-dlg", ".bear-dlg-overlay", ".bear-dlg-top", ".bear-dlg-title"]) {
      expect(SKIN).not.toContain(`\n${PREFIX}${selector} {`);
    }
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
      }
    }
    expect(offenders).toEqual([]);
  });

  it("leaves only layout hooks on migrated classes", () => {
    const daydlg = rule(SKIN, `${PREFIX}.bear-daydlg`);
    expect(flat(daydlg)).toContain("width:30em");
    expect(flat(daydlg)).toContain("max-width:90vw");
    expect(flat(daydlg)).toContain("font-size:var(--fs-2)");
    expect(flat(daydlg)).toContain("line-height:var(--lh-2)");
    expect(declarationNames(daydlg).sort()).toEqual(["font-size", "line-height", "max-width", "width"]);

    const scrim = rule(SKIN, `${PREFIX}.bear-daydlg-scrim`);
    expect(flat(scrim)).toContain("z-index:50");
    expect(declarationNames(scrim)).toEqual(["z-index"]);

    const pinPop = flat(rule(SKIN, `${PREFIX}.bear-pin-pop`));
    for (const decl of [
      "position:relative",
      "right:0",
      "left:auto",
      "margin-top:var(--sp-2)",
      "width:320px",
      "max-height:70vh",
      "overflow-y:auto",
    ]) {
      expect(pinPop).toContain(decl);
    }

    const pinMd = flat(rule(SKIN, `${PREFIX}.bear-pin-md`));
    expect(pinMd).toContain("font-size:var(--fs-1)");
    expect(pinMd).toContain("line-height:var(--lh-1)");

    const ap = flat(rule(SKIN, `${PREFIX}.bear-ap-card`));
    expect(ap).toContain("display:flex");
    expect(ap).toContain("flex-direction:column");
    expect(ap).toContain("gap:12px");
    expect(ap).toContain("flex:1");
    expect(ap).toContain("min-height:0");
    expect(ap).toContain("overflow-y:auto");
    expect(ap).toContain("margin:12px 20px");

    const detail = flat(rule(SKIN, `${PREFIX}.bear-mm-detail`));
    expect(detail).toContain("position:relative");
    expect(detail).toContain("width:300px");
    expect(detail).toContain("flex:none");
    expect(detail).toContain("font-size:var(--fs-1b)");
    expect(detail).toContain("line-height:var(--lh-1br)");
    expect(detail).not.toContain("font-size:13px");

    const slDetail = flat(rule(SKIN, `${PREFIX}.bear-sl-detail .bear-mm-detail`));
    expect(slDetail).toContain("width:auto");
    expect(slDetail).toContain("margin:8px 0 12px");
    expect(slDetail).toContain("padding:12px 14px");
    expect(slDetail).not.toContain("border-radius");

    const article = rule(SKIN, `${PREFIX}.bear-article-card`);
    expect(flat(article)).toContain("padding:var(--sp-5) var(--sp-6)");
    expect(declarationNames(article)).toEqual(["padding"]);
  });

  it("removes bear-reader-overlay from bear CSS and TSX", () => {
    const dir = join(process.cwd(), "src/renderer/skins/bear");
    const files = readdirSync(dir).filter(
      (name) => name.endsWith(".css") || (name.endsWith(".tsx") && !name.endsWith(".test.tsx")),
    );
    const offenders: string[] = [];
    for (const file of files) {
      const text = readFileSync(join(dir, file), "utf8");
      if (text.includes("bear-reader-overlay")) offenders.push(file);
    }
    expect(offenders).toEqual([]);
  });

  it("uses the shared radius and shadow tokens on study, outline and canvas nodes", () => {
    const study = flat(rule(SKIN, `${PREFIX}.bear-study`));
    expect(study).toContain("border-radius:var(--r-3)");
    expect(study).not.toContain("border-radius:16px");

    const studyRules = rulesFrom(SKIN).filter((entry) => entry.selector.includes(".bear-study"));
    expect(studyRules.some((entry) => entry.body.includes("-8px 0 24px"))).toBe(false);
    const shadowDecls = rulesFrom(SKIN).flatMap((entry) =>
      finalCompound(entry.selector) === ".bear-study"
        ? declarationNames(entry.body).filter((name) => name === "box-shadow")
        : [],
    );
    expect(shadowDecls).toHaveLength(1);
    const shadowRule = rulesFrom(SKIN).find(
      (entry) =>
        entry.selector === `${PREFIX}.bear-study` &&
        declarationNames(entry.body).includes("box-shadow"),
    );
    expect(flat(shadowRule?.body ?? "")).toContain("box-shadow:var(--shadow-3)");
    expect(flat(shadowRule?.body ?? "")).toContain("z-index:5");

    const slotStudy = flat(rule(SKIN, `${PREFIX}.bear-study-slot > .bear-study`));
    expect(slotStudy).toContain("position:fixed");
    expect(slotStudy).toContain("width:420px");
    expect(slotStudy).not.toContain("box-shadow");
    expect(slotStudy).not.toContain("border-radius");
    expect(slotStudy).not.toContain("z-index");

    const reader = flat(rule(SKIN, `${PREFIX}.bear-reader`));
    expect(reader).toContain("box-shadow:var(--shadow-3)");

    const outline = flat(rule(SKIN, `${PREFIX}.bear-canvas-outline`));
    expect(outline).toContain("border-radius:var(--r-3)");
    expect(outline).not.toContain("border-radius:12px");

    const node = flat(rule(SKIN, `${PREFIX}.bear-node`));
    expect(node).toContain("border-radius:var(--r-2)");
    expect(node).not.toContain("border-radius:14px");
    expect(rulesFrom(SKIN).some((entry) => entry.selector === `${PREFIX}.bear-node[data-kind="card"]`)).toBe(
      false,
    );
    expect(flat(rule(SKIN, `${PREFIX}.bear-canvas-slot[data-flash]`))).toContain(
      "border-radius:var(--r-2)",
    );
    expect(flat(rule(SKIN, `${PREFIX}.bear-canvas-slot[data-flash]::after`))).toContain(
      "border-radius:var(--r-2)",
    );
    expect(flat(rule(SKIN, `${PREFIX}.bear-node[data-kind="note"][data-shape="sticky"]`))).toContain(
      "border-radius:3px",
    );
    expect(flat(rule(SKIN, `${PREFIX}.bear-node[data-kind="note"][data-shape="pill"]`))).toContain(
      "border-radius:var(--r-pill)",
    );
  });
});


describe("画布下课卡和确认框的布局规则", () => {
  it("下课卡底边停在输入框上方 16px，汇报块自己滚动且按钮在外面", () => {
    const ending = flat(rule(SKIN, `${PREFIX}.bear-canvas-ending`));
    expect(ending).toContain("max-height:calc(100% - 192px)");
    expect(ending).not.toContain("bottom:");
    expect(ending).not.toContain("overflow:auto");
    expect(ending).not.toContain("box-shadow");
    expect(ending).not.toContain("border-radius");
    const narrowEnding = flat(rule(SKIN, `${PREFIX}.bear-canvas[data-end-bar] .bear-canvas-ending`));
    expect(narrowEnding).toContain("top:48px");
    expect(narrowEnding).toContain("border-radius:var(--r-2)");
    expect(narrowEnding).toContain("box-shadow:var(--shadow-2)");
    expect(flat(rule(SKIN, `${PREFIX}.bear-end-report`))).toContain("margin:8px 0");
    const card = flat(rule(SKIN, `${PREFIX}.bear-canvas-ending .bear-end-card`));
    expect(card).toContain("display:flex");
    expect(card).toContain("flex-direction:column");
    expect(card).toContain("min-height:0");
    expect(card).toContain("overflow:auto");
    const report = flat(rule(SKIN, `${PREFIX}.bear-canvas-ending .bear-end-report`));
    expect(report).toContain("overflow:auto");
    expect(report).toContain("overscroll-behavior:contain");
    expect(report).toContain("max-height:240px");
    expect(report).toContain("min-height:80px");
    expect(report).toContain("flex:0 1 auto");
  });

  it("确认框按输入框量到的位置对齐，脚注用 soft 色，最矮 160px", () => {
    const dock = flat(rule(SKIN, `${PREFIX}.bear-canvas-ask.bear-canvas-ask-dock`));
    expect(dock).toContain("overflow:auto");
    expect(dock).toContain("min-height:160px");
    expect(dock).toContain("box-shadow:var(--shadow-3)");
    expect(dock).not.toContain("width:min(600px");
    const foot = flat(rule(SKIN, `${PREFIX}.bear-canvas-ask-dock .bear-ask-foot`));
    expect(foot).toContain("color:var(--soft)");
    expect(flat(rule(SKIN, `${PREFIX}.bear-ask-foot`))).toContain("color:var(--faint)");
  });
});
