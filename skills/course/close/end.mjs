import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { completedIds, partialLessonIds, readSchedule } from "../course-schedule.mjs";
import { lessonToday } from "../course-today.mjs";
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

export function resolveLesson(staging, today, lessonId = null) {
  const manifest = loadManifest(staging);
  const file = join(staging, "wiki", "courses", `${manifest.slug}.md`);
  const text = readFileSync(file, "utf8");
  const schedule = readSchedule(text);
  if (schedule === null) throw new Error("这门课没有可下课的课次");
  const recordsDir = join(manifest.vault, "wiki", "courses", manifest.slug, "records");
  const done = completedIds(text, { recordsDir });
  const view = lessonToday(
    { rows: schedule.rows, rest: schedule.rest, days: schedule.days, end: schedule.end },
    done,
    today,
    { partial: partialLessonIds(text, { recordsDir }) },
  );
  let lesson = view.defaultLesson;
  if (lessonId !== null) {
    const named = view.rows.find((item) => item.kind === "new" && item.id === lessonId) ?? null;
    if (named === null) {
      const unlearned = view.rows.filter((item) => item.kind === "new" && !item.done).map((item) => item.id);
      throw new Error(
        `排期表里没有课次 ${lessonId}；还没学的课次：${unlearned.length === 0 ? "无" : unlearned.join("、")}`,
      );
    }
    lesson = named;
  }
  if (lesson === null) throw new Error("这门课没有可下课的课次");
  return { manifest, file, text, schedule, recordsDir, done, view, lesson };
}

export function nextLessonFrom(schedule, done, partial, today) {
  const after = lessonToday(
    { rows: schedule.rows, rest: schedule.rest, days: schedule.days, end: schedule.end },
    done,
    today,
    { partial },
  );
  return after.defaultLesson === null ? null : { id: after.defaultLesson.id, date: after.defaultLesson.date };
}

export function endStaged(staging, today, time, lessonId = null) {
  const { manifest, file, text, schedule, recordsDir, done, lesson } = resolveLesson(staging, today, lessonId);
  const heading = `### ${nextRecordId(staging, manifest.slug, today, text)}（下课：${lesson.id} · 小结待写）`;
  const body = `- 课次：${lesson.id}（${lesson.content}）。${time} 下课；完成判断、小结、仍待验证由学根补写。`;
  const nextText = insertRecord(text, heading, body);
  writeFileSync(file, nextText);
  const remaining = new Set(done);
  remaining.add(lesson.id);
  const partialAfter = partialLessonIds(nextText, { recordsDir });
  partialAfter.delete(lesson.id);
  const next = nextLessonFrom(schedule, remaining, partialAfter, today);
  return {
    heading,
    lesson: { id: lesson.id, content: lesson.content },
    next: next?.id === lesson.id ? null : next,
  };
}
