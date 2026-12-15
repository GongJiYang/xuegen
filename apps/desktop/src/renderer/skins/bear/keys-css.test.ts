// @vitest-environment node
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const CSS = readFileSync(join(fileURLToPath(new URL(".", import.meta.url)), "skin.css"), "utf8");
const SELECTORS = new Set(
  [...CSS.replace(/\/\*[\s\S]*?\*\//g, "").matchAll(/([^{}]+)\{([^{}]*)\}/g)].flatMap((match) =>
    (match[1] ?? "").split(",").map((selector) => selector.trim()),
  ),
);

const REQUIRED = [
  '[data-skin="bear"] .bear-keys .bear-cp-link',
  '[data-skin="bear"] .bear-keys .bear-cp-link:hover',
  '[data-skin="bear"] .bear-keys .bear-cp-link.bear-keys-quiet',
  '[data-skin="bear"] .bear-keys .bear-cp-link.bear-keys-quiet:hover',
  '[data-skin="bear"] .bear-keys .bear-keys-row',
  '[data-skin="bear"] .bear-keys .bear-keys-input',
  '[data-skin="bear"] .bear-keys .bear-btn-primary',
  '[data-skin="bear"] .bear-keys .bear-btn-secondary',
  '[data-skin="bear"] .bear-keys .bear-keys-seg button',
  '[data-skin="bear"] .bear-keys .bear-keys-add',
  '[data-skin="bear"] .bear-menu .bear-menu-manage',
];

describe("bear keys CSS specificity", () => {
  it.each(REQUIRED)("defines %s under the keys scope", (selector) => {
    expect(SELECTORS.has(selector)).toBe(true);
  });
});
