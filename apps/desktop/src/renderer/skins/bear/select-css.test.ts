// @vitest-environment node
/**
 * Guards the selection behaviour called out in review #364: the app chrome
 * (sidebar, header, cards) must not be selectable, while body text and inputs
 * stay selectable.
 */
import { describe, expect, it } from "vitest";
import { readBearCss } from "./read-bear-css.js";

const CSS = readBearCss();

function rule(selector: string): string {
  const at = CSS.indexOf(`${selector} {`);
  expect(at).toBeGreaterThan(-1);
  const end = CSS.indexOf("}", at);
  return CSS.slice(at, end + 1);
}

function ruleGroupSelectors(selector: string): string[] {
  const at = CSS.indexOf(`${selector} {`);
  expect(at).toBeGreaterThan(-1);
  const open = CSS.indexOf("{", at);
  const start = CSS.lastIndexOf("}", at) + 1;
  return CSS.slice(start, open)
    .split(",")
    .map((item) => item.trim().replace(/\s+/g, " "));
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
    const groupSelectors = ruleGroupSelectors('[data-skin="bear"] [contenteditable="true"]');
    for (const selector of [".bear-node", ".bear-article-pane-body"]) {
      expect(groupSelectors).toContain(`[data-skin="bear"] ${selector}`);
    }
  });

  it("画布节点标题栏和叠放列标题不可选中", () => {
    for (const selector of [
      '[data-skin="bear"] .bear-node-head',
      '[data-skin="bear"] .bear-article-pane-head',
    ]) {
      const body = rule(selector);
      expect(body).toContain("user-select: none");
      expect(body).toContain("-webkit-user-select: none");
    }
  });

  it("画布节点正文用文字光标", () => {
    expect(rule('[data-skin="bear"] .bear-node')).toContain("cursor: auto");
    expect(rule('[data-skin="bear"] .bear-node-head')).toContain("cursor: grab");
  });
});
