// @vitest-environment node
/**
 * Guard: the in-progress line fades in and out, its label replays on a change,
 * and reduced motion turns all three animations off.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const CSS = readFileSync(join(fileURLToPath(new URL(".", import.meta.url)), "skin.css"), "utf8");

/** The text between the media query's braces, balanced so a nested block is safe. */
function reducedMotionBlock(): string {
  const head = "@media (prefers-reduced-motion: reduce)";
  const start = CSS.indexOf(head);
  expect(start, "no reduced-motion block").toBeGreaterThan(-1);
  const open = CSS.indexOf("{", start);
  let depth = 0;
  for (let index = open; index < CSS.length; index += 1) {
    if (CSS[index] === "{") depth += 1;
    if (CSS[index] === "}") {
      depth -= 1;
      if (depth === 0) return CSS.slice(open + 1, index);
    }
  }
  throw new Error("unbalanced reduced-motion block");
}

describe("bear activity line CSS", () => {
  it("defines the enter and leave keyframes", () => {
    expect(CSS).toContain("@keyframes bear-activity-in");
    expect(CSS).toContain("@keyframes bear-activity-out");
  });

  it("turns off the activity and label animations under reduced motion", () => {
    const block = reducedMotionBlock();
    expect(block).toContain(".bear-activity");
    expect(block).toContain(".bear-activity.is-leaving");
    expect(block).toContain(".bear-activity-label");
    expect(block).toContain("animation: none");
  });
});
