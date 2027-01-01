// @vitest-environment node
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const DESKTOP = join(fileURLToPath(new URL(".", import.meta.url)), "..");
const ROOT = join(DESKTOP, "..", "..");

function tableLines(): string[] {
  const text = readFileSync(join(ROOT, "AGENTS.md"), "utf8");
  const lines = text.split("\n");
  const start = lines.findIndex((line) => line.trim() === "## 规矩与守卫");
  if (start < 0) return [];
  const end = lines.findIndex((line, index) => index > start && line.startsWith("## "));
  return lines.slice(start + 1, end < 0 ? undefined : end).filter((line) => line.startsWith("|"));
}

function resolveDesktopTest(name: string): string {
  if (name.startsWith("apps/desktop/")) return name.slice("apps/desktop/".length);
  if (name.startsWith("src/")) return name;
  if (name.startsWith("skins/")) return `src/renderer/${name}`;
  if (name.startsWith("guard/")) return `src/agent/${name}`;
  if (name.startsWith("shared/")) return `src/${name}`;
  if (name.startsWith("renderer/")) return `src/${name}`;
  if (name.startsWith("agent/") || name.startsWith("main/")) return `src/${name}`;
  return name;
}

function namedTests(): string[] {
  const found = new Set<string>();
  for (const line of tableLines()) {
    for (const match of line.matchAll(/[A-Za-z0-9_./-]+\.test\.tsx?/g)) {
      found.add(resolveDesktopTest(match[0]));
    }
  }
  return [...found].sort();
}

function escapeRegExp(text: string): string {
  return text.replace(/[.+?^${}()|[\]\\]/g, "\\$&");
}

function filterMatches(filter: string, file: string): boolean {
  if (!filter.includes("*")) return file === filter || file.startsWith(`${filter}/`);
  const pattern = filter.split("*").map(escapeRegExp).join("[^/]*");
  return new RegExp(`^${pattern}$`).test(file);
}

function ruleFilters(): string[] {
  const pkg = JSON.parse(readFileSync(join(DESKTOP, "package.json"), "utf8")) as {
    scripts?: Record<string, string>;
  };
  const script = pkg.scripts?.["test:rules"] ?? "";
  const tokens = script.split(/\s+/);
  const runAt = tokens.indexOf("run");
  if (runAt < 0) return [];
  return tokens.slice(runAt + 1).filter((token) => !token.startsWith("-") && !token.includes("="));
}

describe("test:rules 范围", () => {
  it("规矩与守卫表里点名的桌面端测试文件都在 test:rules 里", () => {
    const named = namedTests();
    expect(named.length).toBeGreaterThan(0);
    const filters = ruleFilters();
    const missing = named.filter((file) => !filters.some((filter) => filterMatches(filter, file)));
    expect(missing).toEqual([]);
  });
});
