import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { dirname, join, relative, resolve, sep } from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";
import { parseArgs } from "./args.mjs";
import { buildInventory } from "./build.mjs";
import { catalogCss, referencedAssets } from "./css-variants.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const DESKTOP = resolve(HERE, "../..");
const REPO = resolve(DESKTOP, "../..");
const RENDERER = join(DESKTOP, "src/renderer");
const BEAR = join(RENDERER, "skins/bear");
const ASSETS = join(BEAR, "assets");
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
  const cssFiles = ["base.css", "skin.css"].map((file) => ({
    file,
    text: readFileSync(join(BEAR, file), "utf8"),
  }));
  const tsxFiles = walk(RENDERER)
    .filter((file) => file.endsWith(".tsx") && !file.endsWith(".test.tsx"))
    .map((file) => ({
      file: relative(RENDERER, file).split(sep).join("/"),
      text: readFileSync(file, "utf8"),
    }))
    .sort((a, b) => cmp(a.file, b.file));
  return {
    css: cssFiles.map((item) => item.text).join("\n"),
    cssFiles,
    tsxFiles,
  };
}

function withoutBaseImport(text) {
  return text.replace(/^\s*@import\s+["']\.\/base\.css["'];?[ \t]*\r?\n?/, "");
}

const { out } = parseArgs(process.argv.slice(2), OUTPUT);
const outPath = resolve(process.cwd(), out);
const outDir = dirname(outPath);
const inputs = readInputs();
const inventory = buildInventory(inputs);
const output = `${JSON.stringify(inventory)}\n`;
const catalogSource = inputs.cssFiles
  .map((item) => (item.file === "skin.css" ? withoutBaseImport(item.text) : item.text))
  .join("\n");
const catalog = catalogCss(catalogSource);

mkdirSync(outDir, { recursive: true });
writeFileSync(outPath, output, "utf8");
writeFileSync(join(outDir, "skin.css"), catalog.endsWith("\n") ? catalog : `${catalog}\n`, "utf8");
mkdirSync(join(outDir, "assets"), { recursive: true });
for (const name of referencedAssets(inputs.css)) {
  const source = join(ASSETS, name);
  if (existsSync(source)) copyFileSync(source, join(outDir, "assets", name));
}
