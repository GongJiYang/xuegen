#!/usr/bin/env node
import { isValidDate } from "../course/course-schedule.mjs";

export function parseCycleWindow(text, name = "周期页") {
  const fm = /^---\n([\s\S]*?)\n---/.exec(text);
  if (!fm) throw new Error(`${name} 缺少 frontmatter`);
  const field = (key) => {
    const match = new RegExp(`^${key}:\\s*(.+)$`, "m").exec(fm[1]);
    return match ? match[1].trim() : "";
  };
  const cycle = field("cycle");
  const start = field("start");
  const end = field("end");
  if (!cycle) throw new Error(`${name} 的 frontmatter 缺少 cycle`);
  if (!isValidDate(start) || !isValidDate(end)) throw new Error(`${name} 的 start / end 必须是 YYYY-MM-DD`);
  if (end < start) throw new Error(`${name} 的 end 早于 start`);
  const lines = text.split("\n");
  const heading = lines.find((line) => /^#\s+/.test(line));
  const title = heading ? heading.replace(/^#\s+/, "").replace(/^C\d+\s*·\s*/, "").trim() : "";
  return { cycle, start, end, title };
}
