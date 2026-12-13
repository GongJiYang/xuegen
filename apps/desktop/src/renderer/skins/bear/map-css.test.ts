// @vitest-environment node
/**
 * Guards for the learning-map layout rules called out in review #363.
 *
 * - `.bear-map-book li` is a three-column grid (mark / title / count) so a long
 *   chapter title ellipsizes instead of squeezing the circle and count onto
 *   their own lines; the nested section list spans the full row.
 * - `.bear-map-lanes` uses `minmax(160px, 1fr)` so the drawer (which narrows
 *   the map) no longer drops the fourth lane and "未分层" below the fold.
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

function ruleFrom(start: string): string {
  const at = CSS.indexOf(start);
  expect(at).toBeGreaterThan(-1);
  const end = CSS.indexOf("}", at);
  return CSS.slice(at, end + 1);
}

describe("学习地图 CSS", () => {
  it("章节行是三列网格，长标题省略而不散架", () => {
    const li = rule('[data-skin="bear"] .bear-map-book li');
    expect(li).toContain("display:grid");
    expect(li).toContain("grid-template-columns:16px minmax(0,1fr) auto");
    expect(li).toContain("align-items:baseline");
    expect(li).not.toContain("flex-wrap");
  });

  it("嵌套的节列表占满一行", () => {
    const sub = rule('[data-skin="bear"] .bear-map-book li > ul');
    expect(sub).toContain("grid-column:1 / -1");
    expect(sub).not.toContain("flex-basis");
  });

  it("四列在抽屉打开时仍是四列", () => {
    const lanes = rule('[data-skin="bear"] .bear-map-lanes');
    expect(lanes).toContain("minmax(160px, 1fr)");
    expect(lanes).not.toContain("minmax(200px, 1fr)");
  });
});

describe("导入路线入口与弹框 CSS", () => {
  it("导入弹框宽度上限 600px", () => {
    const dlg = rule('[data-skin="bear"] .bear-dlg.bear-ri');
    expect(dlg).toContain("width:min(600px");
  });

  it("草稿提示条用浅蓝底", () => {
    const banner = rule('[data-skin="bear"] .bear-mr-banner');
    expect(banner).toContain("background:var(--accent-3)");
  });

  it("弹框本身不留一圈焦点框", () => {
    const focus = ruleFrom(
      '[data-skin="bear"] .bear-dlg.bear-ri:focus, [data-skin="bear"] .bear-dlg.bear-rf:focus',
    );
    expect(focus).toContain("outline:none");
  });

  it("弹框里的按钮有边框、固定高度，不挤成竖排", () => {
    const btn = ruleFrom('[data-skin="bear"] .bear-ri .bear-btn, [data-skin="bear"] .bear-rf .bear-btn');
    expect(btn).toContain("border-radius:16px");
    expect(btn).toContain("white-space:nowrap");

    const note = rule('[data-skin="bear"] .bear-ri-foot .bear-ri-note');
    expect(note).toContain("flex:1");
  });
});

describe("填资料弹框 CSS", () => {
  it("弹框宽 1000px，左栏 280px", () => {
    const dlg = rule('[data-skin="bear"] .bear-dlg.bear-rf');
    expect(dlg).toContain("width:min(1000px");
    const list = rule('[data-skin="bear"] .bear-rf-list');
    expect(list).toContain("width:280px");
  });
});
