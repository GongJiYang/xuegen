// @vitest-environment node
/**
 * Guard: the shell and the cards inside it must read as two surfaces. The dark
 * theme used to put #131314 behind #161615 cards, which look identical — the
 * review on #271 asked for a NotebookLM-style contrast (shell #131314, pane
 * #1e1f20) and for the card interiors to stay on --pane so no darker patch
 * reappears inside a card.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const CSS = readFileSync(join(fileURLToPath(new URL(".", import.meta.url)), "skin.css"), "utf8");
const PREFIX = '[data-skin="bear"] ';

function rule(selector: string): string {
  const head = `${selector} {`;
  const start = CSS.indexOf(head);
  expect(start, `no rule found for ${head}`).toBeGreaterThan(-1);
  const bodyStart = start + head.length;
  const end = CSS.indexOf("}", bodyStart);
  expect(end, `rule ${head} has no closing brace`).toBeGreaterThan(-1);
  return CSS.slice(bodyStart, end);
}

function darkBlock(): string {
  const head = "@media (prefers-color-scheme: dark)";
  const start = CSS.indexOf(head);
  expect(start, "no dark theme block").toBeGreaterThan(-1);
  const open = CSS.indexOf("{", start);
  const close = CSS.indexOf("\n  }", open);
  expect(close, "dark theme block has no end").toBeGreaterThan(-1);
  return CSS.slice(open, close);
}

function token(block: string, name: string): string | null {
  const match = block.match(new RegExp(`${name}:\\s*([^;]+);`));
  return match?.[1]?.trim() ?? null;
}

describe("bear shell / pane contrast", () => {
  it("defines the light pane tokens", () => {
    const light = rule(PREFIX.slice(0, -1));
    expect(token(light, "--shell-bg")).toBe("#ebebe8");
    expect(token(light, "--pane")).toBe("#ffffff");
    expect(token(light, "--pane-2")).toBe("#f3f3f1");
  });

  it("defines the dark shell and pane tokens with visible contrast", () => {
    const dark = darkBlock();
    expect(token(dark, "--shell-bg")).toBe("#131314");
    expect(token(dark, "--pane")).toBe("#1e1f20");
    expect(token(dark, "--pane-2")).toBe("#282a2c");
    expect(token(dark, "--pane")).not.toBe(token(dark, "--shell-bg"));
  });

  it("puts the conversation and study cards on --pane, not --paper", () => {
    expect(rule(`${PREFIX}.bear-root`).replace(/\s+/g, " ")).toContain("background: var(--pane)");
    expect(rule(`${PREFIX}.bear-study`).replace(/\s+/g, " ")).toContain("background:var(--pane)");
  });

  it("keeps the composer and answer cards one step lighter on --pane-2", () => {
    expect(rule(`${PREFIX}.bear-ccard`).replace(/\s+/g, " ")).toContain("background: var(--pane-2)");
    expect(CSS.replace(/\s+/g, " ")).toContain(`${PREFIX}.bear-ap-card { background:var(--pane-2);`);
  });

  it("lights the sidebar selection and hover against the shell", () => {
    const dark = token(darkBlock(), "--side-hi");
    expect(dark).toBe("#2a2b2d");
    expect(rule(PREFIX.slice(0, -1)).replace(/\s+/g, " ")).toContain("--side-hi: var(--gray-4);");
    expect(rule(`${PREFIX}.bear-side-item:hover`).replace(/\s+/g, " ")).toContain("background:var(--side-hi)");
    expect(rule(`${PREFIX}.bear-side-item.is-on`).replace(/\s+/g, " ")).toContain("background:var(--side-hi)");
  });
});
