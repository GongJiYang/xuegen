// @vitest-environment node
import postcss from "postcss";
import { describe, expect, it } from "vitest";
import { readBearBaseCss, readBearSkinCss } from "./read-bear-css.js";
import { DUR, EASE_EM } from "./motion-tokens.js";

const BASE = readBearBaseCss();
const SKIN = readBearSkinCss();
const CSS = `${BASE}\n${SKIN}`;
const PREFIX = '[data-skin="bear"] ';
const TIME_RE = /(?:\d+|\d*\.\d+)(?:ms|s)\b/;

const KEYFRAMES = [
  "bear-breathe",
  "bear-dash",
  "bear-fade",
  "bear-flash",
  "bear-grow",
  "bear-pop",
  "bear-rise",
  "bear-shimmer",
  "bear-slide",
  "bear-spin",
];

const HARDCODED_TIMES = [
  `${PREFIX}.bear-activity-steps li[data-state="cur"] | animation | bear-shimmer 1.2s linear infinite`,
  `${PREFIX}.bear-canvas-slot[data-flash]::after | animation | bear-fade 900ms var(--ease-out) reverse both`,
  `${PREFIX}.bear-canvas[data-canvas-mode="page"] .bear-canvas-slot[data-edge-end="to"]::after | animation | bear-fade 900ms var(--ease-out) 450ms reverse forwards`,
  `${PREFIX}.bear-canvas[data-canvas-mode="page"] .bear-canvas-spot-line | animation | bear-dash 500ms var(--ease-out) both`,
  `${PREFIX}.bear-canvas[data-canvas-mode="page"] .bear-canvas-spot-dot | animation | bear-dash 2.4s linear 500ms infinite both`,
  `${PREFIX}.bear-cc-box.is-on | animation | bear-pop 240ms cubic-bezier(0.3, 0.7, 0.4, 1.4)`,
  `${PREFIX}.bear-cp-bar i | animation | bear-grow var(--dur-4) 200ms var(--ease-em) both`,
  `${PREFIX}.bear-cp-block + .bear-cp-block | animation-delay | 180ms`,
  `${PREFIX}.bear-cp-block | animation-delay | 120ms`,
  `${PREFIX}.bear-feed-dot | animation | bear-breathe 900ms ease-in-out infinite alternate`,
  `${PREFIX}.bear-node-sk | animation | bear-shimmer 1.2s linear infinite`,
  `${PREFIX}.bear-pb-it.is-changed | animation | bear-flash 1.6s var(--ease-out) 1`,
  `${PREFIX}.bear-pending | animation | bear-shimmer 1.2s linear infinite`,
  `${PREFIX}.bear-ri-prog > i | animation | bear-breathe 900ms ease-in-out infinite alternate`,
  `${PREFIX}.bear-side-pulse | animation | bear-breathe 900ms ease-in-out infinite alternate`,
  `${PREFIX}.bear-spin | animation | bear-spin 700ms linear infinite`,
  `${PREFIX}.bear-stab-dot | animation | bear-breathe 900ms ease-in-out infinite alternate`,
];

function keyframeNames(css: string): string[] {
  const names: string[] = [];
  postcss.parse(css).walkAtRules(/^keyframes$/i, (atRule) => {
    names.push(atRule.params.trim());
  });
  return names;
}

function usedAnimationNames(css: string): string[] {
  const names: string[] = [];
  postcss.parse(css).walkDecls((decl) => {
    if (decl.prop.trim() !== "animation") return;
    for (const match of decl.value.matchAll(/\b(bear-[a-z-]+)\b/g)) {
      if (match[1]) names.push(match[1]);
    }
  });
  return names;
}

function hardcodedTimeDeclarations(css: string): string[] {
  const found: string[] = [];
  postcss.parse(css).walkDecls((decl) => {
    const prop = decl.prop.trim();
    if (!["animation", "transition", "animation-delay", "transition-delay"].includes(prop)) return;
    if (!TIME_RE.test(decl.value)) return;
    if (decl.parent?.type !== "rule") return;
    found.push(`${decl.parent.selector.trim()} | ${prop} | ${decl.value.trim()}`);
  });
  return found;
}

function baseVar(css: string, name: string): string {
  let value: string | null = null;
  postcss.parse(css).walkRules((rule) => {
    if (rule.selector.trim() !== '[data-skin="bear"]') return;
    rule.walkDecls(name, (decl) => {
      value = decl.value.trim();
    });
  });
  if (value === null) throw new Error(`missing ${name}`);
  return value;
}

function milliseconds(value: string): number {
  const match = /^(\d+(?:\.\d+)?)ms$/.exec(value);
  if (!match) throw new Error(`not a millisecond value: ${value}`);
  return Number(match[1]);
}

function reducedMotionBlocks(css: string): string[] {
  const blocks: string[] = [];
  postcss.parse(css).walkAtRules("media", (atRule) => {
    if (!/prefers-reduced-motion:\s*reduce/.test(atRule.params)) return;
    blocks.push(atRule.toString());
  });
  return blocks;
}

describe("bear motion CSS", () => {
  it("keeps exactly the ten keyframes in base.css", () => {
    expect(keyframeNames(BASE).sort()).toEqual(KEYFRAMES);
    expect(keyframeNames(SKIN)).toEqual([]);
  });

  it("defines every animation name it uses and uses every keyframe", () => {
    expect([...new Set(usedAnimationNames(CSS))].sort()).toEqual(KEYFRAMES);
  });

  it("only allows the whitelisted hardcoded times in animations and transitions", () => {
    expect(hardcodedTimeDeclarations(CSS).sort()).toEqual([...HARDCODED_TIMES].sort());
  });

  it("turns off all animation and transition once under reduced motion", () => {
    const base = reducedMotionBlocks(BASE);
    expect(base).toHaveLength(1);
    const root = postcss.parse(BASE);
    let selectors = "";
    const declarations = new Map<string, { value: string; important: boolean }>();
    root.walkAtRules("media", (atRule) => {
      if (!/prefers-reduced-motion:\s*reduce/.test(atRule.params)) return;
      atRule.walkRules((rule) => {
        selectors = rule.selector.replace(/\s+/g, " ").trim();
        rule.walkDecls((decl) => {
          declarations.set(decl.prop.trim(), { value: decl.value.trim(), important: decl.important });
        });
      });
    });
    expect(selectors).toBe(
      '[data-skin="bear"] *, [data-skin="bear"] *::before, [data-skin="bear"] *::after',
    );
    expect(declarations.get("animation")).toEqual({ value: "none", important: true });
    expect(declarations.get("transition")).toEqual({ value: "none", important: true });
  });

  it("leaves no animation-only reduced-motion block in skin.css", () => {
    const offenders: string[] = [];
    for (const block of reducedMotionBlocks(SKIN)) {
      let hasOtherDeclaration = false;
      postcss.parse(block).walkDecls((decl) => {
        const prop = decl.prop.trim();
        const value = decl.value.trim();
        const turnsOffMotion = (prop === "animation" || prop === "transition") && /^none(?:\s*!important)?$/.test(value);
        if (!turnsOffMotion) hasOtherDeclaration = true;
      });
      if (!hasOtherDeclaration) offenders.push(block);
    }
    expect(offenders).toEqual([]);
  });

  it("matches motion tokens to the CSS duration and easing variables", () => {
    expect(milliseconds(baseVar(BASE, "--dur-1"))).toBe(DUR.fast * 1000);
    expect(milliseconds(baseVar(BASE, "--dur-2"))).toBe(DUR.base * 1000);
    expect(milliseconds(baseVar(BASE, "--dur-3"))).toBe(DUR.enter * 1000);
    expect(milliseconds(baseVar(BASE, "--dur-4"))).toBe(DUR.long * 1000);
    const ease = baseVar(BASE, "--ease-em");
    expect(ease.startsWith("cubic-bezier(")).toBe(true);
    const numbers = (ease.match(/-?\d+(?:\.\d+)?/g) ?? []).map(Number);
    expect(numbers).toEqual(EASE_EM);
  });
});
