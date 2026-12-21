import { mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { dirname, join, relative, resolve, sep } from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";
import { parseArgs } from "./args.mjs";
import { buildInventory } from "./build.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const DESKTOP = resolve(HERE, "../..");
const REPO = resolve(DESKTOP, "../..");
const RENDERER = join(DESKTOP, "src/renderer");
const BEAR = join(RENDERER, "skins/bear");
const OUTPUT = join(REPO, "docs/wiki/public/ui-catalog/inventory.json");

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

const { out } = parseArgs(process.argv.slice(2), OUTPUT);
const outPath = resolve(process.cwd(), out);
const inputs = readInputs();
const inventory = buildInventory(inputs);
const output = `${JSON.stringify(inventory)}\n`;

mkdirSync(dirname(outPath), { recursive: true });
writeFileSync(outPath, output, "utf8");
