// @vitest-environment node
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { cleanFindItems } from "../../shared/canvas-find.js";

describe("find sample fixture", () => {
  const data = JSON.parse(readFileSync(join(process.cwd(), "e2e/fixtures/find-sample.json"), "utf8")) as {
    article: { items: unknown[] };
    paper: { items: unknown[] };
  };

  it("has six items in each group and the required kinds", () => {
    expect(data.article.items).toHaveLength(6);
    expect(data.paper.items).toHaveLength(6);
    for (const item of [...data.article.items, ...data.paper.items]) {
      expect(cleanFindItems([item])).toHaveLength(1);
    }
    expect(data.article.items.some((item) => (item as { kind?: string }).kind === "discussion")).toBe(true);
    expect(
      data.article.items.some(
        (item) => (item as { kind?: string }).kind === "own" && typeof (item as { nodeId?: string }).nodeId === "string",
      ),
    ).toBe(true);
    expect(
      data.paper.items.some(
        (item) => (item as { kind?: string }).kind === "book" && (item as { canAdd?: boolean }).canAdd === false,
      ),
    ).toBe(true);
  });
});
