// @vitest-environment node
/**
 * Guard (task #206): the pin rail moved from the left margin to the right one,
 * so the anchor and rail must be anchored on the right edge.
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
  return CSS.slice(bodyStart, end).replace(/\s+/g, " ").replace(/\s*:\s*/g, ":");
}

describe("bear pin rail sits in the right margin", () => {
  it("anchors the pin anchor to the right edge", () => {
    const body = rule(`${PREFIX}.bear-pin-anchor`);
    expect(body).toContain("left:auto");
    expect(body).toContain("right:0");
  });

  it("draws the rail into the right blank margin", () => {
    const body = rule(`${PREFIX}.bear-pin-rail`);
    expect(body).toContain("right:auto");
    expect(body).toContain("left:var(--sp-5)");
  });

  it("flips the chip and popover to the right", () => {
    expect(rule(`${PREFIX}.bear-pin-chipwrap`)).toContain("right:var(--sp-4)");
    expect(rule(`${PREFIX}.bear-pin-pop`)).toContain("right:0");
  });

  it("styles the collapse button", () => {
    const body = rule(`${PREFIX}.bear-pin-collapse`);
    expect(body).toContain("display:block");
    expect(body).toContain("min-height:24px");
  });
});
