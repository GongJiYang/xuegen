import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { completedIds, readSchedule } from "../course-schedule.mjs";
import { nextRecordId } from "./record-id.mjs";
import { loadManifest } from "./staging.mjs";

const SECTION_RE = /^##\s+Learning Record\s*$/;

export function localTime(now = new Date()) {
  const pad = (n) => String(n).padStart(2, "0");
  return `${pad(now.getHours())}:${pad(now.getMinutes())}`;
}

export function insertRecord(text, heading, body) {
  const lines = text.split("\n");
  const start = lines.findIndex((line) => SECTION_RE.test(line.trim()));
  if (start === -1) throw new Error("课程页没有 ## Learning Record 一节");
  let end = lines.length;
  for (let i = start + 1; i < lines.length; i += 1) {
    if (/^##\s/.test(lines[i])) {
      end = i;
      break;
    }
  }
  let first = -1;
  for (let i = start + 1; i < end; i += 1) {
    if (/^###\s/.test(lines[i])) {
      first = i;
      break;
    }
  }
  if (first !== -1) {
    const block = lines[first - 1].trim() === "" ? [heading, "", body, ""] : ["", heading, "", body, ""];
    return [...lines.slice(0, first), ...block, ...lines.slice(first)].join("\n");
  }
  let at = end;
  while (at > start + 1 && lines[at - 1].trim() === "") at -= 1;
  const block = at === start + 1 ? [heading, "", body, ""] : ["", heading, "", body];
  return [...lines.slice(0, at), ...block, ...lines.slice(at)].join("\n");
}

export function endStaged(staging, today, time) {
  const manifest = loadManifest(staging);
  const file = join(staging, "wiki", "courses", `${manifest.slug}.md`);
  const text = readFileSync(file, "utf8");
  const schedule = readSchedule(text);
  if (schedule === null) throw new Error("这门课没有可下课的课次");
  const done = completedIds(text);
  const open = schedule.rows.filter((row) => row.kind === "new" && !done.has(row.id));
  const lesson = open.find((row) => row.date === today) ?? open[0];
  if (lesson === undefined) throw new Error("这门课没有可下课的课次");
  const after = schedule.rows.slice(schedule.rows.indexOf(lesson) + 1);
  const nextRow = after.find((row) => row.kind === "new" && !done.has(row.id)) ?? null;
  const heading = `### ${nextRecordId(staging, manifest.slug, today, text)}（下课：${lesson.id} · 小结待写）`;
  const body = `- 课次：${lesson.id}（${lesson.content}）。${time} 下课；完成判断、小结、仍待验证由学根补写。`;
  writeFileSync(file, insertRecord(text, heading, body));
  return {
    heading,
    lesson: { id: lesson.id, content: lesson.content },
    next: nextRow === null ? null : { id: nextRow.id, date: nextRow.date },
  };
}
