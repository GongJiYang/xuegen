// @vitest-environment node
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

  it("四列等宽，列内各自滚动", () => {
    const lanes = rule('[data-skin="bear"] .bear-map-lanes');
    expect(lanes).toContain("grid-template-columns:repeat(4, minmax(0, 1fr))");
    const list = rule('[data-skin="bear"] .bear-map-list');
    expect(list).toContain("overflow-y:auto");
  });

  it("抽屉打开时改成两列", () => {
    const lanes = rule('[data-skin="bear"] .bear-map[data-drawer] .bear-map-lanes');
    expect(lanes).toContain("grid-template-columns:repeat(2, minmax(0, 1fr))");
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

  it("弹框里的按钮只固定不收缩，尺寸交给基础按钮", () => {
    const btn = ruleFrom('[data-skin="bear"] .bear-ri .bear-btn, [data-skin="bear"] .bear-rf .bear-btn');
    expect(btn).toContain("flex:none");
    expect(btn).not.toContain("height");
    expect(btn).not.toContain("border-radius");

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

describe("知识结构 CSS", () => {
  it("卡片圆角 12px，左边一条 3px 状态色线", () => {
    const card = rule('[data-skin="bear"] .bear-mm-card');
    expect(card).toContain("border-radius:12px");
    expect(card).toContain("border-left:3px solid var(--gray-8)");
  });

  it("学过的左边线用 done 色，今天的用 warn 色", () => {
    expect(ruleFrom('[data-skin="bear"] .bear-mm-card[data-state="done"]')).toContain(
      "border-left-color:var(--done-11)",
    );
    expect(ruleFrom('[data-skin="bear"] .bear-mm-card[data-state="now"]')).toContain(
      "border-left-color:var(--warn-9)",
    );
  });

  it("画布横向滚动，卡片列不换行", () => {
    expect(rule('[data-skin="bear"] .bear-mm-wrap')).toContain("overflow-x:auto");
    expect(rule('[data-skin="bear"] .bear-mm')).toContain("width:max-content");
    expect(rule('[data-skin="bear"] .bear-mm-col')).toContain("flex-direction:column");
  });

  it("节卡收窄到 220px，标题最多两行", () => {
    expect(rule('[data-skin="bear"] .bear-mm-col[data-col="section"] .bear-mm-card')).toContain(
      "max-width:220px",
    );
    const label = rule('[data-skin="bear"] .bear-mm-col[data-col="section"] .bear-mm-card > b');
    expect(label).toContain("display:-webkit-box");
    expect(label).toContain("-webkit-line-clamp:2");
    expect(label).toContain("overflow:hidden");
  });

  it("知识点卡收窄到 160px，标题最多两行", () => {
    expect(rule('[data-skin="bear"] .bear-mm-col[data-col="concept"] .bear-mm-card')).toContain(
      "max-width:160px",
    );
    const label = rule('[data-skin="bear"] .bear-mm-col[data-col="concept"] .bear-mm-card > b');
    expect(label).toContain("display:-webkit-box");
    expect(label).toContain("-webkit-line-clamp:2");
    expect(label).toContain("overflow:hidden");
  });

  it("章卡 180px，单行省略", () => {
    expect(rule('[data-skin="bear"] .bear-mm-col[data-col="chapter"] .bear-mm-card')).toContain(
      "max-width:180px",
    );
    const label = rule('[data-skin="bear"] .bear-mm-col[data-col="chapter"] .bear-mm-card > b');
    expect(label).toContain("white-space:nowrap");
    expect(label).toContain("text-overflow:ellipsis");
    expect(label).toContain("overflow:hidden");
  });
});
