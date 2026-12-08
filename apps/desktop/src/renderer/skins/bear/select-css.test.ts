// @vitest-environment node
/**
 * Guards the selection behaviour called out in review #364: the app chrome
 * (sidebar, header, cards) must not be selectable, while body text and inputs
 * stay selectable.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const CSS = readFileSync(join(fileURLToPath(new URL(".", import.meta.url)), "skin.css"), "utf8");

function rule(selector: string): string {
  const at = CSS.indexOf(`${selector} {`);
  expect(at).toBeGreaterThan(-1);
  const end = CSS.indexOf("}", at);
  return CSS.slice(at, end + 1);
}

describe("选中文字 CSS", () => {
  it("界面框架默认不可选中", () => {
    const body = rule('[data-skin="bear"] body');
    expect(body).toContain("user-select: none");
    expect(body).toContain("-webkit-user-select: none");
  });

  it("正文与输入框仍可选中", () => {
    const group = rule('[data-skin="bear"] [contenteditable="true"]');
    expect(group).toContain("user-select: text");
    expect(group).toContain("-webkit-user-select: text");
    for (const selector of [
      ".bear-turn-part",
      ".bear-you",
      ".bear-reader-body",
      ".bear-study-body",
      "textarea",
    ]) {
      expect(CSS).toContain(`[data-skin="bear"] ${selector}`);
    }
  });
});
