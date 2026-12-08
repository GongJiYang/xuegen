// @vitest-environment node
/**
 * Guards for the frosted-glass dialogs and menus (user 12-08, sample A in
 * docs/wiki/public/designs/glass-1208.html).
 *
 * The glass treatment lives behind `prefers-reduced-transparency`, so a reader
 * who turns transparency off keeps opaque dialogs. Every dialog/menu surface
 * shares the same 82% card color and 24px blur; the scrims fade to 12% black.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const CSS = readFileSync(join(fileURLToPath(new URL(".", import.meta.url)), "skin.css"), "utf8");

const MEDIA = "@media not (prefers-reduced-transparency: reduce) {";

const GLASS_SELECTORS = [
  '[data-skin="bear"] .bear-dlg',
  '[data-skin="bear"] .bear-daydlg',
  '[data-skin="bear"] .bear-reader',
  '[data-skin="bear"] .bear-cp-addbook',
  '[data-skin="bear"] .bear-pop',
  '[data-skin="bear"] .bear-menu',
  '[data-skin="bear"] .bear-submenu',
  '[data-skin="bear"] .bear-slash',
  '[data-skin="bear"] .bear-sessions',
  '[data-skin="bear"] .bear-guard',
];

const SCRIM_SELECTORS = [
  '[data-skin="bear"] .bear-dlg-overlay',
  '[data-skin="bear"] .bear-reader-overlay',
  '[data-skin="bear"] .bear-daydlg-scrim',
];

function mediaBlock(): string {
  const at = CSS.indexOf(MEDIA);
  expect(at).toBeGreaterThan(-1);
  return CSS.slice(at);
}

function bodiesBySelector(block: string): Map<string, string> {
  const bodies = new Map<string, string>();
  const rulePattern = /([^{}]+)\{([^{}]*)\}/g;
  let match: RegExpExecArray | null;
  while ((match = rulePattern.exec(block)) !== null) {
    const group = match[1] ?? "";
    const body = (match[2] ?? "").replace(/\s+/g, " ").trim();
    for (const selector of group.split(",")) {
      bodies.set(selector.trim(), body);
    }
  }
  return bodies;
}

describe("半透明弹窗（glass-1208 A）", () => {
  it("在减少透明度时保持不透明", () => {
    expect(CSS).toContain(MEDIA);
  });

  it("10 个弹窗 / 菜单面都是 82% 卡片底色 + 24px 磨砂", () => {
    const bodies = bodiesBySelector(mediaBlock());
    for (const selector of GLASS_SELECTORS) {
      const body = bodies.get(selector);
      expect(body, selector).toBeDefined();
      expect(body, selector).toContain("color-mix(in srgb, var(--card) 82%, transparent)");
      expect(body, selector).toContain("backdrop-filter: blur(24px) saturate(1.6)");
      expect(body, selector).toContain("-webkit-backdrop-filter: blur(24px) saturate(1.6)");
    }
  });

  it("三个遮罩都淡到 12% 黑", () => {
    const bodies = bodiesBySelector(mediaBlock());
    for (const selector of SCRIM_SELECTORS) {
      const body = bodies.get(selector);
      expect(body, selector).toBeDefined();
      expect(body, selector).toContain("rgb(0 0 0 / 0.12)");
    }
  });
});
