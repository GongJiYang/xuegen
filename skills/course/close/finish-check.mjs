import { doneIdsInLines } from "../done-ids.mjs";
import { newLessonIdsOf, readSchedule } from "../course-schedule.mjs";
import { recordIdOf } from "../record-summary.mjs";
import {
  halfLearnedValue,
  hasFinishRecordLine,
  isUnansweredLine,
  lessonOfRecordBlock,
} from "../record-lines.mjs";
import { recordBlocks } from "./rules.mjs";

function knownLessonIds(text) {
  try {
    const schedule = readSchedule(text);
    return schedule === null ? new Set() : new Set(newLessonIdsOf(schedule));
  } catch {
    return new Set();
  }
}

function blocksIn(path, courseRel, text) {
  return path === courseRel ? recordBlocks(text) : recordBlocks(text, { whole: true });
}

export function checkFinishKept(manifest, staged, current) {
  const slug = manifest.slug;
  const courseRel = `wiki/courses/${slug}.md`;
  const archivePrefix = `wiki/courses/${slug}/records/`;
  const isRecordFile = (path) => path === courseRel || (path.startsWith(archivePrefix) && path.endsWith(".md"));
  const stagedTexts = new Map();
  for (const item of staged) {
    if (item.symlink || typeof item.text !== "string" || !isRecordFile(item.path)) continue;
    stagedTexts.set(item.path, item.text);
  }
  const paths = new Set([courseRel, ...stagedTexts.keys()]);
  for (const path of current.keys()) if (isRecordFile(path)) paths.add(path);
  const baseRecords = [];
  for (const path of paths) {
    const cur = current.get(path);
    if (!cur || typeof cur.text !== "string") continue;
    for (const block of blocksIn(path, courseRel, cur.text)) baseRecords.push({ path, block });
  }
  const newRecords = [];
  for (const path of paths) {
    const text =
      stagedTexts.has(path) || !current.has(path)
        ? stagedTexts.get(path) ?? null
        : typeof current.get(path).text === "string"
          ? current.get(path).text
          : null;
    if (text === null) continue;
    for (const block of blocksIn(path, courseRel, text)) newRecords.push({ path, block });
  }
  const effectiveCourse = stagedTexts.get(courseRel) ?? current.get(courseRel)?.text ?? "";
  const knownIds = knownLessonIds(effectiveCourse);
  const newById = new Map();
  for (const entry of newRecords) {
    const id = recordIdOf(entry.block.heading);
    if (id === null) continue;
    const list = newById.get(id) ?? [];
    list.push(entry);
    newById.set(id, list);
  }
  const problems = [];
  for (const { path, block } of baseRecords) {
    if (!block.heading.includes("小结待写")) continue;
    if (!hasFinishRecordLine(block.body)) continue;
    const id = recordIdOf(block.heading);
    if (id === null) continue;
    const fresh = newById.get(id)?.[0] ?? null;
    if (fresh === null) {
      problems.push({ path, kind: "finish-kept", detail: "不能删掉这条记录" });
      continue;
    }
    const baseDone = doneIdsInLines(block.body, null);
    const newDone = doneIdsInLines(fresh.block.body, null);
    for (const doneId of baseDone) {
      if (newDone.has(doneId)) continue;
      problems.push({
        path,
        kind: "finish-kept",
        detail: `用户点了学完了，不能去掉「完成：${doneId}」`,
      });
    }
    if (block.body.some(isUnansweredLine) && !fresh.block.body.some(isUnansweredLine)) {
      problems.push({
        path,
        kind: "finish-kept",
        detail: "用户点了学完了，不能去掉「作答：没有，还没验证」",
      });
    }
    const baseHalves = block.body.map(halfLearnedValue).filter((value) => value !== null);
    const newHalves = fresh.block.body.map(halfLearnedValue).filter((value) => value !== null);
    for (const value of baseHalves) {
      if (newHalves.includes(value)) continue;
      problems.push({
        path,
        kind: "finish-kept",
        detail: `用户点了学完了，不能去掉「只学了一半：${value}」`,
      });
    }
    if (baseHalves.length > 0) {
      const lesson = lessonOfRecordBlock(block, knownIds) ?? lessonOfRecordBlock(fresh.block, knownIds);
      if (lesson !== null && newDone.has(lesson)) {
        problems.push({
          path,
          kind: "finish-kept",
          detail: `只学了一半，不能写「完成：${lesson}」`,
        });
      }
    }
  }
  return problems;
}
