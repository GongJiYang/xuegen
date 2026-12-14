// @vitest-environment node
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const CSS = readFileSync(join(fileURLToPath(new URL(".", import.meta.url)), "skin.css"), "utf8");
const PREFIX = '[data-skin="bear"] ';
const NO_OVERSCROLL = /overscroll-behavior(-y)?:\s*none/;

function rule(selector: string): string {
  const head = `${selector} {`;
  const start = CSS.indexOf(head);
  expect(start, `no rule found for ${head}`).toBeGreaterThan(-1);
  const bodyStart = start + head.length;
  const end = CSS.indexOf("}", bodyStart);
  expect(end, `rule ${head} has no closing brace`).toBeGreaterThan(-1);
  return CSS.slice(bodyStart, end);
}

describe("bear overscroll", () => {
  it("turns off bounce on the conversation pane", () => {
    const pane = rule(`${PREFIX}.bear-pane`);
    expect(pane).toMatch(/overscroll-behavior:\s*none/);
    expect(pane).not.toContain("overscroll-behavior: contain");
  });

  it("turns off bounce on the study column body", () => {
    expect(rule(`${PREFIX}.bear-study-body`)).toMatch(NO_OVERSCROLL);
  });

  it("turns off bounce on the sidebar pages", () => {
    expect(rule(`${PREFIX}.bear-sp`)).toMatch(NO_OVERSCROLL);
  });

  it("turns off bounce on the profile-fill list column", () => {
    expect(rule(`${PREFIX}.bear-rf-list`)).toMatch(NO_OVERSCROLL);
  });
});
