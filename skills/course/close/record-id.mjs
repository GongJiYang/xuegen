import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { recordIdOf } from "../record-summary.mjs";
import { recordBlocks } from "./rules.mjs";

export function nextRecordId(staging, slug, today, text) {
  const re = new RegExp(`^###\\s+${today}-(\\d{2})`);
  let max = 0;
  const scan = (body) => {
    for (const line of body.split("\n")) {
      const match = re.exec(line);
      if (match) max = Math.max(max, Number(match[1]));
    }
  };
  scan(text);
  const dir = join(staging, "wiki", "courses", slug, "records");
  if (existsSync(dir)) {
    for (const name of readdirSync(dir)) {
      if (name.endsWith(".md")) scan(readFileSync(join(dir, name), "utf8"));
    }
  }
  return `${today}-${String(max + 1).padStart(2, "0")}`;
}

export function findRecordInDir(dir, slug, record) {
  const courseRel = `wiki/courses/${slug}.md`;
  const scan = (rel, text) => {
    const blocks = rel === courseRel ? recordBlocks(text) : recordBlocks(text, { whole: true });
    for (const block of blocks) {
      if (recordIdOf(block.heading) === record) return { path: rel, block };
    }
    return null;
  };
  const page = join(dir, courseRel);
  if (existsSync(page) && statSync(page).isFile()) {
    const found = scan(courseRel, readFileSync(page, "utf8"));
    if (found !== null) return found;
  }
  const recordsDir = join(dir, "wiki", "courses", slug, "records");
  if (!existsSync(recordsDir)) return null;
  for (const name of readdirSync(recordsDir).sort()) {
    if (!name.endsWith(".md")) continue;
    const abs = join(recordsDir, name);
    if (!statSync(abs).isFile()) continue;
    const rel = `wiki/courses/${slug}/records/${name}`;
    const found = scan(rel, readFileSync(abs, "utf8"));
    if (found !== null) return found;
  }
  return null;
}
