import { doneIdsInLines } from "../done-ids.mjs";
import { isValidDate, newLessonIdsOf, readSchedule } from "../course-schedule.mjs";
import { findSection, parseCourse } from "../course-parse.mjs";
import { isCloseHeading, recordIdOf } from "../record-summary.mjs";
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

function checkCourseDates(text, slug, recordDate, problems, courseRel) {
  const parsed = parseCourse(text, slug);
  const todaySection = findSection(parsed.sections, "Today");
  if (todaySection !== undefined) {
    for (const line of todaySection.lines) {
      const match = /^\s*(?:-\s+)?日期\s*[:：]\s*(\d{4}-\d{2}-\d{2})/.exec(line);
      if (match === null || !isValidDate(match[1])) continue;
      if (match[1] < recordDate) {
        problems.push({
          path: courseRel,
          kind: "finish-record",
          detail: `Today 还写着 ${match[1]}，要换成 ${recordDate} 学完的这一节`,
        });
      }
      break;
    }
  }
  const weekSection = findSection(parsed.sections, "This Week");
  if (weekSection !== undefined) {
    for (const line of weekSection.lines) {
      const match = /日期范围\s*[:：]\s*(\d{4}-\d{2}-\d{2})\s*[~～至]\s*(\d{4}-\d{2}-\d{2})/.exec(line);
      if (match === null || !isValidDate(match[1]) || !isValidDate(match[2])) continue;
      if (recordDate > match[2]) {
        problems.push({
          path: courseRel,
          kind: "finish-record",
          detail: `This Week 还是 ${match[1]} ~ ${match[2]} 那一周，要换成新的一周（brief.week）`,
        });
      }
      break;
    }
  }
}

export function checkFinishRecord(manifest, staged, current) {
  if (typeof manifest.record !== "string") return [];
  const record = manifest.record;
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
  const collect = (useStaged) => {
    const out = [];
    for (const path of paths) {
      const cur = current.get(path);
      const text = useStaged
        ? stagedTexts.has(path)
          ? stagedTexts.get(path)
          : typeof cur?.text === "string"
            ? cur.text
            : null
        : typeof cur?.text === "string"
          ? cur.text
          : null;
      if (text === null) continue;
      for (const block of blocksIn(path, courseRel, text)) out.push({ path, block });
    }
    return out;
  };
  const baseCounts = new Map();
  for (const { block } of collect(false)) {
    const id = recordIdOf(block.heading);
    if (id === null) continue;
    baseCounts.set(id, (baseCounts.get(id) ?? 0) + 1);
  }
  const seen = new Map();
  const problems = [];
  let target = null;
  for (const { path, block } of collect(true)) {
    const id = recordIdOf(block.heading);
    if (id === null) continue;
    const count = (seen.get(id) ?? 0) + 1;
    seen.set(id, count);
    if (count > (baseCounts.get(id) ?? 0)) {
      problems.push({ path, kind: "finish-record", detail: `补写记录时不能新加记录：${block.heading}` });
    }
    if (id === record) target = { path, block };
  }
  if (target === null) {
    problems.push({ path: courseRel, kind: "finish-record", detail: `要补写的记录不见了：${record}` });
  } else if (target.block.heading.includes("小结待写") || !isCloseHeading(target.block.heading)) {
    problems.push({
      path: target.path,
      kind: "finish-record",
      detail: `这条记录要改成（收课：…）、不再是「小结待写」：${record}`,
    });
  }
  const courseText = stagedTexts.get(courseRel) ?? current.get(courseRel)?.text;
  if (typeof courseText === "string") {
    const dateMatch = /^(\d{4}-\d{2}-\d{2})/.exec(record);
    if (dateMatch !== null && isValidDate(dateMatch[1])) {
      checkCourseDates(courseText, slug, dateMatch[1], problems, courseRel);
    }
  }
  return problems;
}
