import { describe, expect, it } from "vitest";
import { readBearCss } from "./read-bear-css.js";

const CSS = readBearCss();

function ruleBody(selector: string): string {
  const start = CSS.indexOf(`${selector} {`);
  expect(start, `missing ${selector}`).toBeGreaterThan(-1);
  const end = CSS.indexOf("}", start);
  return CSS.slice(start + selector.length + 2, end);
}

function decl(selector: string, property: string): string | null {
  const match = ruleBody(selector).match(new RegExp(`${property}:\\s*([^;]+);`));
  return match?.[1]?.trim() ?? null;
}

describe("canvas page visual rules", () => {
  it("title is stronger and lines up with the top bar text", () => {
    expect(decl('[data-skin="bear"] .bear-canvas-page-title', "left")).toBe("1.4em");
    expect(decl('[data-skin="bear"] .bear-canvas-page-title', "max-width")).toContain("calc(100% - 380px)");
    const title = '[data-skin="bear"] .bear-canvas-title-btn';
    expect(decl(title, "justify-content")).toBe("flex-start");
    expect(decl(title, "max-width")).toBe("min(320px, calc(100% + 4px))");
    expect(decl(title, "font-size")).toBe("var(--fs-2)");
    expect(decl(title, "font-weight")).toBe("600");
    expect(decl(title, "color")).toBe("var(--ink)");
    expect(ruleBody(`${title}:hover`)).toContain("background");
    expect(decl('[data-skin="bear"] .bear-canvas-title-btn[data-empty]', "color")).toBe("var(--soft)");
    const titleText = '[data-skin="bear"] .bear-canvas-title-text';
    expect(decl(titleText, "overflow")).toBe("hidden");
    expect(decl(titleText, "text-overflow")).toBe("ellipsis");
    expect(decl(titleText, "min-width")).toBe("0");
  });

  it("uncolored page notes and materials drop the left bar and use a faint dot", () => {
    const note = '[data-skin="bear"] .bear-canvas[data-canvas-mode="page"] .bear-node[data-kind="note"]:not([data-color])';
    expect(decl(`${note}::before`, "display")).toBe("none");
    expect(decl(`${note} .bear-node-dot`, "background")).toBe("var(--faint)");
    const material = '[data-skin="bear"] .bear-canvas[data-canvas-mode="page"] .bear-node[data-kind="material"]:not([data-color]) .bear-node-dot';
    expect(decl(material, "background")).toBe("var(--faint)");
  });

  it("material list rows share a 28px single-line height, indent three levels and leave room under 打开原文", () => {
    const row = ruleBody('[data-skin="bear"] .bear-mat-sec');
    expect(row).toContain("align-items:center");
    expect(row).toContain("min-height:28px");
    expect(row).toContain("padding:0 8px");
    expect(row).not.toContain("margin");
    expect(decl('[data-skin="bear"] .bear-mat-tri', "height")).toBe("28px");
    expect(decl('[data-skin="bear"] .bear-mat-tri-gap', "width")).toBe("16px");
    expect(decl('[data-skin="bear"] .bear-mat-tri-gap', "height")).toBe("28px");
    expect(decl('[data-skin="bear"] .bear-mat-sec[data-level="3"]', "padding-left")).toBe("40px");
    expect(ruleBody('[data-skin="bear"] .bear-mat-foot')).toContain("var(--sp-3)");
  });

  it("shelf dialog rows are compact single-line rows with separators and a fixed footer", () => {
    const dlg = '[data-skin="bear"] .bear-dlg.bear-mat-dlg';
    expect(ruleBody(dlg)).toContain("display:flex");
    expect(ruleBody(dlg)).toContain("overflow:hidden");
    const groups = '[data-skin="bear"] .bear-mat-groups';
    expect(decl(groups, "overflow-y")).toBe("auto");
    expect(ruleBody(groups)).toContain("min-height:0");
    expect(decl('[data-skin="bear"] .bear-mat-choice-text b', "font-size")).toBe("var(--fs-2)");
    expect(decl('[data-skin="bear"] .bear-mat-choice-text b', "text-overflow")).toBe("ellipsis");
    expect(decl('[data-skin="bear"] .bear-mat-choice-text small', "text-overflow")).toBe("ellipsis");
    expect(decl('[data-skin="bear"] .bear-mat-choice .bear-cc-box', "flex")).toBe("none");
    expect(decl('[data-skin="bear"] .bear-mat-dlg-foot', "flex")).toBe("none");
    expect(ruleBody('[data-skin="bear"] .bear-mat-choice')).toContain("border-bottom");
  });

  it("material row actions show on hover or focus, page range yields without shifting, and status colors are fixed", () => {
    expect(CSS).toContain('[data-skin="bear"] .bear-mat-end { display:grid;');
    expect(CSS).toContain('[data-skin="bear"] .bear-mat-end > * { grid-area:1 / 1; }');
    expect(CSS).toContain('[data-skin="bear"] .bear-mat-act--hover { opacity:0; pointer-events:none; }');
    expect(CSS).toContain('[data-skin="bear"] .bear-mat-sec:hover .bear-mat-act--hover');
    expect(CSS).toContain('[data-skin="bear"] .bear-mat-sec:focus-within .bear-mat-act--hover');
    expect(CSS).toContain('[data-skin="bear"] .bear-mat-sec:hover .bear-mat-end .bear-mat-range');
    const hoverRange = '[data-skin="bear"] .bear-mat-sec:hover .bear-mat-end .bear-mat-range';
    const focusRange = '[data-skin="bear"] .bear-mat-sec:focus-within .bear-mat-end .bear-mat-range';
    expect(decl(hoverRange, "visibility")).toBe("hidden");
    expect(decl(hoverRange, "pointer-events")).toBe("none");
    expect(decl(focusRange, "visibility")).toBe("hidden");
    expect(decl(focusRange, "pointer-events")).toBe("none");
    expect(CSS).toContain('[data-skin="bear"] .bear-mat-act--status[data-status="teaching"] { color:var(--accent-11); }');
    expect(CSS).toContain('[data-skin="bear"] .bear-mat-act--status[data-status="done"] { color:var(--soft); }');
    expect(CSS).toContain('[data-skin="bear"] .bear-lesson-check {');
    expect(CSS).toContain("border-top:1px solid var(--rule)");
  });

  it("uncolored page links use the flow gray, thicker than flow", () => {
    const link = '[data-skin="bear"] .bear-canvas[data-canvas-mode="page"] .bear-canvas-edge[data-kind="link"]';
    expect(decl(link, "stroke")).toBe("var(--nc, var(--gray-8))");
    expect(decl(link, "stroke-width")).toBe("2.5");
  });

  it("keeps a collapsed concept card at 260px and clamps its definition to four lines", () => {
    const card = '[data-skin="bear"] .bear-node[data-kind="concept"]:not([data-open])';
    expect(decl(card, "height")).toBe("260px");
    const def = `${card} .bear-concept-def`;
    expect(decl(def, "display")).toBe("-webkit-box");
    expect(decl(def, "-webkit-line-clamp")).toBe("4");
    expect(decl(def, "overflow")).toBe("hidden");
  });


  it("aligns the fold card head, title and foot on the lesson card's 40px side margins", () => {
    const prefix = '[data-skin="bear"] .bear-node[data-kind="fold"]';
    expect(decl(`${prefix} .bear-node-head`, "padding")).toBe("18px 40px 4px");
    expect(decl(`${prefix} .bear-node-title`, "margin")).toBe("4px 40px 10px");
    expect(decl(`${prefix} .bear-node-title`, "font-size")).toBe("var(--fs-4)");
    expect(decl(`${prefix} .bear-node-title`, "line-height")).toBe("var(--lh-4)");
    expect(decl(`${prefix} .bear-fold-foot`, "margin")).toBe("0 40px 16px");
  });

  it("缩放时每帧变的 --far-k 不传进笔记正文，公式和列表不跟着重算样式", () => {
    expect(decl('[data-skin="bear"] .bear-note-md', "--far-k")).toBe("1");
  });

  it("笔记里的链接用皮肤的强调色，不用浏览器默认的蓝", () => {
    expect(decl('[data-skin="bear"] .bear-note-md a', "color")).toBe("var(--accent-11)");
  });

  it("笔记里的横线用细线颜色", () => {
    expect(decl('[data-skin="bear"] .bear-note-md hr', "border-top")).toBe("1px solid var(--rule)");
  });

  it("笔记的输入框跟着内容长高，重新打开也显示全部行", () => {
    expect(decl('[data-skin="bear"] .bear-node-text', "field-sizing")).toBe("content");
  });

  it("笔记排好的正文边距和输入框一样，标题、列表、代码、表格和任务清单跟着走", () => {
    expect(decl('[data-skin="bear"] .bear-note-md', "width")).toBe("calc(100% - 32px)");
    expect(decl('[data-skin="bear"] .bear-note-md', "margin")).toBe("0 16px 14px");
    expect(decl('[data-skin="bear"] .bear-note-md', "padding")).toBe("0");
    expect(decl('[data-skin="bear"] .bear-node-text', "padding")).toBe("0");
    expect(decl('[data-skin="bear"] .bear-note-md', "font")).toBe("inherit");
    expect(decl('[data-skin="bear"] .bear-note-md', "font-family")).toBeNull();
    expect(decl('[data-skin="bear"] .bear-note-md', "font-size")).toBeNull();
    expect(decl('[data-skin="bear"] .bear-note-md', "line-height")).toBe("inherit");
    expect(decl('[data-skin="bear"] .bear-note-md', "overflow-wrap")).toBe("anywhere");
    expect(decl('[data-skin="bear"] .bear-note-md', "user-select")).toBe("none");
    expect(decl('[data-skin="bear"] .bear-note-md > :first-child', "margin-top")).toBe("0");
    expect(decl('[data-skin="bear"] .bear-note-md > :last-child', "margin-bottom")).toBe("0");
    expect(decl('[data-skin="bear"] .bear-note-md:focus-visible', "outline")).toBe("2px solid var(--accent-9)");
    expect(decl('[data-skin="bear"] .bear-note-md .bear-note-empty', "color")).toBe("var(--gray-11)");
    expect(decl('[data-skin="bear"] .bear-note-md p', "margin")).toBe("0 0 var(--sp-2)");
    expect(decl('[data-skin="bear"] .bear-note-md ol', "padding-left")).toBe("1.6em");
    expect(decl('[data-skin="bear"] .bear-note-md ol', "margin")).toBe("0 0 var(--sp-2)");
    expect(CSS).toContain('[data-skin="bear"] .bear-note-md ul,');
    expect(decl('[data-skin="bear"] .bear-note-md blockquote', "padding-left")).toBe("10px");
    expect(decl('[data-skin="bear"] .bear-note-md blockquote', "border-left")).toBe("2px solid var(--rule)");
    expect(decl('[data-skin="bear"] .bear-note-md blockquote', "color")).toBe("var(--gray-11)");
    expect(decl('[data-skin="bear"] .bear-note-md blockquote', "margin")).toBe("0 0 var(--sp-2)");
    expect(decl('[data-skin="bear"] .bear-note-md pre', "overflow-x")).toBe("auto");
    expect(decl('[data-skin="bear"] .bear-note-md pre', "font-size")).toBe("var(--fs-1b)");
    expect(decl('[data-skin="bear"] .bear-note-md pre', "line-height")).toBe("var(--lh-1b)");
    expect(decl('[data-skin="bear"] .bear-note-md .bear-math', "overflow-x")).toBe("auto");
    const viewOnly = '[data-skin="bear"] .bear-canvas[data-view-only] .bear-note-md';
    expect(decl(viewOnly, "user-select")).toBe("text");
    expect(decl(viewOnly, "-webkit-user-select")).toBe("text");
    expect(decl(viewOnly, "cursor")).toBe("text");
    expect(CSS).toContain('[data-skin="bear"] .bear-note-md .katex-display,');
    expect(CSS).toContain('[data-skin="bear"] .bear-note-md th,');
    expect(ruleBody('[data-skin="bear"] .bear-note-md td')).toContain("border: 1px solid var(--rule)");
    expect(CSS).toMatch(/\.bear-note-md th,\n\[data-skin="bear"\] \.bear-note-md td \{[^}]*border: 1px solid var\(--rule\)/);
    expect(decl('[data-skin="bear"] .bear-note-md .contains-task-list', "list-style")).toBe("none");
    expect(decl('[data-skin="bear"] .bear-note-md .task-list-item', "list-style")).toBe("none");
    const pill = '[data-skin="bear"] .bear-node[data-kind="note"][data-shape="pill"] .bear-note-md';
    expect(decl(pill, "white-space")).toBe("nowrap");
    expect(decl(pill, "font-weight")).toBe("600");
    expect(decl(pill, "text-overflow")).toBe("ellipsis");
    expect(CSS).toContain(
      ":is(.bear-answer > div, .bear-node-p, .bear-article-p, .bear-callout, .bear-think-full, .bear-think-fb, .bear-note-md)",
    );
  });

  it("lets pill notes fill their slot and keeps their near text left aligned on one line", () => {
    const pill = '[data-skin="bear"] .bear-node[data-kind="note"][data-shape="pill"]';
    expect(ruleBody(pill)).not.toContain("width:");
    const head = `${pill} .bear-node-head`;
    expect(decl(head, "justify-content")).toBe("flex-end");
    const text = `${pill} .bear-node-text`;
    expect(decl(text, "text-align")).toBe("left");
    expect(decl(text, "white-space")).toBe("nowrap");
  });

  it("styles page pill notes as a centered one-line 42px capsule whose width follows the text", () => {
    const pill = '[data-skin="bear"] .bear-canvas[data-canvas-mode="page"] .bear-node[data-kind="note"][data-shape="pill"]';
    expect(decl(pill, "padding")).toBe("9px 20px");
    expect(decl(pill, "height")).toBe("42px");
    expect(decl(pill, "font-weight")).toBe("600");
    expect(decl(pill, "align-items")).toBe("center");
    expect(decl(pill, "width")).toBe("fit-content");
    expect(decl(pill, "max-width")).toContain("480px");
    const body = `${pill} .bear-note-md`;
    expect(decl(body, "text-overflow")).toBe("ellipsis");
    expect(decl(body, "white-space")).toBe("nowrap");
    expect(decl(body, "font-weight")).toBe("600");
    expect(decl(body, "text-align")).toBe("left");
    const text = `${pill} .bear-node-text`;
    expect(decl(text, "field-sizing")).toBe("content");
    expect(decl(text, "min-width")).toBe("60px");
    expect(decl(text, "max-width")).toBe("100%");
    expect(decl(text, "overflow-x")).toBe("auto");
    expect(decl(body, "line-height")).toBe("var(--lh-2r)");
    expect(decl(text, "height")).toBe("22px");
  });

  it("puts the page pill x button outside the top-right corner and reveals it on hover, focus or selection", () => {
    const pill = '[data-skin="bear"] .bear-canvas[data-canvas-mode="page"] .bear-node[data-kind="note"][data-shape="pill"]';
    const x = `${pill} .bear-node-x`;
    expect(decl(x, "position")).toBe("absolute");
    expect(decl(x, "right")).toBe("-6px");
    expect(decl(x, "top")).toBe("-10px");
    expect(decl(x, "width")).toBe("24px");
    expect(decl(x, "height")).toBe("24px");
    expect(decl(x, "border-radius")).toBe("50%");
    expect(decl(x, "background")).toBe("var(--card)");
    expect(decl(x, "border")).toBe("1px solid var(--rule)");
    expect(decl(x, "opacity")).toBe("0");
    expect(decl(`${pill}:hover .bear-node-x`, "opacity")).toBe("1");
    expect(decl(`${pill}:focus-within .bear-node-x`, "opacity")).toBe("1");
    expect(decl(`${pill}[data-selected] .bear-node-x`, "opacity")).toBe("1");
  });

  it("keeps the old lesson-canvas pill rules unchanged", () => {
    const pill = '[data-skin="bear"] .bear-node[data-kind="note"][data-shape="pill"]';
    expect(decl(`${pill} .bear-node-head`, "padding")).toBe("8px 14px 0");
    expect(decl(`${pill} .bear-node-text`, "width")).toBe("calc(100% - 40px)");
    expect(decl(`${pill} .bear-node-text`, "margin")).toBe("0 20px 10px");
    expect(decl(`${pill} .bear-note-md`, "margin")).toBe("0 20px 10px");
  });
});

describe("canvas page far zoom rules", () => {
  const prefix = '[data-skin="bear"] .bear-canvas[data-canvas-mode="page"][data-far]';

  it("hides near lesson and material content and shows the absolute far overlays", () => {
    for (const selector of [
      `${prefix} .bear-node[data-kind="card"] .bear-node-head`,
      `${prefix} .bear-node[data-kind="card"] .bear-node-title`,
      `${prefix} .bear-node[data-kind="card"] .bear-lesson-p`,
      `${prefix} .bear-node[data-kind="card"] .bear-lesson-check`,
      `${prefix} .bear-node[data-kind="card"] .bear-lesson-foot`,
      `${prefix} .bear-node[data-kind="material"] .bear-node-head`,
      `${prefix} .bear-node[data-kind="material"] .bear-mat-title`,
      `${prefix} .bear-node[data-kind="material"] .bear-mat-meta`,
      `${prefix} .bear-node[data-kind="material"] .bear-mat-note`,
      `${prefix} .bear-node[data-kind="material"] .bear-mat-model`,
      `${prefix} .bear-node[data-kind="material"] .bear-mat-list`,
      `${prefix} .bear-node[data-kind="material"] .bear-mat-foot`,
      `${prefix} .bear-node[data-kind="note"] .bear-node-head`,
      `${prefix} .bear-node[data-kind="note"] .bear-node-text`,
      `${prefix} .bear-node[data-kind="note"] .bear-note-md`,
    ]) {
      expect(decl(selector, "visibility")).toBe("hidden");
    }
    for (const overlay of [
      `${prefix} .bear-lesson-far`,
      `${prefix} .bear-mat-far`,
      `${prefix} .bear-note-far`,
    ]) {
      expect(decl(overlay, "position")).toBe("absolute");
      expect(decl(overlay, "overflow")).toBe("hidden");
    }
    const lessonFar = `${prefix} .bear-lesson-far`;
    expect(decl(lessonFar, "left")).toBe("calc(12px * var(--far-k))");
    expect(decl(lessonFar, "right")).toBe("calc(12px * var(--far-k))");
    expect(decl(lessonFar, "top")).toBe("calc(14px * var(--far-k))");
    expect(decl(lessonFar, "bottom")).toBe("calc(10px * var(--far-k))");
    const materialFar = `${prefix} .bear-mat-far`;
    expect(decl(materialFar, "left")).toBe("calc(12px * var(--far-k))");
    expect(decl(materialFar, "right")).toBe("calc(12px * var(--far-k))");
    expect(decl(materialFar, "top")).toBe("calc(14px * var(--far-k))");
    expect(decl(materialFar, "bottom")).toBe("calc(10px * var(--far-k))");
    const title = `${prefix} .bear-lesson-far-title`;
    expect(decl(title, "font-family")).toBe("var(--font-ui)");
    expect(decl(title, "font-size")).toContain("var(--far-k)");
    expect(decl(title, "font-weight")).toBe("600");
    expect(decl(title, "-webkit-line-clamp")).toBe("3");
    expect(decl(title, "overflow")).toBe("hidden");
    expect(decl(title, "word-break")).toBe("normal");
    expect(decl(title, "overflow-wrap")).toBe("break-word");
    expect(decl(title, "hyphens")).toBe("none");
    const materialTitle = `${prefix} .bear-mat-far-title`;
    expect(decl(materialTitle, "font-family")).toBe("var(--font-ui)");
    expect(decl(materialTitle, "word-break")).toBe("normal");
    expect(decl(materialTitle, "overflow-wrap")).toBe("break-word");
    expect(decl(materialTitle, "hyphens")).toBe("none");
    expect(decl(`${prefix} .bear-lesson-far-title[data-small]`, "font-size")).toBe(
      "calc(var(--fs-1b) * var(--far-k))",
    );
    expect(decl(`${prefix} .bear-mat-far-title[data-small]`, "font-size")).toBe(
      "calc(var(--fs-1b) * var(--far-k))",
    );
    const summary = `${prefix} .bear-lesson-far-summary`;
    expect(decl(summary, "font-family")).toBe("var(--font-ui)");
    expect(decl(summary, "font-size")).toBe("calc(var(--fs-1) * var(--far-k))");
    expect(decl(summary, "line-height")).toBe("calc(var(--fs-1) * 1.5 * var(--far-k))");
    expect(decl(summary, "color")).toBe("var(--soft)");
    expect(decl(summary, "overflow")).toBe("hidden");
    expect(decl(summary, "display")).toBe("-webkit-box");
    expect(decl(summary, "-webkit-box-orient")).toBe("vertical");
    expect(ruleBody(summary)).not.toContain("mask-image");
    const materialMeta = `${prefix} .bear-mat-far-meta`;
    expect(decl(materialMeta, "font-size")).toBe("calc(var(--fs-1) * var(--far-k))");
    expect(decl(materialMeta, "color")).toBe("var(--soft)");
    expect(decl(materialMeta, "text-overflow")).toBe("ellipsis");
    const note = `${prefix} .bear-note-far`;
    expect(decl(note, "font-size")).toBe("calc(var(--fs-1b) * var(--far-k))");
    expect(decl(note, "text-overflow")).toBe("ellipsis");
  });

  it("hides the summary at tiny far scales", () => {
    const tiny = '[data-skin="bear"] .bear-canvas[data-canvas-mode="page"][data-far][data-far-tiny]';
    expect(decl(`${tiny} .bear-lesson-far-summary`, "display")).toBe("none");
    expect(decl(`${tiny} .bear-mat-far-meta`, "display")).toBe("none");
  });

  it("lets page pill notes grow wider and taller in far view using far-k within 480 by 112", () => {
    const pill = `${prefix} .bear-node[data-kind="note"][data-shape="pill"]`;
    expect(decl(pill, "width")).toBe("max-content");
    expect(decl(pill, "max-width")).toBe("480px");
    expect(decl(pill, "height")).toBe("calc(18px * var(--far-k))");
    expect(decl(pill, "max-height")).toBe("112px");
    expect(decl(pill, "font-size")).toBe("calc(var(--fs-1b) * var(--far-k))");
    expect(decl(pill, "line-height")).toBe("calc(var(--lh-1b) * var(--far-k))");
    expect(decl(pill, "white-space")).toBe("nowrap");
    const farText = `${pill} .bear-note-far`;
    expect(decl(farText, "position")).toBe("static");
    expect(decl(farText, "text-overflow")).toBe("ellipsis");
    expect(decl(farText, "white-space")).toBe("nowrap");
  });

  it("draws continuous 1px screen borders, 2px selection and a solid card background in far", () => {
    const card = `${prefix} .bear-node`;
    expect(decl(card, "border-color")).toBe("transparent");
    expect(decl(card, "background")).toBe("var(--pane-2)");
    expect(decl(card, "box-shadow")).toBe("0 0 0 calc(1px * var(--far-k)) var(--rule)");
    expect(decl(card, "cursor")).toBe("pointer");
    const selected = `${prefix} .bear-node[data-selected]`;
    expect(decl(selected, "outline")).toBe("none");
    expect(decl(selected, "box-shadow")).toBe("0 0 0 calc(2px * var(--far-k)) var(--accent-9)");
    expect(decl(`${prefix} .bear-canvas-edge`, "stroke-width")).toBe("calc(1.5px * var(--far-k))");
    expect(decl(`${prefix} .bear-canvas-handle`, "display")).toBe("none");
    expect(decl(prefix, "background-image")).toBe("none");
  });

  it("gives lesson cards a 3px screen top bar colored by tone or user color", () => {
    const bar = '[data-skin="bear"] .bear-node[data-kind="card"]::before';
    expect(decl(bar, "height")).toBe("3px");
    expect(decl(bar, "left")).toBe("0");
    expect(decl(bar, "right")).toBe("0");
    expect(decl(bar, "top")).toBe("0");
    expect(decl(bar, "background")).toBe("var(--nc, var(--tone, transparent))");
    const card = '[data-skin="bear"] .bear-canvas[data-canvas-mode="page"] .bear-node[data-kind="card"]';
    expect(decl(card, "overflow")).toBe("hidden");
    const farBar = `${prefix} .bear-node[data-kind="card"]::before`;
    expect(decl(farBar, "height")).toBe("calc(3px * var(--far-k))");
    for (const tone of [1, 2, 3, 4]) {
      expect(CSS).toContain(`.bear-node[data-tone="${tone}"]`);
      expect(CSS).toContain(`.bear-mat-sec-dot[data-tone="${tone}"]`);
      expect(CSS).toContain(`--tone: var(--series-${tone})`);
    }
    expect(CSS).not.toContain('[data-kind="card"]:not([data-color])::before');
    const dot = '[data-skin="bear"] .bear-mat-sec-dot';
    expect(decl(dot, "background")).toBe("var(--tone, var(--series-1))");
    expect(decl(dot, "border-radius")).toBe("50%");
  });
});

describe("canvas page stack and tidy visual rules", () => {
  it("only programmatic moves transition with dur-3 and ease-em; capsule stays above the card corner", () => {
    const moving = '[data-skin="bear"] .bear-canvas[data-canvas-mode="page"] .bear-canvas-slot.is-moving';
    const body = ruleBody(moving);
    expect(body).toContain("transition");
    expect(body).toContain("var(--dur-3)");
    expect(body).toContain("var(--ease-em)");
    expect(ruleBody('[data-skin="bear"] .bear-canvas-slot')).not.toContain("transition");
    const cap = '[data-skin="bear"] .bear-canvas-stack-cap';
    expect(decl(cap, "position")).toBe("absolute");
    expect(decl(cap, "top")).toBe("-28px");
    expect(decl(cap, "right")).toBe("0");
    expect(decl(cap, "background")).toBe("var(--card)");
    expect(decl(cap, "border-color")).toBe("var(--rule)");
    expect(decl(cap, "color")).toBe("var(--ink)");
    expect(decl(cap, "font-size")).toBe("var(--fs-1)");
    expect(decl(cap, "font-weight")).toBe("600");
    expect(ruleBody('[data-skin="bear"] button.bear-canvas-stack-cap:not(:disabled):hover')).toContain("var(--accent");
  });
});

describe("canvas page ask, answer, grade and back rules", () => {
  it("puts the ask box centered at the bottom and keeps the toast above it", () => {
    const ask = '[data-skin="bear"] .bear-canvas-ask';
    expect(decl(ask, "left")).toBe("50%");
    expect(decl(ask, "bottom")).toBe("var(--sp-4)");
    expect(decl(ask, "width")).toBe("min(620px, calc(100% - 32px))");
    expect(decl('[data-skin="bear"] .bear-canvas-toast', "bottom")).toBe(
      "calc(var(--sp-7) * 2 + var(--sp-5))",
    );
    expect(decl('[data-skin="bear"] .bear-canvas-ask-input', "max-height")).toBe(
      "calc(var(--lh-2r) * 5)",
    );
  });

  it("colors grade verdicts with done, warn-text and soft, never red", () => {
    expect(
      decl('[data-skin="bear"] .bear-grade-result[data-verdict="right"] .bear-grade-verdict', "color"),
    ).toBe("var(--done)");
    expect(
      decl('[data-skin="bear"] .bear-grade-result[data-verdict="partial"] .bear-grade-verdict', "color"),
    ).toBe("var(--warn-text)");
    expect(
      decl('[data-skin="bear"] .bear-grade-result[data-verdict="wrong"] .bear-grade-verdict', "color"),
    ).toBe("var(--soft)");
    expect(CSS).not.toContain("bear-grade-verdict { color:var(--danger)");
  });

  it("clamps answer question to two lines and quote to one line", () => {
    const quote = ruleBody('[data-skin="bear"] .bear-answer-quote');
    expect(quote).toContain("white-space: nowrap");
    expect(quote).toContain("text-overflow: ellipsis");
    const question = ruleBody('[data-skin="bear"] .bear-answer-question');
    expect(question).toContain("-webkit-line-clamp: 2");
    expect(question).toContain("overflow: hidden");
  });

  it("positions the back button top center and drops it below the top bar on narrow windows", () => {
    const back = '[data-skin="bear"] .bear-canvas-back';
    expect(decl(back, "left")).toBe("50%");
    expect(decl(back, "top")).toBe("var(--sp-3)");
    expect(CSS).toContain("@media (max-width: 820px)");
    expect(CSS).toContain("[data-skin=\"bear\"] .bear-canvas-back { top: 52px; }");
    expect(CSS).not.toContain(".bear-canvas-back[data-drop]");
  });

  it("shows the answer far mark and hides near answer content in far", () => {
    const prefix = '[data-skin="bear"] .bear-canvas[data-canvas-mode="page"][data-far]';
    expect(decl(`${prefix} .bear-answer-far-mark`, "font-size")).toBe("calc(var(--fs-1) * var(--far-k))");
    for (const selector of [
      `${prefix} .bear-node[data-kind="answer"] .bear-node-head`,
      `${prefix} .bear-node[data-kind="answer"] .bear-answer-question`,
      `${prefix} .bear-node[data-kind="answer"] .bear-answer-title`,
      `${prefix} .bear-node[data-kind="answer"] .bear-answer-paras`,
    ]) {
      expect(CSS).toContain(selector);
    }
    expect(CSS).toContain(".bear-answer-paras {\n  visibility: hidden;\n}");
  });
});

describe("canvas page ai link visual rules", () => {
  it("draws ai edges at 2px with their nc color and keeps user labels unchanged", () => {
    const ai = '[data-skin="bear"] .bear-canvas[data-canvas-mode="page"] .bear-canvas-edge[data-ai]';
    expect(decl(ai, "stroke-width")).toBe("2");
    expect(CSS).toContain("bear-canvas-edge[data-ai]");
    expect(CSS).not.toContain(".bear-canvas-edge-label[data-ai]");
  });

  it("styles ai labels as clickable pills with nc border, tinted background and hover", () => {
    const tag = '[data-skin="bear"] .bear-canvas-ai-tag';
    expect(decl(tag, "pointer-events")).toBe("auto");
    expect(decl(tag, "border-radius")).toBe("var(--r-pill)");
    expect(decl(tag, "border")).toBe("1px solid var(--nc)");
    expect(decl(tag, "background")).toBe("color-mix(in srgb, var(--nc) 14%, var(--pane))");
    expect(decl(tag, "color")).toBe("var(--ink)");
    expect(decl(tag, "padding")).toBe("2px 10px");
    const hover = '[data-skin="bear"] button.bear-canvas-ai-tag:not(:disabled):hover';
    expect(decl(hover, "background")).toBe("color-mix(in srgb, var(--nc) 24%, var(--pane))");
    expect(decl(tag, "font-size")).toBe("var(--fs-1)");
    expect(decl(tag, "line-height")).toBe("var(--lh-1)");
  });

  it("scales ai labels with far-k and hides them at tiny far scales", () => {
    const prefix = '[data-skin="bear"] .bear-canvas[data-canvas-mode="page"][data-far]';
    const tag = `${prefix} .bear-canvas-ai-tag`;
    expect(decl(tag, "font-size")).toBe("calc(var(--fs-1) * var(--far-k))");
    expect(decl(tag, "line-height")).toBe("calc(var(--lh-1) * var(--far-k))");
    expect(decl(tag, "padding")).toBe("calc(2px * var(--far-k)) calc(10px * var(--far-k))");
    expect(decl(tag, "border-width")).toBe("calc(1px * var(--far-k))");
    const tiny = '[data-skin="bear"] .bear-canvas[data-canvas-mode="page"][data-far][data-far-tiny]';
    expect(decl(`${tiny} .bear-canvas-ai-tag`, "display")).toBe("none");
  });

  it("puts ai labels above all cards only in far view", () => {
    const prefix = '[data-skin="bear"] .bear-canvas[data-canvas-mode="page"][data-far]';
    expect(Number(decl(`${prefix} .bear-canvas-ai-tag`, "z-index"))).toBeGreaterThan(2000);
    expect(decl('[data-skin="bear"] .bear-canvas-ai-tag', "z-index")).toBeNull();
  });

  it("styles the card link badge on the right with a purple star and ellipsis", () => {
    const badge = '[data-skin="bear"] .bear-card-link';
    expect(decl(badge, "margin-left")).toBe("auto");
    expect(decl(badge, "max-width")).toBe("60%");
    expect(decl(badge, "font-size")).toBe("var(--fs-1)");
    expect(decl(badge, "line-height")).toBe("var(--lh-1)");
    expect(decl(badge, "color")).toBe("var(--ink)");
    expect(decl('[data-skin="bear"] .bear-card-link-star', "color")).toBe("var(--canvas-6)");
    expect(decl('[data-skin="bear"] .bear-card-link-text', "text-overflow")).toBe("ellipsis");
    expect(decl('[data-skin="bear"] .bear-card-link-text', "overflow")).toBe("hidden");
  });

  it("styles the why card 320px wide with a 600 14px title and 14px markdown body", () => {
    const card = '[data-skin="bear"] .bear-canvas-why';
    expect(decl(card, "width")).toBe("320px");
    const head = '[data-skin="bear"] .bear-canvas-why-head';
    expect(decl(head, "font-size")).toBe("var(--fs-2)");
    expect(decl(head, "font-weight")).toBe("600");
    const body = '[data-skin="bear"] .bear-canvas-why-body';
    expect(decl(body, "font-size")).toBe("var(--fs-2)");
    expect(ruleBody('[data-skin="bear"] .bear-canvas-why-actions')).toContain("display: flex");
  });

  it("lets the go button shrink with ellipsis inside intact brackets and keeps remove fixed", () => {
    const go = '[data-skin="bear"] .bear-canvas-why-actions .bear-btn-secondary';
    expect(decl(go, "min-width")).toBe("0");
    expect(decl(go, "overflow")).toBe("hidden");
    expect(decl(go, "text-overflow")).toBe("ellipsis");
    const title = '[data-skin="bear"] .bear-canvas-why-go-title';
    expect(decl(title, "min-width")).toBe("0");
    expect(decl(title, "overflow")).toBe("hidden");
    expect(decl(title, "text-overflow")).toBe("ellipsis");
    expect(decl(title, "white-space")).toBe("nowrap");
    for (const part of [
      '[data-skin="bear"] .bear-canvas-why-go-prefix',
      '[data-skin="bear"] .bear-canvas-why-go-suffix',
    ]) {
      expect(decl(part, "flex")).toBe("none");
    }
    const remove = '[data-skin="bear"] .bear-canvas-why-actions .bear-btn-ghost';
    expect(decl(remove, "flex")).toBe("none");
    expect(decl(remove, "white-space")).toBe("nowrap");
  });

  it("fades a fresh ai line, label and card badge once with dur-3", () => {
    expect(CSS).toContain("animation: bear-fade var(--dur-3) var(--ease-out) both");
    expect(CSS).toContain('[data-fresh]');
  });
});

describe("canvas page edge spotlight rules", () => {
  const page = '[data-skin="bear"] .bear-canvas[data-canvas-mode="page"]';
  const far = `${page}[data-far]`;

  it("fades slots, edges and tags on focus while keeping endpoints and the focused tag clear", () => {
    for (const target of [
      `${page} .bear-canvas-slot`,
      `${page} .bear-canvas-edge`,
      `${page} .bear-canvas-edge-tag`,
    ]) {
      expect(decl(target, "transition")).toBe("opacity var(--dur-2) var(--ease-out)");
    }
    expect(decl(`${page}[data-edge-focus] .bear-canvas-slot:not([data-edge-end])`, "opacity")).toBe("0.25");
    expect(decl(`${page}[data-edge-focus] .bear-canvas-edge:not([data-kind="preview"])`, "opacity")).toBe("0.25");
    expect(decl(`${page}[data-edge-focus] .bear-canvas-edge-tag:not([data-edge-on])`, "opacity")).toBe("0.25");
    expect(decl(`${page} .bear-canvas-edge-tag`, "pointer-events")).toBe("auto");
  });

  it("puts the spotlight above cards, lets the tag float above it, and scales line, dot and hit", () => {
    const spot = `${page} .bear-canvas-spot`;
    expect(decl(spot, "position")).toBe("absolute");
    expect(decl(spot, "left")).toBe("0");
    expect(decl(spot, "top")).toBe("0");
    expect(decl(spot, "z-index")).toBe("2147483646");
    expect(decl(spot, "pointer-events")).toBe("none");
    expect(decl(`${page} .bear-canvas-edge-tag[data-edge-on]`, "z-index")).toBe("2147483647");
    const line = `${page} .bear-canvas-spot-line`;
    expect(decl(line, "fill")).toBe("none");
    expect(decl(line, "stroke")).toBe("var(--nc, var(--accent-9))");
    expect(decl(line, "stroke-width")).toBe("3");
    expect(decl(line, "stroke-linecap")).toBe("round");
    const dot = `${page} .bear-canvas-spot-dot`;
    expect(decl(dot, "stroke")).toBe("var(--nc, var(--accent-9))");
    expect(decl(dot, "stroke-width")).toBe("9");
    expect(decl(dot, "stroke-linecap")).toBe("round");
    expect(decl(dot, "stroke-dasharray")).toBe("0 200");
    expect(decl(`${far} .bear-canvas-spot-line`, "stroke-width")).toBe("calc(3px * var(--far-k))");
    expect(decl(`${far} .bear-canvas-spot-dot`, "stroke-width")).toBe("calc(9px * var(--far-k))");
    expect(decl(`${far} .bear-canvas-edge-hit`, "stroke-width")).toBe("calc(12px * var(--far-k))");
  });

  it("animates the line, dot and destination ring only without reduced motion and hides the dot in reduce", () => {
    expect(CSS).toContain("@keyframes bear-dash");
    const line = `${page} .bear-canvas-spot-line`;
    const dot = `${page} .bear-canvas-spot-dot`;
    const ring = `${page} .bear-canvas-slot[data-edge-end="to"]::after`;
    expect(decl(ring, "opacity")).toBe("0");
    expect(decl(ring, "box-shadow")).toContain("var(--nc, var(--accent-9))");
    expect(decl(ring, "box-shadow")).toContain("35%");
    expect(decl(ring, "box-shadow")).toContain("5px");
    expect(decl(`${far} .bear-canvas-slot[data-edge-end="to"]::after`, "box-shadow")).toContain(
      "calc(5px * var(--far-k))",
    );
    expect(CSS).toContain("stroke-dasharray: 100 200");
    expect(CSS).toContain("--dash-from: 100");
    expect(CSS).toContain("--dash-to: 0");
    expect(CSS).toContain("animation: bear-dash 500ms var(--ease-out) both");
    expect(CSS).toContain("--dash-from: 0");
    expect(CSS).toContain("--dash-to: -100");
    expect(CSS).toContain("animation: bear-dash 2.4s linear 500ms infinite both");
    expect(CSS).toContain("animation: bear-fade 900ms var(--ease-out) 450ms reverse forwards");
    expect(ruleBody(line)).not.toContain("stroke-dasharray");
    expect(CSS).toContain(`${dot} { display: none; }`);
  });
});

describe("canvas page find rules", () => {
  it("styles the find card with a dashed canvas-6 border and compact layout", () => {
    const card = '[data-skin="bear"] .bear-find';
    expect(decl(card, "border")).toContain("dashed");
    expect(decl(card, "border-color")).toBe("var(--canvas-6)");
    const head = '[data-skin="bear"] .bear-find-head';
    expect(ruleBody(head)).toContain("cursor: grab");
    const title = '[data-skin="bear"] .bear-find-title';
    expect(decl(title, "font-size")).toBe("var(--fs-1b)");
    expect(decl(title, "line-height")).toBe("var(--lh-1b)");
    expect(decl(title, "color")).toBe("var(--ink)");
    expect(decl('[data-skin="bear"] .bear-find-star', "color")).toBe("var(--canvas-6)");
    expect(decl('[data-skin="bear"] a.bear-find-item-title:hover', "color")).toBe("var(--accent-11)");
    const sub = '[data-skin="bear"] .bear-find-sub';
    expect(decl(sub, "overflow")).toBe("hidden");
    expect(decl(sub, "text-overflow")).toBe("ellipsis");
    expect(decl(sub, "white-space")).toBe("nowrap");
  });

  it("keeps the find list scrollable inside the card and above cards but below spotlight", () => {
    const slot = '[data-skin="bear"] .bear-find-slot';
    expect(Number(decl(slot, "z-index"))).toBeGreaterThan(2000);
    expect(Number(decl(slot, "z-index"))).toBeLessThan(2147483646);
    const card = '[data-skin="bear"] .bear-find';
    expect(decl(card, "overflow")).toBe("hidden");
    const body = '[data-skin="bear"] .bear-find-body';
    expect(decl(body, "min-height")).toBe("0");
    const list = '[data-skin="bear"] .bear-find-list';
    expect(decl(list, "overflow-y")).toBe("auto");
    expect(decl(list, "min-height")).toBe("0");
    expect(ruleBody('[data-skin="bear"] .bear-find-head')).toContain("flex:none");
    expect(ruleBody('[data-skin="bear"] .bear-find-actions')).toContain("flex:none");
    expect(decl('[data-skin="bear"] .bear-find-meta-part', "white-space")).toBe("pre");
  });

  it("shows only the far count with --far-k in far view", () => {
    const prefix = '[data-skin="bear"] .bear-canvas[data-canvas-mode="page"][data-far]';
    const far = `${prefix} .bear-find-far`;
    expect(decl(far, "font-size")).toBe("calc(var(--fs-1b) * var(--far-k))");
    expect(decl(far, "line-height")).toBe("calc(var(--lh-1b) * var(--far-k))");
    expect(decl('[data-skin="bear"] .bear-find-far', "color")).toBe("var(--ink)");
    const sk = '[data-skin="bear"] .bear-find-sk';
    expect(ruleBody(sk)).toContain("margin:0");
    expect(ruleBody('[data-skin="bear"] .bear-node-sk')).toContain("bear-shimmer");
  });
});

describe("canvas page plugin menu rules", () => {
  it("panel is 340 wide, bounded by available height and scrolls inside", () => {
    const panel = '[data-skin="bear"] .bear-plugins';
    expect(decl(panel, "width")).toBe("340px");
    expect(decl(panel, "max-height")).toContain("--radix-popover-content-available-height");
    expect(decl(panel, "overflow-y")).toBe("auto");
  });

  it("uses scale variables, 44px rows and hairline separators", () => {
    const title = '[data-skin="bear"] .bear-plugins-title';
    expect(decl(title, "font-size")).toBe("var(--fs-2)");
    expect(decl(title, "line-height")).toBe("var(--lh-2)");
    expect(decl(title, "font-weight")).toBe("600");
    const sub = '[data-skin="bear"] .bear-plugins-sub';
    expect(decl(sub, "font-size")).toBe("var(--fs-1)");
    expect(decl(sub, "line-height")).toBe("var(--lh-1)");
    expect(decl(sub, "color")).toBe("var(--soft)");
    const row = '[data-skin="bear"] .bear-plugins-row';
    expect(decl(row, "min-height")).toBe("44px");
    expect(decl(row, "border-top")).toBe("1px solid var(--hairline)");
    const name = '[data-skin="bear"] .bear-plugins-row-name';
    expect(decl(name, "font-size")).toBe("var(--fs-1b)");
    expect(decl(name, "line-height")).toBe("var(--lh-1b)");
    expect(decl(name, "font-weight")).toBe("600");
    const desc = '[data-skin="bear"] .bear-plugins-row-desc';
    expect(decl(desc, "font-size")).toBe("var(--fs-1)");
    expect(decl(desc, "line-height")).toBe("var(--lh-1)");
    expect(decl(desc, "color")).toBe("var(--soft)");
    const foot = '[data-skin="bear"] .bear-plugins-foot';
    expect(decl(foot, "border-top")).toBe("1px solid var(--hairline)");
  });
});
