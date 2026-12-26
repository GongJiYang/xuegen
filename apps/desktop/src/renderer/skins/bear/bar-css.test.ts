// @vitest-environment node
import { describe, expect, it } from "vitest";
import { readBearCss } from "./read-bear-css.js";

const CSS = readBearCss();
const PREFIX = '[data-skin="bear"] ';

function ruleBody(selector: string): string {
  const start = CSS.indexOf(`${selector} {`);
  expect(start, `missing ${selector}`).toBeGreaterThan(-1);
  const end = CSS.indexOf("}", start);
  return CSS.slice(start + selector.length + 2, end);
}

describe("bear title bar styles", () => {
  it("只有带上课画布内容的标题栏用 8px 间距和居中对齐，其余时候保持原样", () => {
    const base = ruleBody(`${PREFIX}.bear-bar`);
    expect(base).toContain("align-items: baseline");
    expect(base).toContain("gap: 1em");
    const canvas = ruleBody(`${PREFIX}.bear-bar[data-canvas-bar]`);
    expect(canvas).toContain("align-items: center");
    expect(canvas).toContain("gap: 8px");
    expect(CSS).not.toContain(`${PREFIX}.bear-bar button {`);
    expect(CSS).toContain(`${PREFIX}.bear-bar[data-canvas-bar] button {`);
    expect(CSS).not.toContain(`${PREFIX}.bear-bar .bear-title-btn {`);
    expect(CSS).toContain(`${PREFIX}.bear-bar[data-canvas-bar] .bear-title-btn {`);
    expect(CSS).not.toContain(`${PREFIX}.bear-title-text {`);
    expect(CSS).toContain(`${PREFIX}.bear-bar[data-canvas-bar] .bear-title-text {`);
  });

  it("上课画布专属的目录按钮和缩放样式删掉，画布页工具条还在", () => {
    expect(CSS).not.toContain(".bear-canvas-ol-btn");
    expect(CSS).not.toContain(".bear-canvas-zoom");
    expect(CSS).toContain(`${PREFIX}.bear-canvas-tools {`);
  });
});
