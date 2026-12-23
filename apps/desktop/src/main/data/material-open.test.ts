// @vitest-environment node
import { mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { openMaterialFile } from "./material-open.js";

let base: string;
let vault: string;

beforeEach(() => {
  base = mkdtempSync(join(tmpdir(), "xuegen-open-material-"));
  vault = join(base, "vault");
  mkdirSync(join(vault, "raw", "books"), { recursive: true });
  mkdirSync(join(vault, "clippings"), { recursive: true });
});

afterEach(() => {
  rmSync(base, { recursive: true, force: true });
});

describe("openMaterialFile", () => {
  it("opens a vault raw file with the system opener", async () => {
    const file = join(vault, "raw", "books", "a.pdf");
    writeFileSync(file, "pdf");
    const open = vi.fn(async () => "");
    const result = await openMaterialFile(vault, "raw/books/a.pdf", open);
    expect(result).toEqual({ ok: true, data: { file: "raw/books/a.pdf" } });
    expect(open).toHaveBeenCalledWith(realpathSync(file));
  });

  it("opens clippings files too", async () => {
    const file = join(vault, "clippings", "a.md");
    writeFileSync(file, "# A");
    const open = vi.fn(async () => "");
    expect((await openMaterialFile(vault, "clippings/a.md", open)).ok).toBe(true);
  });

  it("rejects paths outside raw and clippings", async () => {
    const open = vi.fn(async () => "");
    await expect(openMaterialFile(vault, "wiki/a.md", open)).rejects.toThrow(/只能打开/);
    await expect(openMaterialFile(vault, "raw/../wiki/a.md", open)).rejects.toThrow(/只能打开/);
    expect(open).not.toHaveBeenCalled();
  });

  it("rejects symlinks that escape the vault", async () => {
    const outside = join(base, "outside.md");
    writeFileSync(outside, "x");
    symlinkSync(outside, join(vault, "raw", "escape.md"));
    const open = vi.fn(async () => "");
    await expect(openMaterialFile(vault, "raw/escape.md", open)).rejects.toThrow(/只能打开/);
    expect(open).not.toHaveBeenCalled();
  });

  it("reports a missing file and an opener error", async () => {
    const open = vi.fn(async () => "");
    await expect(openMaterialFile(vault, "raw/books/missing.pdf", open)).rejects.toThrow(/找不到文件/);
    writeFileSync(join(vault, "raw", "books", "a.pdf"), "pdf");
    const fail = vi.fn(async () => "打不开");
    await expect(openMaterialFile(vault, "raw/books/a.pdf", fail)).rejects.toThrow("打不开");
  });
});
