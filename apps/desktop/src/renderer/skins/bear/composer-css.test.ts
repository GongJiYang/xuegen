// @vitest-environment node
/**
 * Guard: the composer's two rows stay usable when the reader scales body text.
 * The field owns the first row of a 20px card and keeps its own 15px/22px, the
 * buttons sit on the second row (`.bear-cbar`), the one-row `.bear-crow` is
 * gone, the model chip shrinks to 150px in a narrow chat column, and the
 * disabled send button keeps a visible outline on a dark card.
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
  it("stacks the field above the button row inside a 20px card", () => {
    const card = rule(`${PREFIX}.bear-ccard`);
    expect(card).toContain("border-radius: 20px");
    expect(card).toContain("flex-direction: column");
  });

  it("has no one-row .bear-crow rule left", () => {
    expect(CSS).not.toContain(".bear-crow");
  });

  it("caps the model chip in a narrow composer with a container query", () => {
    expect(CSS).toContain("@container bear-composer (max-width: 440px)");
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
