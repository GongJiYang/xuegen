// @vitest-environment node
/**
 * Guard for issue #184: the `::before` heading prefix in the Bear answer body
 * must show the heading's actual level. Before this, h2 / h3 / h4 all shared one
 * rule with `content: "### "`, so a `## 量词的否定` in a reply rendered as a
 * grey "### " title.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const CSS = readFileSync(join(fileURLToPath(new URL(".", import.meta.url)), "skin.css"), "utf8");

function rule(selector: string): string {
  const head = `${selector} {`;
  const at = CSS.indexOf(head);
  expect(at, `no rule found for ${head}`).toBeGreaterThan(-1);
  return CSS.slice(at, CSS.indexOf("}", at) + 1);
}

describe("Bear 回答小标题前缀", () => {
  it("h2 前缀是 ## ", () => {
    const h2 = rule('[data-skin="bear"] .bear-body h2::before');
    expect(h2).toContain('content: "## "');
    expect(h2).not.toContain('content: "### "');
  });

  it("h3 前缀是 ### ", () => {
    const h3 = rule('[data-skin="bear"] .bear-body h3::before');
    expect(h3).toContain('content: "### "');
  });

  it("h4 前缀是 #### ", () => {
    const h4 = rule('[data-skin="bear"] .bear-body h4::before');
    expect(h4).toContain('content: "#### "');
  });

  it("文章式卡片标题不带 ### 前缀", () => {
    const title = rule('[data-skin="bear"] .bear-body .bear-article-title::before');
    expect(title).toContain("content: none");
  });
});
