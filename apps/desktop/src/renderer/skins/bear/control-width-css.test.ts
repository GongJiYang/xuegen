// @vitest-environment node
/**
 * 总控今日页（.bear-today-card 所在的对话栏）里，输入框要和今日卡 / 对话同宽；
 * 课程会话、问答会话、自由会话没有今日卡，输入框仍是 720px。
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

/** Body of the rule whose selector list contains `token` (grouped selectors share one body). */
function groupedRule(token: string): string {
  const start = CSS.indexOf(token);
  expect(start, `no selector found for ${token}`).toBeGreaterThan(-1);
  const bodyStart = CSS.indexOf("{", start);
  const end = CSS.indexOf("}", bodyStart);
  return CSS.slice(bodyStart + 1, end);
}

const CONTROL_COMPOSER =
  '[data-skin="bear"] .bear-column:has(.bear-today-card) > .bear-composer';

describe("bear control composer width", () => {
  it("gives the composer the thread's max-width where the today card is present", () => {
    const composer = rule(CONTROL_COMPOSER);
    expect(composer).toContain("max-width: 100%");
    const thread = groupedRule(".bear-pb-chat .bear-thread-wrap");
    expect(thread).toContain("max-width: 100%");
  });

  it("overrides the 720px chat-column cap only inside the today page", () => {
    const controlAt = CSS.indexOf(`${CONTROL_COMPOSER} {`);
    const capAt = CSS.indexOf(`${PREFIX}.bear-pb-chat .bear-column > .bear-composer {`);
    expect(capAt, "the 720px chat-column cap should still exist").toBeGreaterThan(-1);
    expect(controlAt, "the control width rule should come after the cap").toBeGreaterThan(capAt);
  });

  it("keeps the plain composer at 720px for course, ask and free sessions", () => {
    const composer = rule(`${PREFIX}.bear-composer`);
    expect(composer).toContain("max-width: 720px");
  });
});
