// @vitest-environment node
/**
 * Guard: the 每日必做 page fills the main area like 书房 does.
 *
 * It used to be a 760px strip centred in the page (真机 12-05: 364px wide, list
 * starting at x=662), its add field was a browser-default 153px box with the
 * placeholder cut off, and 「删除」 was the accent-blue link colour. The page now
 * sits in the same `Block` as the other sidebar pages: full width, left aligned,
 * a 32px framed add field, and a quiet grey delete link.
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

describe("bear 每日必做 page CSS", () => {
  it("no longer narrows and centres the page", () => {
    const body = rule(`${PREFIX}.bear-rt`);
    expect(body).not.toContain("max-width");
    expect(body).not.toContain("margin: 0 auto");
    expect(body).toContain("width: 100%");
  });

  it("lets the list and the add row take the whole block width", () => {
    expect(rule(`${PREFIX}.bear-rt-list`)).toContain("width: 100%");
    expect(rule(`${PREFIX}.bear-rt-add`)).toContain("width: 100%");
  });

  it("gives the add field room and the framed look the shelf form has", () => {
    const body = rule(`${PREFIX}.bear-rt-add input`);
    expect(body).toContain("flex: 1");
    expect(body).toContain("min-width: 0");
    expect(body).toContain("height: 32px");
    expect(body).toContain("border: 1px solid var(--rule)");
    expect(body).toContain("border-radius: 8px");
    expect(body).toContain("font-size: 14px");
    const focus = rule(`${PREFIX}.bear-rt-add input:focus`);
    expect(focus).toContain("border-color: var(--accent-9)");
    expect(focus).toContain("outline: none");
  });

  it("keeps the seven dots in one column on the right", () => {
    expect(rule(`${PREFIX}.bear-rt-name`)).toContain("flex: 1");
    expect(rule(`${PREFIX}.bear-rt-name`)).toContain("min-width: 0");
    expect(rule(`${PREFIX}.bear-rt-days`)).toContain("margin-left: auto");
  });

  it("keeps 删除 quiet grey until it is pointed at", () => {
    const body = rule(`${PREFIX}.bear-rt-del`);
    expect(body).toContain("color: var(--soft)");
    expect(body).toContain("font-size: 12px");
    expect(body).not.toContain("var(--accent-11)");
    expect(rule(`${PREFIX}.bear-rt-del:hover`)).toContain("color: var(--danger, var(--ink))");
  });

  it("lines the 7-day table's name column up with the list and keeps its cells on the dots' column", () => {
    const body = rule(`${PREFIX}.bear-rt-week`);
    // 12px row padding + 12px drag handle + 10px gap = the list's name column.
    expect(body).toContain("padding: 0 47px 0 34px");
    // Same 24px + 3px rhythm as `.bear-rt-days`, right-aligned at the dots' edge.
    expect(body).toContain("repeat(7, 24px)");
    expect(body).toContain("gap: 4px 3px");
  });
});
