// @vitest-environment node
/**
 * Guard: the in-progress line fades in and out, its label replays on a change,
 * and reduced motion turns all three animations off.
 */
import { describe, expect, it } from "vitest";
import { readBearBaseCss, readBearCss } from "./read-bear-css.js";

const BASE = readBearBaseCss();
const CSS = readBearCss();

/** The text between the media query's braces, balanced so a nested block is safe. */
function reducedMotionBlock(): string {
  const head = "@media (prefers-reduced-motion: reduce)";
  const start = BASE.indexOf(head);
  expect(start, "no reduced-motion block").toBeGreaterThan(-1);
  const open = BASE.indexOf("{", start);
  let depth = 0;
  for (let index = open; index < BASE.length; index += 1) {
    if (BASE[index] === "{") depth += 1;
    if (BASE[index] === "}") {
      depth -= 1;
      if (depth === 0) return BASE.slice(open + 1, index);
    }
  }
  throw new Error("unbalanced reduced-motion block");
}

describe("bear activity line CSS", () => {
  it("defines the enter and leave keyframes", () => {
    expect(CSS).toContain("@keyframes bear-rise");
    expect(CSS).toContain("@keyframes bear-fade");
  });

  it("uses the shared rise and fade animations for the activity line and label", () => {
    expect(CSS).toContain(
      '[data-skin="bear"] .bear-activity { animation: bear-rise var(--dur-3) var(--ease-em) both; }',
    );
    expect(CSS).toContain(
      '[data-skin="bear"] .bear-activity.is-leaving { animation: bear-fade var(--dur-2) var(--ease-out) reverse both; }',
    );
    expect(CSS).toContain(
      '[data-skin="bear"] .bear-activity-label { display: inline-flex; animation: bear-fade var(--dur-2) var(--ease-out) both; }',
    );
  });

  it("turns off the activity and label animations under reduced motion", () => {
    const block = reducedMotionBlock();
    expect(block).toContain('[data-skin="bear"] *');
    expect(block).toContain("animation:none !important");
    expect(block).toContain("transition:none !important");
  });
});
