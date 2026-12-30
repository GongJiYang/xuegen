import { existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { completedIds, newLessonIdsOf, partialLessonIds, readSchedule } from "../course-schedule.mjs";
import { doneIdsInLines } from "../done-ids.mjs";
import { recordIdOf } from "../record-summary.mjs";
import {
  doneLine,
  halfLearnedLine,
  lessonOfRecordBlock,
  unansweredLine,
} from "../record-lines.mjs";
import { KEEP_RECORDS, archiveStaging } from "./archive.mjs";
import { localDate } from "./durable.mjs";
import { insertRecord, localTime, nextLessonFrom, resolveLesson } from "./end.mjs";
import { fail } from "./fail.mjs";
import { isJjRepo } from "./jj.mjs";
import { nextRecordId } from "./record-id.mjs";
import { recordBlocks } from "./rules.mjs";
import { commitInternal, gatherCheck, stageInternal } from "./staging.mjs";

export function findExistingFinish(text, lessonId, knownIds = null) {
  for (const block of recordBlocks(text)) {
    if (!block.heading.includes("小结待写")) continue;
    const record = recordIdOf(block.heading);
    if (record === null) continue;
    if (lessonOfRecordBlock(block, knownIds) !== lessonId) continue;
    if (!doneIdsInLines(block.body, null).has(lessonId)) continue;
    return { record, heading: block.heading, block };
  }
  return null;
}

export function finishStaged(staging, today, time, lessonId, { unanswered = false, left = null } = {}) {
  if (lessonId === null || lessonId === undefined) throw new Error("finish 需要 --lesson <课次>");
  const { manifest, file, text, schedule, recordsDir, done, lesson } = resolveLesson(staging, today, lessonId);
  const record = nextRecordId(staging, manifest.slug, today, text);
  const heading = `### ${record}（下课：${lesson.id} · 小结待写）`;
  const half = left !== null;
  const bodyLines = [];
  if (!half) bodyLines.push(doneLine(lesson.id), "");
  bodyLines.push(`- 课次：${lesson.id}（${lesson.content}）。${time} 点了学完了；小结和仍待验证由学根补写。`);
  if (half) bodyLines.push(halfLearnedLine(left));
  if (unanswered) bodyLines.push(unansweredLine());
  const nextText = insertRecord(text, heading, bodyLines.join("\n"));
  writeFileSync(file, nextText);
  const remaining = new Set(done);
  if (!half) remaining.add(lesson.id);
  const partialAfter = partialLessonIds(nextText, { recordsDir });
  if (!half) partialAfter.delete(lesson.id);
  const next = nextLessonFrom(schedule, remaining, partialAfter, today);
  return {
    record,
    heading,
    lesson: { id: lesson.id, content: lesson.content },
    done: !half,
    next: !half && next?.id === lesson.id ? null : next,
  };
}

export function cmdFinish(vaultArg, slug, workspaceArg, flags, json) {
  const vault = resolve(vaultArg ?? fail("finish 需要 <vault>"));
  const workspace = resolve(workspaceArg ?? fail("finish 需要 --workspace <工作区>"));
  if (!slug) fail("finish 需要 <slug>");
  if (flags.lesson === undefined) fail("finish 需要 --lesson <课次>");
  if (flags.today && !/^\d{4}-\d{2}-\d{2}$/.test(flags.today)) fail("--today 要写成 YYYY-MM-DD");
  if (flags.time !== undefined && !/^([01]\d|2[0-3]):[0-5]\d$/.test(flags.time)) fail("--time 要写成 HH:MM");
  let left = null;
  if (flags.left !== undefined) {
    if (typeof flags.left !== "string" || flags.left.trim() === "" || /[\r\n]/.test(flags.left)) {
      fail("--left 不能为空，也不能含换行");
    }
    left = flags.left.trim();
  }
  const unanswered = flags.unanswered === true;
  const today = flags.today ?? localDate();
  const time = flags.time ?? localTime();
  const courseRel = `wiki/courses/${slug}.md`;
  const courseAbs = join(vault, courseRel);
  if (!existsSync(courseAbs)) fail(`没有这门课：${courseRel}`);
  const courseText = readFileSync(courseAbs, "utf8");
  const schedule = readSchedule(courseText);
  const rows = schedule?.rows ?? [];
  const found = rows.find((item) => item.kind === "new" && item.id === flags.lesson) ?? null;
  const recordsDir = join(vault, "wiki", "courses", slug, "records");
  if (found === null) {
    const done = completedIds(courseText, { recordsDir });
    const unlearned = rows.filter((item) => item.kind === "new" && !done.has(item.id)).map((item) => item.id);
    fail(
      `排期表里没有课次 ${flags.lesson}；还没学的课次：${unlearned.length === 0 ? "无" : unlearned.join("、")}`,
    );
  }
  const knownIds = schedule === null ? new Set() : new Set(newLessonIdsOf(schedule));
  const existing = findExistingFinish(courseText, flags.lesson, knownIds);
  if (existing !== null) {
    const done = completedIds(courseText, { recordsDir });
    const partial = partialLessonIds(courseText, { recordsDir });
    const next = nextLessonFrom(schedule, done, partial, today);
    const out = {
      ok: true,
      slug,
      record: existing.record,
      heading: existing.heading,
      lesson: { id: found.id, content: found.content },
      done: true,
      next: next?.id === found.id ? null : next,
      existing: true,
      undoable: isJjRepo(vault),
    };
    if (json) process.stdout.write(`${JSON.stringify(out)}\n`);
    else process.stdout.write(`已学完了：${found.id}（这条记录已在）\n`);
    return;
  }
  const staging = stageInternal(vault, slug, workspace, { allowPending: true });
  let finished;
  try {
    finished = finishStaged(staging, today, time, flags.lesson, { unanswered, left });
    archiveStaging(staging, KEEP_RECORDS);
  } catch (error) {
    rmSync(staging, { recursive: true, force: true });
    throw error;
  }
  const { result } = gatherCheck(staging);
  if (!result.ok) {
    const lines = result.problems.map((p) => `  ${p.path}: [${p.kind}] ${p.detail}`).join("\n");
    rmSync(staging, { recursive: true, force: true });
    fail(`校验未通过（什么都不写）：\n${lines}`);
  }
  const committed = commitInternal(staging, "下课", today);
  const out = {
    ok: true,
    slug,
    record: finished.record,
    heading: finished.heading,
    lesson: finished.lesson,
    done: finished.done,
    next: finished.next,
    existing: false,
    undoable: committed.jj === "ok",
  };
  if (json) {
    process.stdout.write(`${JSON.stringify(out)}\n`);
    return;
  }
  const next = out.next === null ? "" : `；下一节 ${out.next.id} ${out.next.date.slice(5)}`;
  if (out.done) process.stdout.write(`已学完了：${out.lesson.id}，已打勾${next}\n`);
  else process.stdout.write(`已记下学了一半：${out.lesson.id}，还没打勾${next}\n`);
}
