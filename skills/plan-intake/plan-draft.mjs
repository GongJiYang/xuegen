#!/usr/bin/env node
import { readFile, readdir, writeFile, unlink } from "node:fs/promises";
import { realpathSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { parseToc } from "../reading/book-toc.mjs";
import { findCycle, loadCycles, parseRoute } from "../cycle-plan/cycle.mjs";
import { jjCommit } from "../course/close/jj.mjs";

export const LESSON_BUDGET = 30;
export const DIFFICULTY_FACTORS = { light: 0.7, normal: 1.0, hard: 1.3 };
const DAYS = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];
const WEEKDAY_ZH = ["周日", "周一", "周二", "周三", "周四", "周五", "周六"];
const PLACES = ["route", "now", "shelf"];
const PRACTICES = ["book", "list", "tutor"];

// ---- 纯函数 ----

function isDate(text) {
  if (typeof text !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(text)) return false;
  const time = Date.parse(`${text}T00:00:00Z`);
  if (Number.isNaN(time)) return false;
  return new Date(time).toISOString().slice(0, 10) === text;
}

function localDate() {
  const now = new Date();
  const pad = (n) => String(n).padStart(2, "0");
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

function daysBetween(from, to) {
  return Math.round(
    (Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000,
  );
}

/** JSON.parse + 字段校验；不合法抛 Error（中文消息，带 name 与字段名）。 */
export function parseDraft(text, name = "草稿") {
  let data;
  try {
    data = JSON.parse(text);
  } catch (error) {
    throw new Error(`${name} 不是合法 JSON：${error instanceof Error ? error.message : String(error)}`);
  }
  if (data === null || typeof data !== "object" || Array.isArray(data)) {
    throw new Error(`${name} 必须是 JSON 对象`);
  }
  if (typeof data.title !== "string" || data.title.trim() === "") {
    throw new Error(`${name} 缺少 title`);
  }
  const source = data.source;
  if (source === null || typeof source !== "object" || Array.isArray(source)) {
    throw new Error(`${name} 缺少 source`);
  }
  if (!["book", "course", "syllabus"].includes(source.type)) {
    throw new Error(`${name} 的 source.type 不认识：${source.type}`);
  }
  if (typeof source.ref !== "string" || source.ref.trim() === "") {
    throw new Error(`${name} 的 source 缺少 ref`);
  }
  if (!(source.shelf === null || typeof source.shelf === "string")) {
    throw new Error(`${name} 的 source.shelf 必须是字符串或 null`);
  }
  const subject = data.subject;
  if (subject === null || typeof subject !== "object" || Array.isArray(subject)) {
    throw new Error(`${name} 缺少 subject`);
  }
  if (typeof subject.id !== "string" || subject.id.trim() === "") {
    throw new Error(`${name} 的 subject 缺少 id`);
  }
  if (typeof subject.name !== "string" || subject.name.trim() === "") {
    throw new Error(`${name} 的 subject 缺少 name`);
  }
  if (!PLACES.includes(data.place)) {
    throw new Error(`${name} 的 place 不认识：${data.place}`);
  }
  if (data.place === "route") {
    if (typeof data.routeCycle !== "string" || !/^C\d+$/.test(data.routeCycle)) {
      throw new Error(`${name} 的 routeCycle 缺失或不是 C\\d+`);
    }
  } else if (data.routeCycle !== null && data.routeCycle !== undefined) {
    if (typeof data.routeCycle !== "string" || !/^C\d+$/.test(data.routeCycle)) {
      throw new Error(`${name} 的 routeCycle 不对：${data.routeCycle}`);
    }
  }
  if (!Array.isArray(data.days) || data.days.length === 0) {
    throw new Error(`${name} 缺少 days`);
  }
  for (const day of data.days) {
    if (!DAYS.includes(day)) throw new Error(`${name} 的 days 里有不认识的星期：${day}`);
  }
  if (!(data.deadline === null || data.deadline === undefined || isDate(data.deadline))) {
    throw new Error(`${name} 的 deadline 必须是 YYYY-MM-DD 或 null`);
  }
  if (!(data.chapters === null || data.chapters === undefined || Array.isArray(data.chapters))) {
    throw new Error(`${name} 的 chapters 必须是数组或 null`);
  }
  if (!(data.toc === null || data.toc === undefined || Array.isArray(data.toc))) {
    throw new Error(`${name} 的 toc 必须是数组或 null`);
  }
  if (!(data.lessons === null || data.lessons === undefined || Array.isArray(data.lessons))) {
    throw new Error(`${name} 的 lessons 必须是数组或 null`);
  }
  if (data.lessons != null) {
    for (const lesson of data.lessons) {
      if (lesson === null || typeof lesson !== "object" || Array.isArray(lesson)) {
        throw new Error(`${name} 的 lessons 每一项必须是对象`);
      }
      if (typeof lesson.title !== "string" || lesson.title.trim() === "") {
        throw new Error(`${name} 的 lessons 缺少 title`);
      }
      if (!Number.isInteger(lesson.from) || !Number.isInteger(lesson.to)) {
        throw new Error(`${name} 的 lessons 缺少 from / to`);
      }
    }
  }
  if (data.bookFactor !== null && data.bookFactor !== undefined) {
    const factor = data.bookFactor;
    if (typeof factor !== "number" || !Number.isFinite(factor) || factor < 0.3 || factor > 1.5) {
      throw new Error(`${name} 的 bookFactor 要在 0.3–1.5`);
    }
  }
  if (data.difficulty !== null && data.difficulty !== undefined) {
    const table = data.difficulty;
    if (typeof table !== "object" || Array.isArray(table)) {
      throw new Error(`${name} 的 difficulty 必须是对象`);
    }
    for (const [key, value] of Object.entries(table)) {
      if (!Object.hasOwn(DIFFICULTY_FACTORS, value)) {
        throw new Error(`${name} 的 difficulty 里 ${key} 的难度不认识：${value}`);
      }
    }
  }
  if (data.split !== null && data.split !== undefined) {
    const table = data.split;
    if (typeof table !== "object" || Array.isArray(table)) {
      throw new Error(`${name} 的 split 必须是对象`);
    }
    for (const [key, value] of Object.entries(table)) {
      if (!Number.isInteger(value) || value < 1) {
        throw new Error(`${name} 的 split 里 ${key} 要写正整数（1 为不拆）`);
      }
    }
  }
  if (data.practice !== null && data.practice !== undefined && !PRACTICES.includes(data.practice)) {
    throw new Error(`${name} 的 practice 不认识：${data.practice}`);
  }
  const gaps = data.gaps ?? [];
  if (!Array.isArray(gaps) || gaps.some((gap) => typeof gap !== "string")) {
    throw new Error(`${name} 的 gaps 必须是字符串数组`);
  }
  const { new: isNew = false, layer = null, why = "" } = subject;
  if (typeof (why ?? "") !== "string") throw new Error(`${name} 的 subject.why 必须是字符串`);
  const { routeCycle = null, deadline = null, practice = null } = data;
  return { ...data, subject: { ...subject, new: isNew === true, layer, why: why ?? "" }, routeCycle, deadline, practice, gaps };
}

function sectionPages(section) {
  return section.to - section.from + 1;
}

function sectionTitle(chapter, sections) {
  if (sections.length === 1) return `${chapter.label} ${sections[0].label}`;
  const first = sections[0].label;
  const last = sections[sections.length - 1].label.replace(/^§/, "");
  return `${chapter.label} ${first}–${last}`;
}

/** 按目录估课次与待定的超预算节／章；chapters 为 null 表示全部章，按目录顺序。 */
export function estimatePlan(toc, chapters, options = {}) {
  const list = Array.isArray(toc) ? toc : [];
  const bookFactor = options.bookFactor ?? 1;
  const difficulty = options.difficulty ?? {};
  const splitTable = options.split ?? {};
  const wanted = chapters === null || chapters === undefined ? null : new Set(chapters);
  const picked = list.filter((chapter) => wanted === null || wanted.has(chapter.label));
  const lessons = [];
  const oversize = [];
  let seq = 0;
  const push = (title, from, to, weight) => {
    seq += 1;
    lessons.push({ id: `D${seq}`, title, from, to, weight: Math.round(weight) });
  };
  const factorOf = (sectionLabel, chapterLabel) =>
    bookFactor * DIFFICULTY_FACTORS[difficulty[sectionLabel] ?? difficulty[chapterLabel] ?? "normal"];
  const slice = (title, from, to, weight, factor, label) => {
    const pages = to - from + 1;
    let n = 1;
    if (weight > LESSON_BUDGET) {
      const given = splitTable[label];
      if (given === undefined) oversize.push({ label, weight: Math.round(weight) });
      else n = given;
    }
    const base = Math.floor(pages / n);
    const extra = pages % n;
    let cursor = from;
    for (let i = 0; i < n; i += 1) {
      const size = base + (i < extra ? 1 : 0);
      const end = i === n - 1 ? to : cursor + size - 1;
      push(n === 1 ? title : `${title}（${i + 1}/${n}）`, cursor, end, size * factor);
      cursor = end + 1;
    }
  };
  for (const chapter of picked) {
    const sections = Array.isArray(chapter.sections) ? chapter.sections : [];
    if (sections.length > 0) {
      let group = [];
      let groupWeight = 0;
      const flush = () => {
        if (group.length === 0) return;
        push(sectionTitle(chapter, group), group[0].from, group[group.length - 1].to, groupWeight);
        group = [];
        groupWeight = 0;
      };
      for (const section of sections) {
        const factor = factorOf(section.label, chapter.label);
        const weight = sectionPages(section) * factor;
        if (group.length > 0 && groupWeight + weight > LESSON_BUDGET) flush();
        if (weight > LESSON_BUDGET) {
          slice(`${chapter.label} ${section.label}`, section.from, section.to, weight, factor, section.label);
          continue;
        }
        group.push(section);
        groupWeight += weight;
      }
      flush();
      continue;
    }
    const pages = chapter.to - chapter.from + 1;
    const factor = factorOf(chapter.label, chapter.label);
    slice(chapter.label, chapter.from, chapter.to, pages * factor, factor, chapter.label);
  }
  return { lessons, oversize };
}

/** 课次数组；拆几次由草稿 split 定，没写的超预算节／章见 estimatePlan 的 oversize。 */
export function estimateLessons(toc, chapters, options = {}) {
  return estimatePlan(toc, chapters, options).lessons;
}

function subjectShortName(cycle, subject) {
  if (cycle && cycle.subjects && cycle.subjects[subject]) return cycle.subjects[subject];
  return subject ?? "主项";
}

/** 体检：{ lessons, weeks, problems }。ctx = { today, cycle }。 */
export function draftReport(draft, ctx) {
  const today = ctx && ctx.today ? ctx.today : localDate();
  const cycle = ctx ? ctx.cycle : null;
  const toc = Array.isArray(draft.toc) ? draft.toc : [];
  const plan =
    draft.lessons != null
      ? { lessons: draft.lessons, oversize: [] }
      : toc.length === 0
        ? { lessons: [], oversize: [] }
        : estimatePlan(toc, draft.chapters ?? null, {
            bookFactor: draft.bookFactor ?? 1,
            difficulty: draft.difficulty ?? {},
            split: draft.split ?? {},
          });
  const lessons = plan.lessons;
  const oversize = plan.oversize;
  const days = Array.isArray(draft.days) ? draft.days : [];
  const weeks = lessons.length === 0 ? null : Math.ceil(lessons.length / days.length);
  const problems = [];
  const dayProblems = [];

  if (lessons.length === 0) {
    problems.push("没有目录，估不出课次：书页补「## 目录」或在草稿里写 lessons");
  }

  for (const item of oversize) {
    problems.push(
      `${item.label} 约 ${item.weight} 当量页，超过 ${LESSON_BUDGET}：` +
        `读这一节原文按难度定拆成几次（草稿 split 里写 "${item.label}": n，1 为不拆）`,
    );
  }

  if (draft.deadline !== null && draft.deadline !== undefined && weeks !== null) {
    const available = Math.floor(daysBetween(today, draft.deadline) / 7);
    if (weeks > available) {
      problems.push(`${lessons.length} 次课要 ${weeks} 周，截止前只有 ${available} 周`);
    }
  }

  if (draft.place === "now" && cycle !== null && cycle !== undefined) {
    for (const day of days) {
      const index = DAYS.indexOf(day);
      if (index === -1) continue;
      const slot = cycle.template ? cycle.template[index] : null;
      if (slot && slot.type === "深度") {
        dayProblems.push(
          `${WEEKDAY_ZH[index]}是主攻日（${subjectShortName(cycle, slot.subject)}），会和主项抢时间`,
        );
      }
    }
  }

  problems.push(...dayProblems);
  return { lessons, weeks, problems, dayProblems, oversize };
}

// ---- 读库 ----

function draftsDir(vault) {
  return join(vault, "wiki", "plans", ".drafts");
}

function draftFile(vault, slug) {
  return join(draftsDir(vault), `${slug}.json`);
}

async function loadReport(vault, slug, ctx, place = null) {
  let text;
  try {
    text = await readFile(draftFile(vault, slug), "utf8");
  } catch {
    throw new Error(`没有草稿 ${slug}`);
  }
  const draft = parseDraft(text, slug);
  const effective = place === null ? draft : { ...draft, place };
  let toc = effective.toc ?? null;
  let missingShelf = null;
  if (toc === null && effective.source.shelf !== null) {
    try {
      const page = await readFile(join(vault, "wiki", "shelf", `${effective.source.shelf}.md`), "utf8");
      toc = parseToc(page);
    } catch {
      missingShelf = effective.source.shelf;
      toc = [];
    }
  }
  const report = draftReport({ ...effective, toc }, ctx);
  if (missingShelf !== null) {
    const message = `书房里没有 ${missingShelf}`;
    report.problems.splice(report.lessons.length === 0 ? 1 : 0, 0, message);
  }
  return { slug, ...effective, report };
}

async function currentCycle(vault, today) {
  const cycles = await loadCycles(vault);
  return findCycle(cycles, today);
}

function reportLine(entry) {
  const report = entry.report;
  const lessons = report.lessons.length;
  const weeks = report.weeks === null ? "?" : report.weeks;
  const head = `《${entry.title}》 · ${entry.place} · ${lessons} 次课 / ${weeks} 周`;
  return [head, ...report.problems.map((problem) => `  问题：${problem}`)].join("\n");
}

// ---- 写路线页 ----

export function practiceText(practice) {
  if (practice === "book") return "书里的习题";
  if (practice === "list") return "题单";
  if (practice === "tutor") return "学根出题";
  return "—";
}

function mainline(entry) {
  const link =
    entry.source.shelf !== null ? `[[shelf/${entry.source.shelf}]]` : entry.source.ref;
  return `${entry.title}· ${link}`;
}

function materialRow(entry, report) {
  const cells = [
    entry.subject.name,
    entry.routeCycle,
    mainline(entry),
    practiceText(entry.practice ?? null),
    `约 ${report.lessons.length} 次课`,
  ];
  return `| ${cells.join(" | ")} |`;
}

function splitRow(line) {
  return line
    .trim()
    .replace(/^\|/, "")
    .replace(/\|$/, "")
    .split(/(?<!\\)\|/)
    .map((cell) => cell.trim());
}

const MATERIAL_HEADER = "| 科目 | 周期 | 主线 | 练习 | 课次 |";
const MATERIAL_SEP = "|---|---|---|---|---|";

export function upsertMaterialRow(text, entry, report) {
  const row = materialRow(entry, report);
  const subject = entry.subject.name;
  const lines = text.split("\n");
  const head = lines.findIndex((line) => /^##\s+资料\s*$/.test(line));
  if (head === -1) {
    const block = ["## 资料", "", MATERIAL_HEADER, MATERIAL_SEP, row, ""];
    const log = lines.findIndex((line) => /^##\s+Log\s*$/.test(line));
    if (log !== -1) {
      const before = log === 0 || lines[log - 1].trim() === "" ? [] : [""];
      lines.splice(log, 0, ...before, ...block);
    } else {
      if (lines.length > 0 && lines[lines.length - 1].trim() !== "") lines.push("");
      lines.push(...block);
    }
    return lines.join("\n");
  }
  let end = lines.length;
  for (let i = head + 1; i < lines.length; i += 1) {
    if (/^##\s/.test(lines[i])) {
      end = i;
      break;
    }
  }
  let matched = -1;
  let lastRow = -1;
  for (let i = head + 1; i < end; i += 1) {
    if (!lines[i].trim().startsWith("|")) continue;
    lastRow = i;
    if (splitRow(lines[i])[0] === subject) matched = i;
  }
  if (matched !== -1) {
    lines[matched] = row;
  } else if (lastRow !== -1) {
    lines.splice(lastRow + 1, 0, row);
  } else {
    const block = [MATERIAL_HEADER, MATERIAL_SEP, row];
    if (lines[head + 1] !== undefined && lines[head + 1].trim() === "") {
      lines.splice(head + 2, 0, ...block);
    } else {
      lines.splice(head + 1, 0, "", ...block);
    }
  }
  return lines.join("\n");
}

// ---- CLI ----

function fail(message, code = 1) {
  process.stderr.write(`plan-draft: ${message}\n`);
  process.exit(code);
}

function output(options, data, render) {
  if (options.json) {
    process.stdout.write(`${JSON.stringify(data)}\n`);
    return;
  }
  const text = typeof render === "function" ? render() : render;
  process.stdout.write(`${text}\n`);
}

function usage() {
  return [
    "做计划草稿：估课次、体检、列出、丢弃，并按「路线」写 ## 资料（plan-draft）",
    "",
    "用法：",
    "  node plan-draft.mjs list   <库根> [--today YYYY-MM-DD] [--json]",
    "  node plan-draft.mjs show   <库根> <slug> [--today YYYY-MM-DD] [--json]",
    "  node plan-draft.mjs accept <库根> <slug> [--place route] [--today YYYY-MM-DD] [--json]",
    "  node plan-draft.mjs drop   <库根> <slug> [--json]",
    "",
    "草稿放 <库根>/wiki/plans/.drafts/<slug>.json。accept 只写「按路线」：",
    "往 wiki/cycles/route.md 的 ## 资料 表按科目名增改一行，不碰 ## Cycles。",
    "「现在就学」「只放进书房」由 plan-intake 技能接手。",
    "",
    "选项：",
    "  --place route       accept 时把草稿当 place: route 体检和写入（不先改草稿；routeCycle 要有）",
    "  --today YYYY-MM-DD  注入「今天」（测试用），默认本地日期",
    "  --json              输出机器可读结果",
  ].join("\n");
}

function parseArgs(argv) {
  const positional = [];
  const options = {};
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (token === "--json") {
      options.json = true;
    } else if (token === "--today") {
      options.today = argv[i + 1];
      i += 1;
    } else if (token.startsWith("--today=")) {
      options.today = token.slice("--today=".length);
    } else if (token === "--place") {
      const value = argv[i + 1];
      if (value === undefined || value.startsWith("--")) fail("--place 需要值", 2);
      options.place = value;
      i += 1;
    } else if (token.startsWith("--place=")) {
      options.place = token.slice("--place=".length);
    } else if (token.startsWith("--")) {
      fail(`未知选项：${token}`, 2);
    } else {
      positional.push(token);
    }
  }
  return { positional, options };
}

async function commandList(vault, options, today) {
  const cycle = await currentCycle(vault, today);
  const ctx = { today, cycle };
  let names = [];
  try {
    names = await readdir(draftsDir(vault));
  } catch {
    names = [];
  }
  const slugs = names
    .filter((name) => name.endsWith(".json") && !name.startsWith("."))
    .map((name) => name.slice(0, -".json".length))
    .sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  const entries = [];
  for (const slug of slugs) {
    try {
      entries.push(await loadReport(vault, slug, ctx));
    } catch (error) {
      entries.push({ slug, error: error instanceof Error ? error.message : String(error) });
    }
  }
  output(options, entries, () =>
    entries.length === 0
      ? "没有课程草稿。"
      : entries
          .map((entry) => (entry.error ? `${entry.slug}：${entry.error}` : reportLine(entry)))
          .join("\n"),
  );
}

async function commandShow(vault, slug, options, today) {
  const cycle = await currentCycle(vault, today);
  const entry = await loadReport(vault, slug, { today, cycle });
  output(options, entry, () => reportLine(entry));
}

async function commandAccept(vault, slug, options, today) {
  const cycle = await currentCycle(vault, today);
  const entry = await loadReport(vault, slug, { today, cycle }, options.place ?? null);
  if (options.place === "route" && (entry.routeCycle === null || entry.routeCycle === undefined || entry.routeCycle === "")) {
    fail("这份草稿没有写路线里的周期，不能按路线记");
  }
  const report = entry.report;
  if (report.problems.length > 0) {
    for (const problem of report.problems) process.stderr.write(`plan-draft: ${problem}\n`);
    process.exit(1);
  }
  if (entry.place !== "route") {
    fail(`${entry.place} 由 plan-intake 技能接手（总控），脚本只写「按路线」`);
  }

  const routeFile = join(vault, "wiki", "cycles", "route.md");
  let text;
  try {
    text = await readFile(routeFile, "utf8");
  } catch {
    fail("没有 wiki/cycles/route.md");
  }
  try {
    parseRoute(text);
  } catch (error) {
    fail(error instanceof Error ? error.message : String(error));
  }
  const updated = upsertMaterialRow(text, entry, report);
  try {
    parseRoute(updated);
  } catch (error) {
    fail(`路线页改完解析失败：${error instanceof Error ? error.message : String(error)}`);
  }
  await writeFile(routeFile, updated, "utf8");
  await unlink(draftFile(vault, slug));
  const jj = jjCommit(vault, `计划 ${slug} ${today}`, [
    "wiki/cycles/route.md",
    `wiki/plans/.drafts/${slug}.json`,
  ]);
  const data = {
    ok: true,
    slug,
    place: "route",
    subject: entry.subject.name,
    lessons: report.lessons.length,
    jj,
  };
  output(options, data, () =>
    `计划 ${slug}：${entry.subject.name} 已写进路线（${report.lessons.length} 次课）` +
    (jj === "ok" ? "，已提交" : jj === "skipped" ? "" : `（jj ${jj}）`),
  );
}

async function commandDrop(vault, slug, options) {
  let dropped = true;
  try {
    await unlink(draftFile(vault, slug));
  } catch {
    dropped = false;
  }
  output(options, { ok: true, slug, dropped }, () =>
    dropped ? `已删掉草稿 ${slug}。` : `没有草稿 ${slug}。`,
  );
}

async function main() {
  const raw = process.argv.slice(2);
  if (raw.length === 0 || raw[0] === "--help" || raw[0] === "-h") {
    process.stdout.write(`${usage()}\n`);
    return;
  }
  const command = raw[0];
  const { positional, options } = parseArgs(raw.slice(1));
  if (options.place !== undefined) {
    if (command !== "accept") fail("--place 只能给 accept", 2);
    if (options.place !== "route") fail(`--place 只认 route：${options.place}`, 2);
  }
  if (options.today !== undefined && !isDate(String(options.today))) {
    fail(`--today 日期非法：${options.today}`, 2);
  }
  const today = todayFrom(options);
  const vault = positional[0];
  if (!vault) fail(`${command} 需要库根路径`, 2);

  if (command === "list") {
    await commandList(vault, options, today);
  } else if (command === "show") {
    const slug = positional[1];
    if (!slug) fail("show 需要 slug", 2);
    await commandShow(vault, slug, options, today);
  } else if (command === "accept") {
    const slug = positional[1];
    if (!slug) fail("accept 需要 slug", 2);
    await commandAccept(vault, slug, options, today);
  } else if (command === "drop") {
    const slug = positional[1];
    if (!slug) fail("drop 需要 slug", 2);
    await commandDrop(vault, slug, options);
  } else {
    fail(`未知命令：${command}`, 2);
  }
}

function todayFrom(options) {
  return options.today === undefined ? localDate() : options.today;
}

// 只有直接运行时才进入 CLI；测试 import 纯函数不触发 main。
// 两边都取真实路径再比：经符号链接调用时 argv[1] 与 import.meta.url 字面不同。
function isMain() {
  try {
    return realpathSync(fileURLToPath(import.meta.url)) === realpathSync(process.argv[1] ?? "");
  } catch {
    return false;
  }
}

if (isMain()) {
  main().catch((error) => {
    fail(error instanceof Error ? error.message : String(error));
  });
}
