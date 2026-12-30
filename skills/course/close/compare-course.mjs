import { join } from "node:path";
import { findSection, parseCourse } from "../course-parse.mjs";
import { completedIds, newLessonIdsOf, partialLessonIds, readSchedule } from "../course-schedule.mjs";
import { lessonToday } from "../course-today.mjs";
import { isCloseHeading, knownLessonIdsOf, parseSummaryLines, recordIdOf, summaryProblems } from "../record-summary.mjs";
import { lessonOfRecordBlock } from "../record-lines.mjs";
import { parseAfterReads } from "../../reading/shelf-after.mjs";
import { list as listLectures } from "../lectures.mjs";
import { addedRecords, courseText, entryOf } from "./compare-files.mjs";

export function scheduleText(snap, slug) {
  const text = courseText(snap, slug);
  if (text === null) return null;
  const lines = text.split("\n");
  try {
    const schedule = readSchedule(text);
    if (schedule === null) return null;
    return lines.slice(schedule.startIndex, schedule.endIndex + 1).join("\n");
  } catch {
    return null;
  }
}

function fieldNamesOf(lines) {
  const out = new Set();
  for (const line of lines) {
    const text = line.trim().replace(/^[-*]\s+/, "");
    const match = /^([^：:]+?)\s*[：:]/.exec(text);
    if (match !== null) out.add(match[1].trim());
  }
  return out;
}

export function sectionState(before, snap, slug, { otherContent = false } = {}) {
  const text = courseText(snap, slug) ?? "";
  const oldText = courseText(before, slug) ?? "";
  const current = parseCourse(text, slug);
  const previous = parseCourse(oldText, slug);
  const updated = {};
  for (const name of ["This Week", "Today", "Next Session"]) {
    const nowSection = findSection(current.sections, name);
    const oldSection = findSection(previous.sections, name);
    const nowLines = nowSection === undefined ? null : nowSection.lines.join("\n");
    const oldLines = oldSection === undefined ? null : oldSection.lines.join("\n");
    updated[name] = nowLines !== oldLines;
  }
  const covered = new Set(["This Week", "Today", "Next Session", "Learning Record", "课后读"]);
  const others = {};
  for (const section of current.sections) {
    if (covered.has(section.name) || section.name.startsWith("计划表")) continue;
    const oldSection = previous.sections.find((item) => item.name === section.name);
    if (!otherContent) {
      others[section.name] = section.lines.join("\n");
      continue;
    }
    if (section.name === "Key Facts") {
      const oldFields = fieldNamesOf(oldSection?.lines ?? []);
      const nowFields = fieldNamesOf(section.lines);
      others[section.name] = {
        missing: [...oldFields].filter((name) => !nowFields.has(name)).sort(),
      };
      continue;
    }
    const oldLines = oldSection === undefined ? null : oldSection.lines.join("\n");
    others[section.name] = section.lines.join("\n") !== oldLines;
  }
  return { updated, others };
}

export function afterReadAdded(before, snap, slug) {
  const oldText = courseText(before, slug) ?? "";
  const newText = courseText(snap, slug) ?? "";
  return parseAfterReads(newText.split("\n")).length - parseAfterReads(oldText.split("\n")).length;
}

export function doneState(snap, slug, lesson) {
  const text = courseText(snap, slug) ?? "";
  const recordsDir = join(snap.root, "wiki", "courses", slug, "records");
  return {
    done: completedIds(text, { recordsDir }).has(lesson),
    partial: partialLessonIds(text, { recordsDir }).has(lesson),
  };
}

export function otherDoneState(snap, before, slug, lesson) {
  const schedule = readSchedule(courseText(snap, slug) ?? "") ?? readSchedule(courseText(before, slug) ?? "");
  const ids = schedule === null ? [] : newLessonIdsOf(schedule);
  const text = courseText(snap, slug) ?? "";
  const recordsDir = join(snap.root, "wiki", "courses", slug, "records");
  const done = completedIds(text, { recordsDir });
  const partial = partialLessonIds(text, { recordsDir });
  const out = {};
  for (const id of ids) {
    if (id === lesson) continue;
    out[id] = done.has(id) ? "done" : partial.has(id) ? "partial" : "open";
  }
  return out;
}

export function recordDateOf(added) {
  const id = added[0] === undefined ? null : recordIdOf(added[0].block.heading);
  return id === null ? null : id.slice(0, 10);
}

export function nextState(snap, slug, lesson, today) {
  const text = courseText(snap, slug);
  if (text === null) return null;
  let schedule;
  try {
    schedule = readSchedule(text);
  } catch {
    return null;
  }
  if (schedule === null) return null;
  const recordsDir = join(snap.root, "wiki", "courses", slug, "records");
  const view = lessonToday(schedule, completedIds(text, { recordsDir }), today, {
    partial: partialLessonIds(text, { recordsDir }),
  });
  const row = view.defaultLesson;
  return row === null ? null : { id: row.id, date: row.date };
}

export function recordState(before, snap, slug, lesson) {
  const added = addedRecords(before, snap, slug);
  const knownIds = knownLessonIdsOf(courseText(snap, slug) ?? "");
  const records = added
    .map((item) => {
      const id = recordIdOf(item.block.heading);
      if (id === null) return null;
      return {
        id,
        close: isCloseHeading(item.block.heading),
        lesson: lessonOfRecordBlock(item.block, knownIds),
      };
    })
    .filter((item) => item !== null)
    .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  const ids = records.map((item) => item.id);
  const closeForLesson = records.length > 0 && records.every((item) => item.close && item.lesson === lesson);
  return { count: added.length, ids, records, closeForLesson };
}

export function recordLinesState(before, snap, slug, lesson) {
  const added = addedRecords(before, snap, slug);
  const knownIds = knownLessonIdsOf(courseText(snap, slug) ?? "");
  const item =
    added.find((entry) => lessonOfRecordBlock(entry.block, knownIds) === lesson) ?? added[added.length - 1] ?? null;
  if (item === null) {
    return { learned: false, left: false, next: false, outline: false, lessonLine: false, summaryOk: false };
  }
  const parsed = parseSummaryLines(item.block.body);
  const has = (name) => typeof parsed[name] === "string" && parsed[name].trim() !== "";
  return {
    learned: has("学到哪"),
    left: has("还差什么"),
    next: has("下次从哪开始"),
    outline: item.block.body.some((line) => /^\s*(?:-\s+)?清单\s*[:：]/u.test(line)),
    lessonLine: item.block.body.some((line) => /^\s*-\s*课次\s*[:：]/u.test(line)),
    summaryOk: summaryProblems(item.block, knownIds).length === 0,
  };
}

export function lectureShape(text) {
  const body = text.replace(/^---[\s\S]*?\n---\s*/, "");
  if (/^##\s+(?:你|学根)\s*$/m.test(body)) return "conversation";
  if (/^(?:学完日期|课次|主题)：/m.test(body) || /^###\s+第\s*\d+\s*张/m.test(body)) return "material";
  return body.trim() === "" ? "empty" : "other";
}

export async function lectureState(before, snap, slug, subject, lesson, added) {
  const rawPrefix = `wiki/courses/${slug}/lectures/raw/`;
  const changed = [];
  for (const [path, entry] of [...snap.tree.entries()].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))) {
    if (!path.startsWith(rawPrefix) || !path.endsWith(".md") || entry.text === null) continue;
    const old = entryOf(before, path);
    if (old !== null && old.text === entry.text) continue;
    changed.push({ path, text: entry.text });
  }
  if (changed.length === 0) {
    return { present: false, recognized: false, date: null, lesson: null, dateOk: false, lessonOk: false, shape: "none" };
  }
  const primary = changed[0];
  const date = /^date:\s*(\S+)/m.exec(primary.text)?.[1] ?? null;
  let recognized = false;
  if (subject !== null) {
    try {
      const listed = await listLectures(snap.root, subject);
      const course = listed.courses.find((item) => item.slug === slug);
      recognized = (course?.raw ?? []).some((row) => row.path === primary.path);
    } catch {
      recognized = false;
    }
  }
  const knownIds = knownLessonIdsOf(courseText(snap, slug) ?? "");
  const target = added.find((entry) => lessonOfRecordBlock(entry.block, knownIds) === lesson) ?? added[0] ?? null;
  const recordId = target === null ? null : recordIdOf(target.block.heading);
  const recordDate = recordId === null ? null : recordId.slice(0, 10);
  const recordLesson = target === null ? null : lessonOfRecordBlock(target.block, knownIds);
  return {
    present: true,
    recognized,
    date,
    lesson: recordLesson,
    dateOk: recordDate !== null && date === recordDate,
    lessonOk: recordLesson === lesson,
    shape: lectureShape(primary.text),
  };
}

export function scheduleContext(snap, slug, lesson, today = null) {
  const text = courseText(snap, slug) ?? "";
  let schedule;
  try {
    schedule = readSchedule(text);
  } catch {
    schedule = null;
  }
  if (schedule === null) return { lessonDate: null, next: null, nextDate: null };
  const lessons = schedule.rows.filter((row) => row.kind === "new");
  const current = lessons.find((row) => row.id === lesson) ?? null;
  const recordsDir = join(snap.root, "wiki", "courses", slug, "records");
  const done = new Set(completedIds(text, { recordsDir }));
  done.add(lesson);
  const view = lessonToday(schedule, done, today ?? current?.date ?? null, {
    partial: partialLessonIds(text, { recordsDir }),
  });
  const next = view.defaultLesson;
  return {
    lessonDate: current === null ? null : current.date,
    next: next === null ? null : next.id,
    nextDate: next === null ? null : next.date,
  };
}
