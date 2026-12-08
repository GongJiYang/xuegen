#!/usr/bin/env node
// Xuegen 学习地图：把路线表、科目页、课程排期、书房与知识点目录拼成四层分块的数据。
// 只读，不写任何文件。无第三方依赖。
//   node map.mjs subjects <vault> [--date YYYY-MM-DD] [--json]
//   node map.mjs route <vault> [--date YYYY-MM-DD] [--json]
// <vault> 是库根目录（含 wiki/）。
import { readFile, readdir } from "node:fs/promises";
import { realpathSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { isValidDate } from "../course/course-schedule.mjs";
import { bookStatus, bookView, loadBooks } from "../reading/bookshelf.mjs";
import { findCycle, loadCourses, loadElasticCycles, loadRoute, shiftRoute } from "./cycle.mjs";
import { loadSubjects } from "./subjects.mjs";

const STATE_ORDER = { now: 0, aux: 1, done: 2, todo: 3, off: 4 };
const STATE_PRIORITY = { todo: 1, done: 2, aux: 3, now: 4 };
const UNSORTED_LAYER = "未分层";

/** "C1" → 1，其他 → null（排序用）。 */
function cycleNumber(cycle) {
  const match = /^C(\d+)$/.exec(cycle ?? "");
  return match ? Number(match[1]) : null;
}

function compareCycle(a, b) {
  const left = cycleNumber(a);
  const right = cycleNumber(b);
  if (left === null && right === null) return 0;
  if (left === null) return 1;
  if (right === null) return -1;
  return left - right;
}

function compareNames(a, b) {
  return a.localeCompare(b, "zh-Hans-CN");
}

/** 一门科目在路线里走过的各行的状态。 */
function routeStates(route, date) {
  const info = new Map();
  const rows = route?.rows ?? [];
  rows.forEach((row, index) => {
    if (row.recovery) return;
    for (const [name, role] of [
      ...row.main.map((item) => [item, "main"]),
      ...row.aux.map((item) => [item, "aux"]),
    ]) {
      const entry = info.get(name) ?? { best: null, bestRow: null, doneRow: null, todoRow: null, firstRow: index };
      let state = null;
      if (row.end < date) state = role === "main" ? "done" : null;
      else if (row.start <= date && date <= row.end) state = role === "main" ? "now" : "aux";
      else if (row.start > date) state = "todo";
      if (state !== null && (entry.best === null || STATE_PRIORITY[state] > STATE_PRIORITY[entry.best])) {
        entry.best = state;
        entry.bestRow = index;
      }
      if (role === "main" && row.end < date) entry.doneRow = index;
      if (role === "main" && row.start > date && entry.todoRow === null) entry.todoRow = index;
      info.set(name, entry);
    }
  });
  return { info, rows };
}

function cycleFor(entry, state, rows) {
  if (state === "off") return null;
  if (state === "now" || state === "aux") return entry.bestRow === null ? null : rows[entry.bestRow].id;
  if (state === "done") return rows[entry.doneRow ?? entry.firstRow].id;
  if (state === "todo") return rows[entry.todoRow ?? entry.firstRow].id;
  return null;
}

/** 学习地图的纯函数：返回 { date, route, cycle, layers, counts }。 */
export function mapSubjects({
  date,
  subjects,
  route,
  layersByName,
  currentCycle,
  lessonsBySubject,
  readingBySubject,
  conceptsBySubject,
}) {
  const pageByName = new Map(subjects.map((subject) => [subject.title, subject]));
  const { info, rows } = routeStates(route, date);
  const names = new Set();
  for (const row of rows) {
    if (row.recovery) continue;
    for (const name of [...row.main, ...row.aux]) names.add(name);
  }
  for (const subject of subjects) names.add(subject.title);

  const nodes = [];
  for (const name of names) {
    const page = pageByName.get(name) ?? null;
    const entry = info.get(name) ?? null;
    const state = entry ? (entry.best ?? "todo") : "off";
    const id = page?.slug ?? null;
    const layer = page && page.layer !== "" ? page.layer : (layersByName.get(name) ?? UNSORTED_LAYER);
    nodes.push({
      id,
      name,
      state,
      cycle: entry ? cycleFor(entry, state, rows) : null,
      lessons: id === null ? null : (lessonsBySubject.get(id) ?? null),
      reading: id === null ? null : (readingBySubject.get(id) ?? null),
      concepts: id === null ? 0 : (conceptsBySubject.get(id) ?? 0),
      related: page?.related ?? [],
      layer,
    });
  }

  nodes.sort((a, b) => {
    if (a.layer === UNSORTED_LAYER && b.layer !== UNSORTED_LAYER) return 1;
    if (b.layer === UNSORTED_LAYER && a.layer !== UNSORTED_LAYER) return -1;
    const byLayer = compareNames(a.layer, b.layer);
    if (byLayer !== 0) return byLayer;
    const byState = STATE_ORDER[a.state] - STATE_ORDER[b.state];
    if (byState !== 0) return byState;
    const byCycle = compareCycle(a.cycle, b.cycle);
    if (byCycle !== 0) return byCycle;
    return compareNames(a.name, b.name);
  });

  const layers = [];
  for (const node of nodes) {
    const { layer, ...subject } = node;
    let bucket = layers.find((item) => item.name === layer);
    if (!bucket) {
      bucket = { name: layer, subjects: [] };
      layers.push(bucket);
    }
    bucket.subjects.push(subject);
  }

  const counts = { subjects: nodes.length, now: 0, aux: 0, concepts: 0 };
  for (const node of nodes) {
    if (node.state === "now") counts.now += 1;
    if (node.state === "aux") counts.aux += 1;
    counts.concepts += node.concepts;
  }
  return { date, route: route?.route ?? null, cycle: currentCycle, layers, counts };
}

/** route.md `## 资料` 表 → Map<科目名, { cycle, title, practice, lessons }>；没有这一节 → 空 Map。 */
export function parseMaterials(text) {
  const materials = new Map();
  const lines = text.split("\n");
  const head = lines.findIndex((line) => /^##\s+资料\s*$/.test(line));
  if (head === -1) return materials;
  for (const line of lines.slice(head + 1)) {
    if (/^##\s/.test(line)) break;
    if (!/^\|/.test(line.trim())) continue;
    const cells = line.trim().replace(/^\|/, "").replace(/\|$/, "").split(/(?<!\\)\|/).map((cell) => cell.trim());
    if (cells[0] === "科目" || /^-+$/.test(cells[1] ?? "")) continue;
    if (!cells[0]) continue;
    const mainline = cells[2] ?? "";
    const title = mainline.includes("·") ? mainline.split("·")[0].trim() : mainline.trim();
    const practice = cells[3] && cells[3] !== "—" ? cells[3] : null;
    const match = /约\s*(\d+)\s*次课/.exec(cells[4] ?? "");
    materials.set(cells[0], {
      cycle: cells[1] ?? "",
      title: title === "" ? null : title,
      practice,
      lessons: match ? Number(match[1]) : null,
    });
  }
  return materials;
}

/** 学习地图「路线」页签的纯函数：返回 { date, route, current, rows, counts }。 */
export function mapRoute({ date, route, materials, currentCycle, lessonsBySubject }) {
  if (!route) {
    return { date, route: null, current: currentCycle, rows: [], counts: { cycles: 0, filled: 0, missing: 0 } };
  }
  let nextAssigned = false;
  const rows = route.rows.map((row) => {
    let when;
    if (row.end < date) when = "past";
    else if (row.start <= date && date <= row.end) when = "now";
    else if (!row.recovery && !nextAssigned && row.start > date) {
      when = "next";
      nextAssigned = true;
    } else when = "later";
    const main = row.recovery
      ? []
      : row.main.map((name) => {
          const material = materials.get(name) ?? null;
          let title = material?.title ?? null;
          let lessons = material?.lessons ?? null;
          let done = null;
          if (!material && row.id === currentCycle) {
            const progress = lessonsBySubject.get(name);
            if (progress) {
              lessons = progress.total;
              done = progress.done;
            }
          }
          return { name, title, lessons, done };
        });
    const missing =
      when === "past" || when === "now" ? 0 : main.filter((item) => item.title === null && item.lessons === null).length;
    return {
      id: row.id,
      start: row.start,
      end: row.end,
      plannedEnd: row.plannedEnd ?? row.end,
      status: row.status ?? "",
      recovery: row.recovery === true,
      when,
      main,
      aux: row.recovery ? [] : row.aux,
      missing,
    };
  });
  const counts = { cycles: 0, filled: 0, missing: 0 };
  for (const row of rows) {
    if (!row.recovery) counts.cycles += 1;
    counts.missing += row.missing;
    if (row.when !== "past") {
      counts.filled += row.main.filter((item) => item.title !== null || item.lessons !== null).length;
    }
  }
  return { date, route: route.route ?? null, current: currentCycle, rows, counts };
}

/** route.md frontmatter 的 `route:` 值；没有这一页或这一行 → null。 */
async function loadRouteName(vault) {
  let text;
  try {
    text = await readFile(join(vault, "wiki", "cycles", "route.md"), "utf8");
  } catch {
    return null;
  }
  const fm = /^---\n([\s\S]*?)\n---/.exec(text);
  if (!fm) return null;
  const match = /^route:\s*(.+)$/m.exec(fm[1]);
  return match ? match[1].trim() : null;
}

/** 路线页 `## 分层` 的 `- 层名：科目、科目` 行 → Map<科目名, 层名>；没有这一节 → 空 Map。 */
export function parseLayers(text) {
  const layers = new Map();
  const lines = text.split("\n");
  const head = lines.findIndex((line) => /^##\s+分层\s*$/.test(line));
  if (head === -1) return layers;
  for (const line of lines.slice(head + 1)) {
    if (/^##\s/.test(line)) break;
    const match = /^-\s*(.+?)：(.+)$/.exec(line.trim());
    if (!match) continue;
    const name = match[1].trim();
    for (const subject of match[2].split("、").map((item) => item.trim()).filter(Boolean)) {
      if (!layers.has(subject)) layers.set(subject, name);
    }
  }
  return layers;
}

async function loadLayers(vault) {
  try {
    return parseLayers(await readFile(join(vault, "wiki", "cycles", "route.md"), "utf8"));
  } catch {
    return new Map();
  }
}

/** 周期里主项课的新课次进度，按科目 slug 累加。 */
async function loadLessons(vault, cycle) {
  const lessons = new Map();
  if (!cycle) return lessons;
  for (const course of (await loadCourses(vault, cycle)).values()) {
    if (course.role !== "main" || course.subject === null) continue;
    const rows = course.rows.filter((row) => row.kind === "new");
    const entry = lessons.get(course.subject) ?? { done: 0, total: 0 };
    entry.total += rows.length;
    entry.done += rows.filter((row) => course.done.has(row.id)).length;
    lessons.set(course.subject, entry);
  }
  return lessons;
}

/** 在读的书按科目累加页数进度。 */
async function loadReading(vault, date) {
  const reading = new Map();
  for (const { page } of await loadBooks(vault)) {
    if (bookStatus(page) !== "reading") continue;
    const view = bookView(page, date);
    if (!view.subject) continue;
    const entry = reading.get(view.subject) ?? { done: 0, total: 0 };
    entry.done += view.position;
    entry.total += view.total;
    reading.set(view.subject, entry);
  }
  return reading;
}

async function countConcepts(vault, slug) {
  try {
    const names = await readdir(join(vault, "wiki", "knowledge", "concepts", slug));
    return names.filter((name) => name.endsWith(".md")).length;
  } catch {
    return 0;
  }
}

async function loadConcepts(vault, subjects) {
  const concepts = new Map();
  for (const subject of subjects) concepts.set(subject.slug, await countConcepts(vault, subject.slug));
  return concepts;
}

function localToday() {
  const now = new Date();
  const pad = (n) => String(n).padStart(2, "0");
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

function fail(message) {
  process.stderr.write(`map: ${message}\n`);
  process.exit(1);
}

function usage() {
  return [
    "用法：",
    "  node map.mjs subjects <vault> [--date YYYY-MM-DD] [--json]",
    "  node map.mjs route <vault> [--date YYYY-MM-DD] [--json]",
  ].join("\n");
}

function parseArgs(argv) {
  const positional = [];
  const flags = {};
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (!arg.startsWith("--")) {
      positional.push(arg);
      continue;
    }
    const key = arg.slice(2);
    if (["json", "help"].includes(key)) flags[key] = true;
    else {
      flags[key] = argv[i + 1];
      i += 1;
    }
  }
  return { positional, flags };
}

function stateLabel(subject) {
  if (subject.state === "now" && subject.lessons) return `${subject.name}（在学 ${subject.lessons.done}/${subject.lessons.total}）`;
  if (subject.state === "aux" && subject.reading) return `${subject.name}（预读 ${subject.reading.done}/${subject.reading.total} 节）`;
  if (subject.state === "aux" && subject.lessons) return `${subject.name}（预读 ${subject.lessons.done}/${subject.lessons.total}）`;
  if (subject.state === "done") return `${subject.name}（学过）`;
  if (subject.state === "todo") return `${subject.name}（还没开始）`;
  if (subject.state === "off") return `${subject.name}（路线外）`;
  return subject.name;
}

function routeRowLabel(row) {
  const dates = `${row.start.slice(5)}–${row.end.slice(5)}`;
  if (row.main.length === 0) return `${row.id} ${dates}`;
  const items = row.main.map((item) => {
    const parts = [];
    if (item.title !== null) parts.push(item.title);
    if (item.lessons !== null) parts.push(`约 ${item.lessons} 次课`);
    return `${item.name}（${parts.length > 0 ? parts.join("，") : "待填"}）`;
  });
  return `${row.id} ${dates} · ${items.join("、")}`;
}

async function main() {
  const { positional, flags } = parseArgs(process.argv.slice(2));
  const [command, vault] = positional;
  if (flags.help || !command) {
    process.stdout.write(`${usage()}\n`);
    return;
  }
  if (command !== "subjects" && command !== "route") fail(`未知命令：${command}\n${usage()}`);
  if (!vault) fail(`缺少库根目录\n${usage()}`);
  const date = flags.date ?? localToday();
  if (!isValidDate(date)) fail(`--date 必须是 YYYY-MM-DD，收到 ${date}`);

  let result;
  try {
    const cycles = await loadElasticCycles(vault);
    const shifted = shiftRoute(await loadRoute(vault), cycles);
    const routeName = await loadRouteName(vault);
    if (shifted) shifted.route = routeName;
    const cycle = findCycle(cycles, date);
    const lessons = await loadLessons(vault, cycle);
    const subjects = await loadSubjects(vault);
    if (command === "route") {
      let routeText = "";
      try {
        routeText = await readFile(join(vault, "wiki", "cycles", "route.md"), "utf8");
      } catch {
        routeText = "";
      }
      const lessonsBySubject = new Map(lessons);
      for (const subject of subjects) {
        const progress = lessons.get(subject.slug);
        if (progress) lessonsBySubject.set(subject.title, progress);
      }
      result = mapRoute({
        date,
        route: shifted,
        materials: parseMaterials(routeText),
        currentCycle: cycle?.cycle ?? null,
        lessonsBySubject,
      });
    } else {
      result = mapSubjects({
        date,
        subjects,
        route: shifted,
        layersByName: await loadLayers(vault),
        currentCycle: cycle?.cycle ?? null,
        lessonsBySubject: await loadLessons(vault, cycle),
        readingBySubject: await loadReading(vault, date),
        conceptsBySubject: await loadConcepts(vault, subjects),
      });
    }
  } catch (error) {
    fail(error instanceof Error ? error.message : String(error));
  }

  if (flags.json) {
    process.stdout.write(`${JSON.stringify(result)}\n`);
    return;
  }
  if (command === "route") {
    if (result.rows.length === 0) {
      process.stdout.write(`${date} 没有路线\n`);
      return;
    }
    process.stdout.write(`${result.rows.map(routeRowLabel).join("\n")}\n`);
    return;
  }
  if (result.layers.length === 0) {
    process.stdout.write(`${date} 没有科目，也没有路线\n`);
    return;
  }
  const lines = result.layers.map((layer) => `${layer.name}：${layer.subjects.map(stateLabel).join("、")}`);
  process.stdout.write(`${lines.join("\n")}\n`);
}

function isMainModule() {
  try {
    return realpathSync(fileURLToPath(import.meta.url)) === realpathSync(process.argv[1] ?? "");
  } catch {
    return false;
  }
}

if (isMainModule()) {
  main().catch((error) => fail(error instanceof Error ? error.message : String(error)));
}
