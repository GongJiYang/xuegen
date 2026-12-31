// @vitest-environment node
/**
 * Guard: the sidebar grid must fill the window height. `.bear-app` is a grid, and
 * without an explicit `grid-template-rows` its only row is `auto`, so `.bear-root`'s
 * `height:100%` no longer resolves and the whole page grows to content height — the
 * control panel composer ends up below the viewport.
 */
import { describe, expect, it } from "vitest";
import { readBearCss } from "./read-bear-css.js";

const CSS = readBearCss();
const PREFIX = '[data-skin="bear"] ';

function rule(selector: string): string {
  // Anchor at a line start so a prefixed (e.g. `:root[...]`) rule containing the
  // same suffix is never mistaken for the bare selector.
  const head = `\n${selector} {`;
  const start = CSS.indexOf(head);
  expect(start, `no rule found for ${head}`).toBeGreaterThan(-1);
  const bodyStart = start + head.length;
  const end = CSS.indexOf("}", bodyStart);
  expect(end, `rule ${head} has no closing brace`).toBeGreaterThan(-1);
  return CSS.slice(bodyStart, end);
}

describe("bear sidebar layout in CSS", () => {
  it("pins the grid to one viewport-height row", () => {
    const body = rule(`${PREFIX}.bear-app`);
    expect(body.replace(/\s+/g, " ")).toContain("grid-template-rows:minmax(0,1fr)");
    expect(body.replace(/\s+/g, " ")).toContain("height:100%");
  });

  it("lets .bear-root shrink inside the grid", () => {
    const body = rule(`${PREFIX}.bear-app > .bear-root`);
    expect(body.replace(/\s+/g, " ")).toContain("min-height:0");
  });

  it("enlarges the sidebar logo and its collapsed column", () => {
    expect(rule(`${PREFIX}.bear-side-logo`).replace(/\s+/g, " ")).toContain("height:56px");
    expect(rule(`${PREFIX}.bear-side[data-collapsed] .bear-side-logo`).replace(/\s+/g, " ")).toContain("height:44px");
    expect(rule(`${PREFIX}.bear-app[data-side="collapsed"]`).replace(/\s+/g, " ")).toContain("grid-template-columns:52px minmax(0,1fr) 0");
  });

  it("opens the first column to 308 with a 52 rail and a 248 panel", () => {
    expect(rule(`${PREFIX}.bear-app`).replace(/\s+/g, " ")).toContain("grid-template-columns:308px minmax(0,1fr) 0");
    const rail = rule(`${PREFIX}.bear-side-rail`).replace(/\s+/g, " ");
    expect(rail).toContain("width:52px");
    const panel = rule(`${PREFIX}.bear-side-panel`).replace(/\s+/g, " ");
    expect(panel).toContain("width:248px");
    const item = rule(`${PREFIX}.bear-side-rail .bear-side-item`).replace(/\s+/g, " ");
    expect(item).toContain("width:36px");
    expect(item).toContain("height:36px");
    expect(item).toContain("border-radius:var(--r-2)");
  });

  it("makes the toggle a 28px icon target", () => {
    const toggle = rule(`${PREFIX}.bear-side-toggle`).replace(/\s+/g, " ");
    expect(toggle).toContain("display:inline-flex");
    expect(toggle).toContain("align-items:center");
    expect(toggle).toContain("justify-content:center");
    expect(toggle).not.toContain("margin-left:auto");
    expect(toggle).not.toContain("height:");
    const icon = rule(`${PREFIX}.bear-btn-icon`).replace(/\s+/g, " ");
    expect(icon).toContain("width:28px");
    expect(icon).toContain("border-radius:50%");
  });

  it("targets inset mode with a compound selector on <html>, never a descendant", () => {
    expect(CSS).not.toMatch(/\[data-titlebar="inset"\]\s+\[data-skin/);
    expect(CSS).not.toMatch(/:root\[data-titlebar/);
  });

  it("reserves a draggable 40px title band in inset mode", () => {
    const inset = '[data-skin="bear"][data-titlebar="inset"] ';
    expect(rule(`${inset}.bear-app`).replace(/\s+/g, " ")).toContain("padding-top:40px");

    const before = rule(`${inset}.bear-app::before`).replace(/\s+/g, " ");
    expect(before).toContain("height:40px");
    expect(before).toContain("position:fixed");
    expect(before).toContain("-webkit-app-region:drag");

    const chrome = rule(`${inset}.bear-side-chrome`).replace(/\s+/g, " ");
    expect(chrome).toContain("position:fixed");
    expect(chrome).toContain("top:6px");
    expect(chrome).toContain("left:284px");
    expect(chrome).toContain("-webkit-app-region:no-drag");
    expect(rule(`${inset}.bear-side[data-collapsed] .bear-side-chrome`).replace(/\s+/g, " ")).toContain(
      "left:80px",
    );

    const controls = rule(`${inset}.bear-app button, ${inset}.bear-app input, ${inset}.bear-app a`).replace(
      /\s+/g,
      " ",
    );
    expect(controls).toContain("-webkit-app-region:no-drag");
  });

  it("lays out the side chrome as a normal column outside inset mode", () => {
    const chrome = rule(`${PREFIX}.bear-side-chrome`).replace(/\s+/g, " ");
    expect(chrome).toContain("display:flex");
    expect(chrome).toContain("gap:2px");
    expect(rule(`${PREFIX}.bear-side[data-collapsed] .bear-side-chrome`).replace(/\s+/g, " ")).toContain(
      "flex-direction:column",
    );
  });

  it("focuses the folder name input with the shared accent ring", () => {
    expect(CSS).toContain('[data-skin="bear"] .bear-input:focus');
    expect(CSS).toContain("outline:2px solid var(--accent-4)");
    expect(CSS).toContain("border-color:var(--accent-9)");
    expect(rule(`${PREFIX}.bear-side-search:focus`).replace(/\s+/g, " ")).toContain(
      "box-shadow:0 0 0 2px var(--accent-4)",
    );
  });

  it("keeps the cycle and foot from being squeezed by a long folder list", () => {
    expect(rule(`${PREFIX}.bear-side-cycle`).replace(/\s+/g, " ")).toContain("flex:none");
    expect(rule(`${PREFIX}.bear-side-foot`).replace(/\s+/g, " ")).toContain("flex:none");
  });

  it("separates the cycle row from the scrolling list with a hairline", () => {
    const body = rule(`${PREFIX}.bear-side-cycle`).replace(/\s+/g, " ");
    expect(body).toContain("flex:none");
    expect(body).toContain("border-top:1px solid var(--hairline)");
    expect(body).toContain("padding-top:var(--sp-2)");
    expect(body).toContain("margin-top:var(--sp-1)");
  });

  it("fades the bottom edge only when the list can still scroll", () => {
    expect(rule(`${PREFIX}.bear-side-main`).replace(/\s+/g, " ")).not.toContain("mask-image");
    expect(rule(`${PREFIX}.bear-side-main[data-more]`).replace(/\s+/g, " ")).toContain(
      "mask-image:linear-gradient(to bottom, #000 calc(100% - 16px), transparent)",
    );
  });

  it("never shrinks the scrolling sidebar's children", () => {
    expect(rule(`${PREFIX}.bear-side-main > *`).replace(/\s+/g, " ")).toContain("flex-shrink: 0");
  });

  it("gives the card panel heading a gap before its action", () => {
    const body = rule(`${PREFIX}.bear-cards .bear-section`).replace(/\s+/g, " ");
    expect(body).toContain("display:flex");
    expect(body).toContain("gap:var(--sp-3)");
  });

  it("separates the shelf progress sub-heading from the block above", () => {
    const body = rule(`${PREFIX}.bear-page-sub`).replace(/\s+/g, " ");
    expect(body).toContain("border-top:1px solid var(--hairline)");
  });

  it("only reserves the thread's study margin when the panel is actually in the thread", () => {
    const body = rule(`${PREFIX}.bear-thread-wrap:has(> .bear-study) .bear-pane`).replace(/\s+/g, " ");
    expect(body).toContain("margin-right:432px");
    const flat = CSS.replace(/\s+/g, " ");
    expect(flat).not.toContain(`${PREFIX}.bear-thread-wrap.has-study .bear-pane { margin-right:432px; }`);
  });

  it("collapses the study column to 0 when the panel is folded", () => {
    const flat = CSS.replace(/\s+/g, " ");
    expect(flat).not.toContain(`${PREFIX}.bear-app:has(.bear-study-slot > .bear-study-show) {`);
    expect(flat).toContain(`${PREFIX}.bear-app:has(.bear-study-slot:not([hidden]) > .bear-study) { grid-template-columns:308px minmax(0,1fr) 420px; }`);
  });

  it("every study-width grid rule excludes a hidden study slot", () => {
    const rules = [...CSS.matchAll(/([^{}]+)\{([^{}]*)\}/g)];
    let checked = 0;
    for (const [, selector = "", body = ""] of rules) {
      if (!body.includes("grid-template-columns") || !selector.includes(":has(.bear-study-slot")) continue;
      checked += 1;
      expect(selector).toContain(":has(.bear-study-slot:not([hidden]) > .bear-study)");
      expect(selector).not.toMatch(/:has\(\.bear-study-slot > \.bear-study\)/);
    }
    expect(checked).toBeGreaterThanOrEqual(5);
    const visibleSelector = ":has(.bear-study-slot:not([hidden]) > .bear-study)";
    expect(CSS.split(visibleSelector)).toHaveLength(9);
    expect(CSS).not.toContain(":has(.bear-study-slot > .bear-study)");
  });

  it("hides the session-list caret on full pages", () => {
    expect(rule(`${PREFIX}.bear-app[data-page] .bear-title-caret`).replace(/\s+/g, " ")).toContain("display:none");
  });

  it("resets the today card inside the transcript to panel type", () => {
    const body = rule(`${PREFIX}.bear-body .bear-today-card`).replace(/\s+/g, " ");
    expect(body).toContain("font-family:var(--font-ui)");
    expect(body).toContain("font-size:var(--fs-2)");
    expect(body).toContain("line-height:var(--lh-2)");
  });

  it("keeps body heading margins out of the today card", () => {
    const flat = CSS.replace(/\s+/g, " ");
    expect(flat).not.toContain(`${PREFIX}.bear-body .bear-today-card h2::before`);
    expect(flat).toContain(`${PREFIX}.bear-body .bear-today-card h2,`);
    expect(flat).toMatch(/\.bear-body \.bear-today-card h4 \{ margin:0; \}/);
  });
});


function mediaBlock(query: string): string {
  const head = `@media (${query}) {`;
  const start = CSS.indexOf(head);
  expect(start, `no media block ${head}`).toBeGreaterThan(-1);
  let depth = 0;
  for (let i = start + head.length - 1; i < CSS.length; i += 1) {
    const ch = CSS[i];
    if (ch === "{") depth += 1;
    else if (ch === "}") {
      depth -= 1;
      if (depth === 0) return CSS.slice(start, i + 1);
    }
  }
  throw new Error(`unclosed media block ${head}`);
}

function mediaRule(query: string, selector: string): string {
  const block = mediaBlock(query);
  const head = `\n  ${selector} {`;
  const start = block.indexOf(head);
  expect(start, `no rule ${selector} in @media ${query}`).toBeGreaterThan(-1);
  const bodyStart = start + head.length;
  const end = block.indexOf("}", bodyStart);
  expect(end, `rule ${selector} has no closing brace`).toBeGreaterThan(-1);
  return block.slice(bodyStart, end);
}

describe("bear sidebar narrow floating layout (#621)", () => {
  it("floats the open sidebar 320 wide with wide-layout content and edge insets below 1400", () => {
    const body = mediaRule("max-width:1399px", '[data-skin="bear"] .bear-app[data-side="open"] > .bear-side')
      .replace(/\s+/g, " ");
    expect(body).toContain("position:fixed");
    expect(body).toContain("box-sizing:border-box");
    expect(body).toContain("left:0");
    expect(body).toContain("top:0");
    expect(body).toContain("bottom:0");
    expect(body).toContain("width:320px");
    expect(body).toContain("padding-top:22px");
    expect(body).toContain("padding-right:8px");
    expect(body).toContain("padding-bottom:22px");
    expect(body).toContain("padding-left:20px");
    expect(body).toContain("background:var(--shell-bg)");
    expect(body).toContain("box-shadow:var(--shadow-3)");
    expect(body).toContain("border-right:1px solid var(--rule)");
    expect(body).toContain("z-index:35");
  });

  it("leaves 50px top padding for the inset title bar and keeps the toggle inside the float", () => {
    const inset = mediaRule(
      "max-width:1399px",
      '[data-skin="bear"][data-titlebar="inset"] .bear-app[data-side="open"] > .bear-side',
    ).replace(/\s+/g, " ");
    expect(inset).toContain("top:0");
    expect(inset).toContain("padding-top:50px");
    const chrome = rule('[data-skin="bear"][data-titlebar="inset"] .bear-side-chrome').replace(/\s+/g, " ");
    expect(chrome).toContain("top:6px");
    expect(chrome).toContain("left:284px");
  });

  it("keeps 52px for the first column before 1400 and the study column as before", () => {
    const narrow = mediaBlock("max-width:1399px");
    expect(narrow).toContain(
      '[data-skin="bear"] .bear-app:has(.bear-study-slot:not([hidden]) > .bear-study),',
    );
    expect(narrow).toContain("grid-template-columns:52px minmax(0,1fr) 0");
    expect(mediaBlock("min-width:1100px) and (max-width:1399px")).toContain(
      "grid-template-columns:52px minmax(0,1fr) 360px",
    );
    expect(mediaBlock("max-width:1099px")).toContain("grid-template-columns:52px minmax(0,1fr) 0");
  });

  it("pins the conversation to column 2 and the study slot to column 3 without isolating the root", () => {
    const root = rule(`${PREFIX}.bear-app > .bear-root`).replace(/\s+/g, " ");
    expect(root).toContain("grid-column:2");
    expect(root).not.toContain("isolation");
    const slot = rule(`${PREFIX}.bear-study-slot`).replace(/\s+/g, " ");
    expect(slot).toContain("grid-column:3");
    const world = rule(`${PREFIX}.bear-canvas-world`).replace(/\s+/g, " ");
    expect(world).toMatch(/isolation:\s*isolate/);
  });

  it("keeps the floating sidebar width fixed with no subjects or a very long name", () => {
    const body = mediaRule("max-width:1399px", '[data-skin="bear"] .bear-app[data-side="open"] > .bear-side');
    expect(body).toContain("width:320px");
    expect(rule(`${PREFIX}.bear-side-text`).replace(/\s+/g, " ")).toContain("text-overflow:ellipsis");
    expect(rule(`${PREFIX}.bear-side-text`).replace(/\s+/g, " ")).toContain("overflow:hidden");
  });
});

/**
 * #196 返修：待答与「今天有课」是两种标记。原来的 `.bear-side-dot` 只给「今天
 * 有课」，返修时又加过一条同名规则（7px），两个点长得一样；现在待答用小标签，
 * 点回到唯一的 6px 规则。
 */
describe("bear sidebar 待答标签 (#196)", () => {
  it("「今天有课」的点只有一条规则，仍是 6px", () => {
    expect(CSS.match(/\[data-skin="bear"\] \.bear-side-dot \{/g) ?? []).toHaveLength(1);
    const body = rule(`${PREFIX}.bear-side-dot`).replace(/\s+/g, " ");
    expect(body).toContain("width:6px");
    expect(body).toContain("height:6px");
  });

  it("待答标签是 12px 的小标签，不再是一个点", () => {
    const body = rule(`${PREFIX}.bear-side-ask`).replace(/\s+/g, " ");
    expect(body).toContain("font-size: var(--fs-1)");
    expect(body).toContain("line-height: var(--lh-1)");
    expect(body).toContain("padding: 0 6px");
    expect(body).toContain("border-radius: var(--r-pill)");
    expect(body).toContain("color: var(--accent-11)");
    expect(body).toContain("background: var(--accent-3)");
  });
});
