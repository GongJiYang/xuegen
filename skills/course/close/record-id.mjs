import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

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
