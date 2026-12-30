#!/usr/bin/env node
import { existsSync, realpathSync, statSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { subjectOf } from "./close/rules.mjs";
import {
  addedRecords,
  archiveState,
  conceptState,
  courseText,
  indexLogState,
  modesState,
  othersState,
  snapshot,
  snapshotState,
  subjectState,
} from "./close/compare-files.mjs";
import {
  afterReadAdded,
  doneState,
  lectureState,
  nextState,
  otherDoneState,
  recordDateOf,
  recordLinesState,
  recordState,
  scheduleContext,
  scheduleText,
  sectionState,
} from "./close/compare-course.mjs";

const ITEM_NAMES = {
  done: "这节课",
  "other-done": "别的课次",
  record: "新记录",
  "record-lines": "记录必备行",
  next: "下一节",
  schedule: "排期表",
  sections: "课程页各节",
  "after-read": "课后读",
  archive: "归档",
  concepts: "知识点页",
  "index-log": "索引和日志",
  subject: "科目页",
  lecture: "讲课原文",
  snapshot: "截图",
  modes: "只读权限",
  others: "其他文件",
};

export const INTENTIONAL_DIFFERENCES = [
  {
    id: "unanswered",
    when: "没答过题就点了学完了",
    why: "旧的按证据判断不打勾；新的点了学完了就打勾，并写「作答：没有，还没验证」，所以下一节也跟着往后",
    old: {
      done: { done: false, partial: true },
      next: { id: "@@lesson", date: "@@lessonDate" },
    },
    new: {
      done: { done: true, partial: false },
      next: { id: "@@next", date: "@@nextDate" },
    },
  },
  {
    id: "wrong-answer",
    when: "答了但没答对",
    why: "旧的按证据可能不打勾；新的点了学完了就打勾，没答对的照样写进记录，所以下一节也跟着往后",
    old: {
      done: { done: false, partial: true },
      next: { id: "@@lesson", date: "@@lessonDate" },
    },
    new: {
      done: { done: true, partial: false },
      next: { id: "@@next", date: "@@nextDate" },
    },
  },
  {
    id: "unfinished-sections",
    when: "还有小节没讲完就点了学完了（不是直接点小节算进某一节）",
    why: "旧的不打勾；新的打勾，没讲完的写进「还差什么」，下一节跟着往后；只有直接点小节算进某一节时才写「只学了一半」",
    old: {
      done: { done: false, partial: true },
      next: { id: "@@lesson", date: "@@lessonDate" },
    },
    new: {
      done: { done: true, partial: false },
      next: { id: "@@next", date: "@@nextDate" },
    },
  },
  {
    id: "lecture-raw",
    when: "存讲课原文",
    why: "旧的存上课对话，新的存这节的讲解卡、提问和作答",
    old: {
      lecture: { present: true, recognized: true, date: "@@recordDate", lesson: "@@lesson", dateOk: true, lessonOk: true, shape: "conversation" },
    },
    new: {
      lecture: { present: true, recognized: true, date: "@@recordDate", lesson: "@@lesson", dateOk: true, lessonOk: true, shape: "material" },
    },
  },
  {
    id: "book-check",
    when: "对照原书",
    why: "旧的收课时再翻一遍原书；新的用每张卡讲时的对照结果，没对照过的在记录里写明",
    old: { "record-lines": "收课时翻原书核对，对不上的写「更正」" },
    new: { "record-lines": "用每张卡讲时的审核结果，没对照过的写一句「第 n 张没有对照原书」" },
  },
  {
    id: "canvases",
    when: "新流程在画布上学完",
    why: "画布是新流程自己的文件，旧流程没有，不比 wiki/canvases/",
    old: { canvases: [] },
    new: { canvases: ["wiki/canvases/"] },
  },
];
function resolveTokens(value, context) {
  if (typeof value === "string" && value.startsWith("@@")) {
    const key = value.slice(2);
    return key in context ? context[key] : value;
  }
  if (Array.isArray(value)) return value.map((item) => resolveTokens(item, context));
  if (value !== null && typeof value === "object") {
    const out = {};
    for (const [key, item] of Object.entries(value)) out[key] = resolveTokens(item, context);
    return out;
  }
  return value;
}

function deepEqual(a, b) {
  if (Object.is(a, b)) return true;
  if (Array.isArray(a) || Array.isArray(b)) {
    if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false;
    return a.every((item, index) => deepEqual(item, b[index]));
  }
  if (a !== null && b !== null && typeof a === "object" && typeof b === "object") {
    const aKeys = Object.keys(a);
    const bKeys = Object.keys(b);
    if (aKeys.length !== bKeys.length) return false;
    return aKeys.every((key) => Object.prototype.hasOwnProperty.call(b, key) && deepEqual(a[key], b[key]));
  }
  return false;
}

function expectedFor(item, context) {
  if (item.same) return true;
  for (const rule of INTENTIONAL_DIFFERENCES) {
    if (!(item.id in rule.old) || !(item.id in rule.new)) continue;
    const oldExpected = resolveTokens(rule.old[item.id], context);
    const newExpected = resolveTokens(rule.new[item.id], context);
    if (deepEqual(item.old, oldExpected) && deepEqual(item.new, newExpected)) return true;
  }
  return false;
}

function makeItem(id, oldValue, newValue, context) {
  const item = { id, name: ITEM_NAMES[id], old: oldValue, new: newValue, same: deepEqual(oldValue, newValue), expected: false };
  item.expected = expectedFor(item, context);
  return item;
}

export async function compareFinish(beforeRoot, oldRoot, newRoot, { slug, lesson, otherContent = false }) {
  const before = snapshot(beforeRoot);
  const oldSnap = snapshot(oldRoot);
  const newSnap = snapshot(newRoot);
  const beforeText = courseText(before, slug);
  const oldText = courseText(oldSnap, slug);
  const newText = courseText(newSnap, slug);
  if (beforeText === null || oldText === null || newText === null) throw new Error(`没有这门课：wiki/courses/${slug}.md`);
  const subject = subjectOf(beforeText) ?? subjectOf(newText);
  const addedOld = addedRecords(before, oldSnap, slug);
  const addedNew = addedRecords(before, newSnap, slug);
  const recordDate = recordDateOf(addedNew) ?? recordDateOf(addedOld);
  const lessonInfo = scheduleContext(before, slug, lesson, recordDate);
  const context = {
    lesson,
    lessonDate: lessonInfo.lessonDate,
    next: lessonInfo.next,
    nextDate: lessonInfo.nextDate,
    recordDate,
  };
  const today = recordDate ?? lessonInfo.lessonDate;
  const values = [];
  values.push(["done", doneState(oldSnap, slug, lesson), doneState(newSnap, slug, lesson)]);
  values.push(["other-done", otherDoneState(oldSnap, before, slug, lesson), otherDoneState(newSnap, before, slug, lesson)]);
  values.push(["record", recordState(before, oldSnap, slug, lesson), recordState(before, newSnap, slug, lesson)]);
  values.push(["record-lines", recordLinesState(before, oldSnap, slug, lesson), recordLinesState(before, newSnap, slug, lesson)]);
  values.push(["next", nextState(oldSnap, slug, lesson, today), nextState(newSnap, slug, lesson, today)]);
  values.push(["schedule", scheduleText(oldSnap, slug), scheduleText(newSnap, slug)]);
  values.push([
    "sections",
    sectionState(before, oldSnap, slug, { otherContent }),
    sectionState(before, newSnap, slug, { otherContent }),
  ]);
  values.push(["after-read", afterReadAdded(before, oldSnap, slug), afterReadAdded(before, newSnap, slug)]);
  values.push(["archive", archiveState(before, oldSnap, slug), archiveState(before, newSnap, slug)]);
  values.push([
    "concepts",
    conceptState(before, oldSnap, subject, { otherContent }),
    conceptState(before, newSnap, subject, { otherContent }),
  ]);
  values.push([
    "index-log",
    indexLogState(before, oldSnap, { otherContent, subject }),
    indexLogState(before, newSnap, { otherContent, subject }),
  ]);
  values.push(["subject", subjectState(before, oldSnap, subject), subjectState(before, newSnap, subject)]);
  values.push([
    "lecture",
    await lectureState(before, oldSnap, slug, subject, lesson, addedOld),
    await lectureState(before, newSnap, slug, subject, lesson, addedNew),
  ]);
  values.push(["snapshot", snapshotState(before, oldSnap, slug), snapshotState(before, newSnap, slug)]);
  values.push(["modes", modesState(oldSnap, slug), modesState(newSnap, slug)]);
  values.push(["others", othersState(before, oldSnap, slug, subject), othersState(before, newSnap, slug, subject)]);
  const items = values.map(([id, oldValue, newValue]) => makeItem(id, oldValue, newValue, context));
  return { items, ok: items.every((item) => item.expected) };
}

function cell(value) {
  const text = typeof value === "string" ? value : JSON.stringify(value);
  const clean = text === undefined ? "" : text.replace(/\n/g, "\\n").replace(/\|/g, "\\|");
  return clean.length > 120 ? `${clean.slice(0, 117)}...` : clean;
}

export function tableText(result) {
  const lines = ["| id | 项 | 旧 | 新 | 一样 | 符合预期 |", "|---|---|---|---|---|---|"];
  for (const item of result.items) {
    lines.push(
      `| ${item.id} | ${item.name} | ${cell(item.old)} | ${cell(item.new)} | ${item.same ? "是" : "否"} | ${item.expected ? "是" : "否"} |`,
    );
  }
  lines.push(result.ok ? "结果：清单以外没有不同" : "结果：有清单以外或没对上的不同");
  return lines.join("\n");
}

function usage() {
  return "用法：node compare-finish.mjs <点之前的库> <走旧的以后的库> <走新的以后的库> --slug <slug> --lesson <课次> [--other-content] [--json]";
}

function fail(message) {
  process.stderr.write(`compare-finish: ${message}\n`);
  process.exit(1);
}

function parseArgs(argv) {
  const positional = [];
  const flags = {};
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--json") {
      flags.json = true;
      continue;
    }
    if (arg === "--other-content") {
      flags.otherContent = true;
      continue;
    }
    if (arg.startsWith("--")) {
      flags[arg.slice(2)] = argv[i + 1];
      i += 1;
      continue;
    }
    positional.push(arg);
  }
  return { positional, flags };
}

function isMain() {
  try {
    return realpathSync(fileURLToPath(import.meta.url)) === realpathSync(process.argv[1] ?? "");
  } catch {
    return false;
  }
}

if (isMain()) {
  const { positional, flags } = parseArgs(process.argv.slice(2));
  if (positional.length !== 3 || !flags.slug || !flags.lesson) fail(usage());
  for (const dir of positional) {
    if (!existsSync(dir) || !statSync(dir).isDirectory()) fail(`库目录不存在：${dir}`);
  }
  try {
    const result = await compareFinish(resolve(positional[0]), resolve(positional[1]), resolve(positional[2]), {
      slug: flags.slug,
      lesson: flags.lesson,
      otherContent: flags.otherContent === true,
    });
    process.stdout.write(`${flags.json ? `${JSON.stringify(result, null, 2)}\n` : `${tableText(result)}\n`}`);
    if (!result.ok) process.exitCode = 1;
  } catch (error) {
    fail(error instanceof Error ? error.message : String(error));
  }
}
