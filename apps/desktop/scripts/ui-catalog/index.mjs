import { Buffer } from "node:buffer";
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { dirname, join, relative, resolve, sep } from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";
import { buildInventory } from "./build.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const DESKTOP = resolve(HERE, "../..");
const REPO = resolve(DESKTOP, "../..");
const RENDERER = join(DESKTOP, "src/renderer");
const BEAR = join(RENDERER, "skins/bear");
const OUTPUT = join(REPO, "docs/wiki/public/ui-catalog/inventory.json");
const STALE_MESSAGE = "界面样式清单过期：跑 npm run ui-catalog 重新生成";

function cmp(a, b) {
  if (a < b) return -1;
  if (a > b) return 1;
  return 0;
}

function walk(dir) {
  const results = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) results.push(...walk(full));
    else if (entry.isFile()) results.push(full);
  }
  return results;
}

function readInputs() {
  const cssFiles = readdirSync(BEAR)
    .filter((name) => name.endsWith(".css"))
    .sort(cmp)
    .map((name) => readFileSync(join(BEAR, name), "utf8"));
  const tsxFiles = walk(RENDERER)
    .filter((file) => file.endsWith(".tsx") && !file.endsWith(".test.tsx"))
    .map((file) => ({
      file: relative(RENDERER, file).split(sep).join("/"),
      text: readFileSync(file, "utf8"),
    }))
    .sort((a, b) => cmp(a.file, b.file));
  return { css: cssFiles.join("\n"), tsxFiles };
}

const args = process.argv.slice(2);
const check = args.includes("--check");
const inputs = readInputs();
const inventory = buildInventory(inputs);
const output = `${JSON.stringify(inventory, null, 2)}\n`;

if (check) {
  const existing = existsSync(OUTPUT) ? readFileSync(OUTPUT) : null;
  const next = Buffer.from(output, "utf8");
  if (!existing || !existing.equals(next)) {
    process.stderr.write(`${STALE_MESSAGE}\n`);
    process.exit(1);
  }
} else {
  mkdirSync(dirname(OUTPUT), { recursive: true });
  writeFileSync(OUTPUT, output, "utf8");
}
