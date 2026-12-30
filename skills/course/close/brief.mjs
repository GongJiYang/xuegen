// 收课用的现成信息（issue「收课提速」）：stage --json 时随 { staging } 一起返回，
// 模型不用再自己翻课程页、周期页推算「今天哪节、第几周、记录编几号、课后读排哪天、要不要归档」。
// 只读，不写任何文件：课程页读暂存里的副本，周期/其他课程/概念目录读正式库（manifest.vault）。
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { completedIds, newLessonIdsOf, partialLessonIds, readSchedule } from "../course-schedule.mjs";
import { doneIdsInLines } from "../done-ids.mjs";
import { halfLearnedValueOf, hasUnansweredLine, lessonOfRecordBlock } from "../record-lines.mjs";
import { lessonToday } from "../course-today.mjs";
import { cycleStartOf } from "../course-cycle.mjs";
import { isArchived } from "../course-parse.mjs";
import { findCycle, loadCourses, loadElasticCycles, weekOf } from "../../cycle-plan/cycle.mjs";
import { parseToc, sectionPages } from "../../reading/book-toc.mjs";
import { lessonOutline } from "../../reading/lesson-outline.mjs";
import { rangePages } from "../after-plan.mjs";
import { formatPageList } from "../../reading/shelf-after.mjs";
import { lastRecordOf } from "../course-parse.mjs";
import { bookOf, recordBlocks, RECORD_HEADING_RE, subjectOf } from "./rules.mjs";
import { findRecordInDir, nextRecordId } from "./record-id.mjs";
import { KEEP_RECORDS } from "./archive.mjs";

export { bookOf };

const WEEK_HEADING_RE = /^###\s+(W\d+)\s+—\s+(.+?)｜(\d{4}-\d{2}-\d{2})\s*~\s*(\d{2}-\d{2}|\d{4}-\d{2}-\d{2})/;

/** 课程页里「### W2 — 标题｜起 ~ 止」行中含 today 的那一周；结束日只有 MM-DD 时补开始日的年份。 */
function weekOfPage(text, today) {
  for (const line of text.split("\n")) {
    const match = WEEK_HEADING_RE.exec(line);
    if (!match) continue;
    const from = match[3];
    const to = match[4].length === 5 ? `${from.slice(0, 4)}-${match[4]}` : match[4];
    if (from <= today && today <= to) return { label: `${match[1]} — ${match[2]}`, from, to };
  }
  return null;
}

export function lessonAndNext(text, today, cycleStart = null, recordsDir = undefined, lessonId = null) {
  const schedule = readSchedule(text);
  const archived = isArchived(text);
  if (schedule === null) {
    if (lessonId !== null) throw new Error(`排期表里没有课次 ${lessonId}；还没学的课次：无`);
    return {
      lesson: null,
      next: null,
      plannedToday: [],
      week: null,
      reason: archived ? "已停用" : null,
      hasSchedule: false,
      nextLessonId: null,
    };
  }
  const view = lessonToday(schedule, completedIds(text, { recordsDir }), today, {
    partial: partialLessonIds(text, { recordsDir }),
    archived,
    cycleStart,
  });
  let row = view.defaultLesson;
  if (lessonId !== null) {
    const named = view.rows.find((item) => item.kind === "new" && item.id === lessonId) ?? null;
    if (named === null) {
      const unlearned = view.rows.filter((item) => item.kind === "new" && !item.done).map((item) => item.id);
      throw new Error(
        `排期表里没有课次 ${lessonId}；还没学的课次：${unlearned.length === 0 ? "无" : unlearned.join("、")}`,
      );
    }
    row = named;
  }
  return {
    lesson:
      row === null
        ? null
        : {
            id: row.id,
            date: row.date,
            content: row.content,
            material: row.material,
            doneWhen: row.doneWhen,
            done: row.done === true,
          },
    next:
      view.upcoming === null
        ? null
        : { id: view.upcoming.id, date: view.upcoming.date, content: view.upcoming.content },
    plannedToday: view.plannedToday.map((item) => ({ id: item.id, date: item.date, content: item.content, done: item.done })),
    week: view.week,
    reason: archived ? "已停用" : null,
    hasSchedule: true,
    nextLessonId: view.nextLesson?.id ?? null,
  };
}

/** 取 `## <heading>` 到下一个 `## ` 之间的正文行（去空行，最多 max 行）；没有为 []。 */
function sectionLines(text, heading, max) {
  const lines = text.split("\n");
  const start = lines.findIndex((line) => line.trim() === `## ${heading}`);
  if (start === -1) return [];
  const out = [];
  for (let i = start + 1; i < lines.length; i += 1) {
    if (/^##\s/.test(lines[i])) break;
    if (lines[i].trim() === "") continue;
    out.push(lines[i]);
    if (out.length >= max) break;
  }
  return out;
}

/** 文件前 max 行（去尾部空行）；文件不存在为 null。 */
function fileLines(path, max) {
  const text = existsSync(path) ? readFileSync(path, "utf8") : null;
  if (text === null) return null;
  const lines = text.split("\n");
  while (lines.length > 0 && lines[lines.length - 1].trim() === "") lines.pop();
  return lines.slice(0, max).join("\n");
}

/** Learning Record 里最后一条记录块（标题 + 正文，最多 30 行）；没有为 null。 */
function lastRecordText(text) {
  const blocks = recordBlocks(text).filter((block) => RECORD_HEADING_RE.test(block.heading));
  if (blocks.length === 0) return null;
  const block = lastRecordOf(blocks);
  const lines = [block.heading, ...block.body];
  while (lines.length > 0 && lines[lines.length - 1].trim() === "") lines.pop();
  return lines.slice(0, 30).join("\n");
}

function afterReadOf(vault, cycle, courses, slug, today, lesson, courseText) {
  if (!cycle) return null;
  const own = courses.get(slug);
  if (!own || own.role !== "main") return null;
  if (lesson === null) return { date: today, sections: [], reason: "今天没有要上的课" };
  const book = bookOf(courseText);
  if (!book) return { date: today, sections: [], reason: "这门课没链书" };
  const abs = join(vault, "wiki", "shelf", `${book}.md`);
  const toc = parseToc(existsSync(abs) ? readFileSync(abs, "utf8") : "");
  const sections = sectionPages(toc, lesson.content);
  if (sections.length === 0) return { date: today, sections: [], reason: "目录里没有这节的页码" };
  return {
    date: today,
    sections: sections.map((s) => ({ label: s.label, pages: formatPageList(rangePages(s.from, s.to)) })),
    reason: "今天讲到哪几页就读哪几页",
  };
}

async function outlineOf(vault, slug, today, options) {
  try {
    const result = await lessonOutline(vault, slug, today, {
      lesson: options.lesson ?? null,
      runPdftohtml: options.runPdftohtml,
    });
    return {
      book: result.book,
      items: result.items,
      counts: result.counts,
      reason: result.reason,
    };
  } catch (error) {
    return {
      items: [],
      counts: null,
      reason: `抽取失败：${error instanceof Error ? error.message : String(error)}`,
    };
  }
}

/** 本科目概念目录：目录在正式库里；subject 为空时整项为 null。 */
function concepts(vault, subject) {
  if (!subject) return null;
  const rel = `wiki/knowledge/concepts/${subject}/`;
  let pages = [];
  const dir = join(vault, rel);
  if (existsSync(dir)) {
    pages = readdirSync(dir)
      .filter((name) => name.endsWith(".md"))
      .map((name) => name.slice(0, -3))
      .sort((a, b) => a.localeCompare(b, "zh-Hans-CN"));
  }
  return { dir: rel, pages };
}

export async function closeBrief(staging, manifest, today, options = {}) {
  const slug = manifest.slug;
  const courseAbs = join(staging, "wiki", "courses", `${slug}.md`);
  const text = existsSync(courseAbs) ? readFileSync(courseAbs, "utf8") : "";
  const cycleStart = cycleStartOf(join(manifest.vault, "wiki", "courses", `${slug}.md`), text, today);
  const recordsDir = join(manifest.vault, "wiki", "courses", slug, "records");
  const normal = lessonAndNext(text, today, cycleStart, recordsDir);
  const recordId = options.record ?? manifest.record ?? null;
  let lesson = normal.lesson;
  let next = normal.next;
  let briefRecord = null;
  if (recordId !== null) {
    const found = findRecordInDir(staging, slug, recordId) ?? findRecordInDir(manifest.vault, slug, recordId);
    if (found === null) throw new Error(`没有这条学习记录：${recordId}`);
    if (!found.block.heading.includes("小结待写")) throw new Error(`这条记录已经不是「小结待写」：${recordId}`);
    const schedule = readSchedule(text);
    const knownIds = schedule === null ? new Set() : new Set(newLessonIdsOf(schedule));
    const lessonId = lessonOfRecordBlock(found.block, knownIds);
    const row = schedule?.rows.find((item) => item.kind === "new" && item.id === lessonId) ?? null;
    if (row === null) throw new Error(`排期表里没有课次 ${lessonId}`);
    const done = completedIds(text, { recordsDir });
    const partial = partialLessonIds(text, { recordsDir });
    lesson = {
      id: row.id,
      date: row.date,
      content: row.content,
      material: row.material,
      doneWhen: row.doneWhen,
      done: done.has(row.id),
    };
    const view = lessonToday(schedule, done, today, { partial });
    const nextRow = view.defaultLesson;
    next = nextRow === null ? null : { id: nextRow.id, date: nextRow.date, content: nextRow.content };
    const doneIds = doneIdsInLines(found.block.body, knownIds);
    briefRecord = {
      id: recordId,
      heading: found.block.heading,
      done: lessonId === null ? doneIds.size > 0 : doneIds.has(lessonId),
      unanswered: hasUnansweredLine(found.block.body),
      left: halfLearnedValueOf(found.block.body),
    };
  }
  const { plannedToday, week: derivedWeek, reason } = normal;
  const cycle = findCycle(await loadElasticCycles(manifest.vault), today);
  const courses = cycle ? await loadCourses(manifest.vault, cycle) : new Map();
  const count = recordBlocks(text).filter((block) => RECORD_HEADING_RE.test(block.heading)).length;
  const week = derivedWeek ?? weekOfPage(text, today);
  return {
    today,
    lesson,
    next,
    plannedToday,
    reason,
    week,
    cycleWeek: week?.cycleWeek ?? (cycle ? weekOf(cycle, today) : null),
    recordId: recordId ?? nextRecordId(staging, slug, today, text),
    ...(briefRecord === null ? {} : { record: briefRecord }),
    records: { count, archiveAfterThis: recordId === null ? count + 1 > KEEP_RECORDS : count > KEEP_RECORDS },
    afterRead: afterReadOf(manifest.vault, cycle, courses, slug, today, lesson, text),
    outline: await outlineOf(manifest.vault, slug, today, { ...options, lesson: lesson?.id ?? null }),
    concepts: concepts(manifest.vault, manifest.subject),
  };
}

// 开课用的现成信息：shift --json 时随顺延结果一起返回，模型不用再整页读课程页、
// 读 profile 与科目页偏好、跑 cycle.mjs day。只读，读正式库（shift 提交完再算）。
export async function openBrief(vault, slug, today, options = {}) {
  const courseAbs = join(vault, "wiki", "courses", `${slug}.md`);
  const text = existsSync(courseAbs) ? readFileSync(courseAbs, "utf8") : "";
  const { lesson, next, plannedToday, reason, hasSchedule, nextLessonId } = lessonAndNext(
    text,
    today,
    null,
    join(vault, "wiki", "courses", slug, "records"),
    options.lesson ?? null,
  );
  const rawNextSession = sectionLines(text, "Next Session", 15).join("\n");
  const cycle = findCycle(await loadElasticCycles(vault), today);
  const courses = cycle ? await loadCourses(vault, cycle) : new Map();
  const subject = subjectOf(text);
  const subjectPrefs = subject ? sectionLines(readSubjectText(vault, subject), "讲解偏好", 15) : [];
  return {
    today,
    lesson,
    next,
    plannedToday,
    reason,
    role: courses.get(slug)?.role ?? null,
    cycleWeek: cycle ? weekOf(cycle, today) : null,
    keyFacts: sectionLines(text, "Key Facts", 15),
    nextSession: !hasSchedule || (lesson !== null && nextLessonId === lesson.id) ? rawNextSession : "",
    lastRecord: lastRecordText(text),
    preferences: {
      profile: fileLines(join(vault, "wiki", "profile.md"), 40),
      subject: subjectPrefs.length === 0 ? null : subjectPrefs.join("\n"),
    },
    afterRead: afterReadOf(vault, cycle, courses, slug, today, lesson, text),
    outline: await outlineOf(vault, slug, today, { ...options, lesson: lesson?.id ?? null }),
    book: bookOf(text),
  };
}

/** 科目页全文；不存在当空（偏好节自然为空 → null）。 */
function readSubjectText(vault, subject) {
  const abs = join(vault, "wiki", "subjects", `${subject}.md`);
  return existsSync(abs) ? readFileSync(abs, "utf8") : "";
}
