import { existsSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { findCycle, loadCourses, loadElasticCycles } from "../../cycle-plan/cycle.mjs";
import { VERIFY_ID_RE } from "../course-schedule.mjs";
import { readLearning } from "../../reading/learning.mjs";
import { localDate } from "./durable.mjs";
import { addedCompletedIds, afterSectionRows, COURSE_PAGE_MAX_LINES, coursePageLineCount, recordBlocks, RECORD_HEADING_RE } from "./rules.mjs";
import { KEEP_RECORDS } from "./archive.mjs";

export const AFTER_READ_WARNING = "主课收课还没写课后读：用 course_close after-read 写进课程页";
export const ARCHIVE_WARNING = "学习记录超过 2 条：先用 course_close archive 归档";

/** 「## 课后读」一节相比基线有没有新行（非空行按多重集比）。stagedText 为 null 当没有新行。 */
function hasNewAfterReadRows(baseText, stagedText) {
  if (stagedText === null) return false;
  const left = new Map();
  for (const row of afterSectionRows(baseText ?? "")) left.set(row, (left.get(row) ?? 0) + 1);
  for (const row of afterSectionRows(stagedText)) {
    const count = left.get(row) ?? 0;
    if (count === 0) return true;
    left.set(row, count - 1);
  }
  return false;
}

export function closeWarnings({ isMain, book, baseCourseText, courseText, learning }) {
  const warnings = [];
  if (
    learning?.afterRead === true &&
    isMain &&
    book !== null &&
    addedCompletedIds(baseCourseText, courseText ?? "").some((id) => !VERIFY_ID_RE.test(id)) &&
    !hasNewAfterReadRows(baseCourseText, courseText)
  ) {
    warnings.push(AFTER_READ_WARNING);
  }
  const records =
    courseText === null
      ? 0
      : recordBlocks(courseText).filter((block) => RECORD_HEADING_RE.test(block.heading)).length;
  if (records > KEEP_RECORDS) warnings.push(ARCHIVE_WARNING);
  if (courseText !== null) {
    const counted = coursePageLineCount(courseText);
    if (counted > COURSE_PAGE_MAX_LINES) {
      warnings.push(
        `课程页 ${counted} 行，超过 ${COURSE_PAGE_MAX_LINES} 行：旧记录归档过就不用再处理，照常提交；不要为了凑行数删内容`,
      );
    }
  }
  return warnings;
}

/**
 * check 的提醒（IO 外壳）。提醒不是校验：周期文件缺失或损坏时判不出主课，
 * 就跳过课后读提醒——绝不能让 check 因此失败。
 */
export async function gatherCloseWarnings(staging, manifest, today = localDate(), env = process.env) {
  const read = (base, rel) => {
    const file = join(base, rel);
    return existsSync(file) && statSync(file).isFile() ? readFileSync(file, "utf8") : null;
  };
  const courseRel = `wiki/courses/${manifest.slug}.md`;
  const book = manifest.book ?? null;
  let isMain = false;
  try {
    const cycle = findCycle(await loadElasticCycles(manifest.vault), today);
    const courses = cycle ? await loadCourses(manifest.vault, cycle) : new Map();
    isMain = courses.get(manifest.slug)?.role === "main";
  } catch {
    /* 判不出主课就不发课后读提醒 */
  }
  return closeWarnings({
    isMain,
    book,
    baseCourseText: read(manifest.vault, courseRel),
    courseText: read(staging, courseRel),
    learning: readLearning(env),
  });
}
