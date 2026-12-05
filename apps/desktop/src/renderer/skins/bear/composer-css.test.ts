// @vitest-environment node
/**
 * Guard: the composer's input row stays usable when the reader scales body text.
 * The field keeps its own 15px/22px, the controls stay on the text's line for a
 * single row and drop only once it wraps, the model chip shows a full name up to
 * 16em, and the disabled send button keeps a visible outline on a dark card.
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

describe("bear composer CSS", () => {
  it("centres the controls beside a single line and drops them only when it wraps", () => {
    expect(rule(`${PREFIX}.bear-crow`)).toContain("align-items: center");
    expect(rule(`${PREFIX}.bear-ccard[data-multiline] .bear-crow`)).toContain("align-items: flex-end");
  });

  it("keeps the field at a fixed 15px/22px regardless of the body scale", () => {
    const body = rule(`${PREFIX}.bear-cinput`);
    expect(body).toContain("font-size: 15px");
    expect(body).toContain("line-height: 22px");
    expect(body).toContain("font-family: var(--font-ui)");
    expect(body).not.toContain("--bear-body-size");
  });

  it("lets the model chip show a full name up to 16em", () => {
    const body = rule(`${PREFIX}.bear-cchip`);
    expect(body).toContain("max-width: 16em");
    expect(body).not.toContain("margin-bottom");
  });

  it("gives the disabled send button a visible outline on dark and light cards", () => {
    const body = rule(`${PREFIX}button.bear-csend:disabled`);
    expect(body).toContain("background: var(--gray-6)");
    expect(body).toContain("color: var(--gray-11)");
  });
});
