// @vitest-environment node
/**
 * Guard: #175 r2 — the diagram card centres a narrow picture, 放大 scales it to
 * the dialog instead of showing it at its own size in the top-left corner, the
 * dialog is opaque, and an edge label paints over its line.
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

describe("bear 图卡片 CSS", () => {
  it("把窄图水平居中，宽图仍可横向滚动", () => {
    expect(lastRule('[data-skin="bear"] .bear-dgm-body')).toContain("overflow-x:auto");
    const svg = lastRule('[data-skin="bear"] .bear-dgm-body svg');
    expect(svg).toContain("display:block");
    expect(svg).toContain("margin:0 auto");
  });

  it("放大框里的图按框的可用区域等比放大", () => {
    const svg = lastRule('[data-skin="bear"] .bear-dgm-dlg .bear-dgm-body svg');
    expect(svg.trim().startsWith("width:100%")).toBe(true);
    expect(svg).toContain("height:auto");
    expect(svg).toContain("max-width:100%");
    expect(svg).toContain("max-height:calc(100vh - 200px)");
    expect(svg).toContain("margin:auto");
    const canvas = lastRule('[data-skin="bear"] .bear-dgm-dlg .bear-mermaid');
    expect(canvas).toContain("flex:1 1 auto");
    expect(canvas).toContain("align-items:center");
    expect(canvas).toContain("justify-content:center");
  });

  it("放大框的背景是不透明的卡片色", () => {
    expect(lastRule('[data-skin="bear"] .bear-dlg.bear-dgm-dlg')).toContain("background:var(--card)");
  });

  it("图卡片自己有一层卡片底色，连线文字才能和它一致", () => {
    expect(lastRule('[data-skin="bear"] .bear-dgm')).toContain("background:var(--card)");
  });
});
