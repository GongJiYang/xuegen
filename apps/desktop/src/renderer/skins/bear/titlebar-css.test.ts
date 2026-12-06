// @vitest-environment jsdom
/**
 * Guard: `data-skin` and `data-titlebar` both live on <html>. The inset rules must
 * actually match in a real document, otherwise the title bar has no drag band and
 * the window cannot be moved. A text-only assertion missed this before, so this
 * test computes styles in jsdom.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const CSS = readFileSync(join(process.cwd(), "src/renderer/skins/bear/skin.css"), "utf8");
const PREFIX = '[data-skin="bear"][data-titlebar="inset"] ';

const insetRules = CSS.split("\n").filter((line) => line.startsWith(PREFIX));

describe("bear inset title bar rules match the document", () => {
  it("applies fixed chrome and a 40px drag band when the attributes are on <html>", () => {
    document.documentElement.dataset.skin = "bear";
    document.documentElement.dataset.titlebar = "inset";

    const style = document.createElement("style");
    style.textContent = insetRules.join("\n");
    document.head.append(style);

    document.body.innerHTML =
      '<div class="bear-app"><nav class="bear-side"><div class="bear-side-chrome"></div></nav></div>';

    const app = document.querySelector<HTMLElement>(".bear-app");
    const chrome = document.querySelector<HTMLElement>(".bear-side-chrome");
    expect(app).not.toBeNull();
    expect(chrome).not.toBeNull();

    expect(getComputedStyle(chrome!).position).toBe("fixed");
    expect(getComputedStyle(chrome!).left).toBe("224px");
    expect(getComputedStyle(app!).paddingTop).toBe("40px");

    document.querySelector<HTMLElement>(".bear-side")!.dataset.collapsed = "true";
    expect(getComputedStyle(chrome!).left).toBe("80px");

    delete document.documentElement.dataset.titlebar;
    expect(getComputedStyle(chrome!).position).not.toBe("fixed");
  });
});
