// @vitest-environment node
/**
 * Guard: the sidebar grid must fill the window height. `.bear-app` is a grid, and
 * without an explicit `grid-template-rows` its only row is `auto`, so `.bear-root`'s
 * `height:100%` no longer resolves and the whole page grows to content height — the
 * control panel composer ends up below the viewport.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const CSS = readFileSync(join(fileURLToPath(new URL(".", import.meta.url)), "skin.css"), "utf8");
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

  it("makes the toggle a 28px target", () => {
    const toggle = rule(`${PREFIX}.bear-side-toggle`).replace(/\s+/g, " ");
    expect(toggle).toContain("width:28px");
    expect(toggle).toContain("height:28px");
    expect(toggle).toContain("font-size:18px");
    expect(toggle).toContain("line-height:28px");
    expect(toggle).toContain("display:inline-flex");
    expect(toggle).toContain("align-items:center");
    expect(toggle).toContain("justify-content:center");
    expect(toggle).not.toContain("margin-left:auto");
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
    expect(chrome).toContain("left:224px");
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

  it("focuses the folder name input with an accent ring", () => {
    expect(rule(`${PREFIX}.bear-side-folder-input:focus`).replace(/\s+/g, " ")).toContain(
      "box-shadow:0 0 0 2px var(--accent-4)",
    );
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
    expect(flat).toContain(`${PREFIX}.bear-app:has(.bear-study-slot > .bear-study) { grid-template-columns:248px minmax(0,1fr) 420px; }`);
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

  it("drops the markdown ### prefix and heading margins inside the today card", () => {
    const flat = CSS.replace(/\s+/g, " ");
    expect(flat).toContain(`${PREFIX}.bear-body .bear-today-card h2::before,`);
    expect(flat).toMatch(/\.bear-body \.bear-today-card h4::before \{ content:none; \}/);
    expect(flat).toContain(`${PREFIX}.bear-body .bear-today-card h2,`);
    expect(flat).toMatch(/\.bear-body \.bear-today-card h4 \{ margin:0; \}/);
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
    expect(body).toContain("font-size: 12px");
    expect(body).toContain("line-height: 16px");
    expect(body).toContain("padding: 0 6px");
    expect(body).toContain("border-radius: 999px");
    expect(body).toContain("color: var(--accent-11)");
    expect(body).toContain("background: var(--accent-3)");
  });
});
