// @vitest-environment node
/**
 * Guard: #183 B — a message you sent reads as a right-aligned soft bubble,
 * distinct from an Obsidian callout inside an answer (left rule line).
 *
 * The override lives at the end of skin.css; earlier rules stay untouched, so
 * these assertions read the *last* rule for each selector.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const CSS = readFileSync(join(fileURLToPath(new URL(".", import.meta.url)), "skin.css"), "utf8");

function lastRule(selector: string): string {
  const head = `${selector} {`;
  const start = CSS.lastIndexOf(head);
  expect(start, `no rule found for ${head}`).toBeGreaterThan(-1);
  const bodyStart = start + head.length;
  const end = CSS.indexOf("}", bodyStart);
  expect(end, `rule ${head} has no closing brace`).toBeGreaterThan(-1);
  return CSS.slice(bodyStart, end);
}

describe("bear 你的消息气泡 CSS", () => {
  it("把用户消息做成右对齐的浅色气泡", () => {
    const body = lastRule('[data-skin="bear"] .bear-you');
    expect(body).toContain("border-left: 0");
    expect(body).toContain("margin: 1em 0 1em auto");
    expect(body).toContain("max-width: 75%");
    expect(body).toContain("border-radius: 12px");
  });

  it("按钮代发的折叠消息也靠右", () => {
    const body = lastRule('[data-skin="bear"] .bear-you-action');
    expect(body).toContain("align-items: flex-end");
  });
});
