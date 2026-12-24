// @vitest-environment node
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { createCanvas } from "../canvas-store.js";
import { backupCanvasFile } from "./io.js";

const bases: string[] = [];
afterEach(() => {
  for (const base of bases.splice(0)) rmSync(base, { recursive: true, force: true });
});

describe("backupCanvasFile", () => {
  it("copies the original bytes and keeps only the latest 5 backups per canvas", () => {
    const base = mkdtempSync(join(tmpdir(), "xuegen-backup-"));
    bases.push(base);
    const home = join(base, "home");
    const vault = join(base, "vault");
    mkdirSync(home, { recursive: true });
    mkdirSync(join(vault, "wiki"), { recursive: true });
    const created = createCanvas(
      vault,
      { title: "T", subject: null, today: "2026-12-22", now: "2026-12-22T00:00:00.000Z" },
      home,
    );
    const file = join(vault, "wiki/canvases", `${created.id}.canvas`);
    const original = readFileSync(file, "utf8");
    for (let index = 1; index <= 7; index += 1) {
      backupCanvasFile(vault, home, created.id, `2026-12-22T00:00:0${index}.000Z`);
    }
    const dir = join(home, "backups", "canvases");
    const names = readdirSync(dir).filter((name) => name.startsWith(`${created.id}-`)).sort();
    expect(names).toHaveLength(5);
    expect(names.some((name) => name.includes("00-00-02"))).toBe(false);
    expect(names.some((name) => name.includes("00-00-03"))).toBe(true);
    expect(names.some((name) => name.includes("00-00-07"))).toBe(true);
    for (const name of names) {
      expect(readFileSync(join(dir, name), "utf8")).toBe(original);
    }
    writeFileSync(file, "changed", "utf8");
    expect(readFileSync(file, "utf8")).toBe("changed");
  });
});
