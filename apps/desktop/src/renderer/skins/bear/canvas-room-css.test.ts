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

describe("lesson canvas room rules", () => {
  it("narrow 时画布铺满对话栏，输入框宽 min(600px, 100% - 48px)，旧宽度规则删掉", () => {
    const thread = ruleBody(`${PREFIX}.bear-column:has(.bear-canvas[data-narrow]) > .bear-thread-wrap`);
    expect(thread).toContain("padding-left: 0");
    expect(thread).toContain("padding-right: 0");
    const composer = ruleBody(`${PREFIX}.bear-column:has(.bear-canvas[data-narrow]) > .bear-composer`);
    expect(composer).toContain("width: min(600px, calc(100% - 48px))");
    expect(CSS).not.toMatch(
      /@media \(max-width: 1099px\) \{\s*\[data-skin="bear"\] \.bear-column:has\(\.bear-canvas\) > \.bear-composer \{ width: calc\(100% - 48px\); \}/,
    );
  });

  it("tight 时下课卡和输入框在目录右边居中，宽度不超过剩下的地方减 48", () => {
    const ending = ruleBody(`${PREFIX}.bear-canvas[data-outline-tight] .bear-canvas-ending`);
    expect(ending).toContain("left: calc(264px + (100% - 264px) / 2)");
    expect(ending).toContain("width: min(640px, calc(100% - 264px - 48px))");
    const composer = ruleBody(
      `${PREFIX}.bear-column:has(.bear-canvas[data-outline-tight]) > .bear-composer`,
    );
    expect(composer).toContain("left: calc(264px + (100% - 264px) / 2)");
    expect(composer).toContain("width: min(600px, calc(100% - 264px - 48px))");
  });

  it("目录和输入框的底是不透明的 var(--pane)", () => {
    expect(ruleBody(`${PREFIX}.bear-canvas-outline`)).toContain("background: var(--pane)");
    expect(
      ruleBody(`${PREFIX}.bear-column:has(.bear-canvas) > .bear-composer .bear-ccard`),
    ).toContain("background: var(--pane)");
    expect(CSS).not.toContain("background: color-mix(in srgb, var(--pane) 96%, transparent)");
  });

  it("窄窗口画布学习栏浮层宽 360，竖条在时画布右上按钮往左让 24", () => {
    expect(CSS).toContain("@media (max-width:1099px)");
    expect(CSS).toMatch(
      /@media \(max-width:1099px\) \{[\s\S]*?\[data-skin="bear"\] \.bear-study\[data-canvas-narrow\] \{[^}]*width: 360px;/,
    );
    const tools = ruleBody(
      `${PREFIX}.bear-app:has(.bear-study-show) .bear-canvas-tools, ${PREFIX}.bear-column:has(.bear-study-show) .bear-canvas-tools`,
    );
    expect(tools).toContain("right: 40px");
  });

  it("下课卡一行与学习栏竖条、按钮居中和命名容器", () => {
    const studyShow = ruleBody(`${PREFIX}.bear-study-show`);
    expect(Number(/z-index:(\d+)/.exec(studyShow)?.[1] ?? "0")).toBeGreaterThan(6);
    const barAhead = ruleBody(`${PREFIX}.bear-end-bar .bear-end-ahead`);
    expect(barAhead).toContain("align-self: center");
    expect(barAhead).toContain("margin-top: 0");
    const canvas = ruleBody(`${PREFIX}.bear-canvas`);
    expect(canvas).toContain("container-type: inline-size");
    expect(canvas).toContain("container-name: bear-canvas");
    expect(CSS).toContain("@container bear-canvas (max-width: 719px)");
  });

  it("窄窗口目录按钮和浮层不撑破", () => {
    const button = ruleBody(`${PREFIX}.bear-canvas[data-narrow] .bear-canvas-ol-btn`);
    expect(button).toContain("max-width: calc(100% - 32px)");
    expect(button).toContain("overflow: hidden");
    expect(button).toContain("text-overflow: ellipsis");
    const pop = ruleBody(`${PREFIX}.bear-canvas[data-narrow] .bear-canvas-outline`);
    expect(pop).toContain("bottom: auto");
    expect(pop).toContain("max-height: calc(100% - 24px)");
    expect(pop).toContain("box-shadow: var(--shadow-2)");
  });
});
