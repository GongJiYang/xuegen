import { readFileSync } from "node:fs";
import { join } from "node:path";

const DIR = join(process.cwd(), "src/renderer/skins/bear");

export function readBearBaseCss(): string {
  return readFileSync(join(DIR, "base.css"), "utf8");
}

export function readBearSkinCss(): string {
  return readFileSync(join(DIR, "skin.css"), "utf8");
}

export function readBearCss(): string {
  return `${readBearBaseCss()}\n${readBearSkinCss()}`;
}
