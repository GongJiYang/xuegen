import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { readShelfPage } from "./wiki.js";

let base: string;

function shelf(text: string): string {
  base = mkdtempSync(join(tmpdir(), "xuegen-shelf-wiki-"));
  mkdirSync(join(base, "wiki", "shelf"), { recursive: true });
  writeFileSync(join(base, "wiki", "shelf", "book.md"), text, "utf8");
  return base;
}

afterEach(() => {
  rmSync(base, { recursive: true, force: true });
});

describe("readShelfPage pageOffset", () => {
  it("keeps 0 when page_offset is written as 0", () => {
    const vault = shelf("---\ntitle: Book\npage_offset: 0\n---\n\n# Book\n");
    expect(readShelfPage(vault, "book")?.pageOffset).toBe(0);
  });

  it("reads a non-zero page_offset", () => {
    const vault = shelf("---\ntitle: Book\npage_offset: 23\n---\n\n# Book\n");
    expect(readShelfPage(vault, "book")?.pageOffset).toBe(23);
  });

  it("returns undefined when page_offset is not written or not a number", () => {
    const missing = shelf("---\ntitle: Book\n---\n\n# Book\n");
    expect(readShelfPage(missing, "book")?.pageOffset).toBeUndefined();
    rmSync(missing, { recursive: true, force: true });
    const invalid = shelf("---\ntitle: Book\npage_offset: 未知\n---\n\n# Book\n");
    expect(readShelfPage(invalid, "book")?.pageOffset).toBeUndefined();
  });
});
