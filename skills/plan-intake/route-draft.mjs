#!/usr/bin/env node
// 做计划 · 路线层草稿：估每门科目的课次与每个周期的长度，确认后只写 wiki/cycles/route.md。
// 草稿放 <库根>/wiki/plans/.routes/<slug>.json；课程层草稿（.drafts）与界面不在本脚本范围。
//   node route-draft.mjs list   <库根> [--json]
//   node route-draft.mjs show   <库根> <slug> [--today YYYY-MM-DD] [--json]
//   node route-draft.mjs accept <库根> <slug> [--today YYYY-MM-DD] [--json]
//   node route-draft.mjs drop   <库根> <slug> [--json]
// 无第三方依赖；jj 提交复用 course 技能的 jj.mjs。
import { readFile, readdir, stat, writeFile, unlink, mkdir } from "node:fs/promises";
import { existsSync, realpathSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { addDays, isValidDate, weekday } from "../course/course-schedule.mjs";
import { parseToc } from "../reading/book-toc.mjs";
import { loadRoute, parseRoute } from "../cycle-plan/cycle.mjs";
import { estimateLessons, upsertMaterialRow } from "./plan-draft.mjs";
import { draftFromRoute, routeDiff, setMaterial, setShape, unsetMaterial } from "./route-source.mjs";
import { subjectCandidates } from "./route-candidates.mjs";
import { jjCommit } from "../course/close/jj.mjs";

const PRACTICES = ["book", "list", "tutor"];
const SOURCE_LINE_KEYS = ["cycles", "cycleWeeks", "recovery", "deepPerWeek"];
const MATERIAL_HEADER = "| 周期 | 开始 | 结束 | 主项 | 辅助（下周期主项） | 状态 |";
const MATERIAL_SEP = "|---|---|---|---|---|---|";

// ---- 纯函数 ----

function isPositiveInt(value) {
  return Number.isInteger(value) && value > 0;
}

function isStringArray(value) {
  return Array.isArray(value) && value.every((item) => typeof item === "string" && item.trim() !== "");
}

/** JSON.parse + 路线草稿字段校验；不合法抛 Error（中文消息，带 name 与字段名）。 */
export function parseRouteDraft(text, name = "路线草稿") {
  let data;
  try {
    data = JSON.parse(text);
  } catch (error) {
    throw new Error(`${name} 不是合法 JSON：${error instanceof Error ? error.message : String(error)}`);
  }
  if (data === null || typeof data !== "object" || Array.isArray(data)) {
    throw new Error(`${name} 必须是 JSON 对象`);
  }
  if (data.version !== 1) throw new Error(`${name} 的 version 必须是 1`);
  if (typeof data.title !== "string" || data.title.trim() === "") {
    throw new Error(`${name} 缺少 title`);
  }
  const source = data.source;
  if (source === null || typeof source !== "object" || Array.isArray(source)) {
    throw new Error(`${name} 缺少 source`);
  }
  if (typeof source.ref !== "string" || source.ref.trim() === "") {
    throw new Error(`${name} 的 source 缺少 ref`);
  }
  if (!isPositiveInt(data.cycleWeeks)) throw new Error(`${name} 的 cycleWeeks 必须是正整数`);
  if (!isPositiveInt(data.deepPerWeek)) throw new Error(`${name} 的 deepPerWeek 必须是正整数`);
  if (data.recovery !== null) {
    if (data.recovery === undefined || typeof data.recovery !== "object" || Array.isArray(data.recovery)) {
      throw new Error(`${name} 的 recovery 必须是对象或 null`);
    }
    if (!isPositiveInt(data.recovery.every)) throw new Error(`${name} 的 recovery.every 必须是正整数`);
    if (!isPositiveInt(data.recovery.weeks)) throw new Error(`${name} 的 recovery.weeks 必须是正整数`);
  }
  if (!Array.isArray(data.cycles) || data.cycles.length === 0) {
    throw new Error(`${name} 的 cycles 必须是非空数组`);
  }
  const seen = new Set();
  for (const cycle of data.cycles) {
    if (cycle === null || typeof cycle !== "object" || Array.isArray(cycle)) {
      throw new Error(`${name} 的 cycles 每一项必须是对象`);
    }
    if (typeof cycle.id !== "string" || !/^C\d+$/.test(cycle.id)) {
      throw new Error(`${name} 的 cycles 里 id 必须是 C 加数字：${cycle.id}`);
    }
    if (seen.has(cycle.id)) throw new Error(`${name} 的 cycles 里 id 重复：${cycle.id}`);
    seen.add(cycle.id);
    if (!isStringArray(cycle.main) || cycle.main.length === 0) {
      throw new Error(`${name} 的 ${cycle.id} 的 main 必须是非空字符串数组`);
    }
    if (!Array.isArray(cycle.aux) || !cycle.aux.every((item) => typeof item === "string")) {
      throw new Error(`${name} 的 ${cycle.id} 的 aux 必须是字符串数组`);
    }
  }
  if (!Array.isArray(data.materials)) {
    throw new Error(`${name} 的 materials 必须是数组`);
  }
  for (const material of data.materials) {
    if (material === null || typeof material !== "object" || Array.isArray(material)) {
      throw new Error(`${name} 的 materials 每一项必须是对象`);
    }
    if (typeof material.subject !== "string" || material.subject.trim() === "") {
      throw new Error(`${name} 的 materials 缺少 subject`);
    }
    if (typeof material.title !== "string" || material.title.trim() === "") {
      throw new Error(`${name} 的 materials 的 ${material.subject} 缺少 title`);
    }
    const shelf = material.shelf ?? null;
    const ref = material.ref ?? null;
    if (!(shelf === null || typeof shelf === "string")) {
      throw new Error(`${name} 的 materials 的 ${material.subject} 的 shelf 必须是字符串或 null`);
    }
    if (!(ref === null || typeof ref === "string")) {
      throw new Error(`${name} 的 materials 的 ${material.subject} 的 ref 必须是字符串或 null`);
    }
    if (shelf === null && ref === null) {
      throw new Error(`${name} 的 materials 的 ${material.subject} 的 shelf 和 ref 不能都是 null`);
    }
    const chapters = material.chapters ?? null;
    if (!(chapters === null || isStringArray(chapters))) {
      throw new Error(`${name} 的 materials 的 ${material.subject} 的 chapters 必须是字符串数组或 null`);
    }
    const lessons = material.lessons ?? null;
    if (!(lessons === null || isPositiveInt(lessons))) {
      throw new Error(`${name} 的 materials 的 ${material.subject} 的 lessons 必须是正整数或 null`);
    }
    const practice = material.practice ?? null;
    if (!(practice === null || PRACTICES.includes(practice))) {
      throw new Error(`${name} 的 materials 的 ${material.subject} 的 practice 不认识：${practice}`);
    }
  }
  return data;
}

/** 一门资料的课次数：写了 lessons 用它；否则按目录（chapters 可限定）切；都没有为 null。 */
export function materialLessons(material, toc) {
  if (typeof material.lessons === "number") return material.lessons;
  if (Array.isArray(toc) && toc.length > 0) {
    return estimateLessons(toc, material.chapters ?? null).length;
  }
  return null;
}

function perWeekFor(cycle, draft) {
  const count = Array.isArray(cycle.main) ? cycle.main.length : 0;
  if (count === 0) return draft.deepPerWeek;
  return Math.max(1, Math.floor(draft.deepPerWeek / count));
}

/** 一个周期大约几周：每门主项按资料课次 / 每周深度块算，缺资料用 cycleWeeks 兜底，取最大。 */
export function cycleWeeksFor(cycle, lessonsBySubject, draft) {
  const main = Array.isArray(cycle.main) ? cycle.main : [];
  if (main.length === 0) return draft.cycleWeeks;
  const perWeek = perWeekFor(cycle, draft);
  let weeks = 0;
  for (const subject of main) {
    const n = lessonsBySubject ? lessonsBySubject.get(subject) : null;
    const value = typeof n === "number" ? Math.ceil(n / perWeek) : draft.cycleWeeks;
    if (value > weeks) weeks = value;
  }
  return weeks;
}

function splitRow(line) {
  return line
    .trim()
    .replace(/^\|/, "")
    .replace(/\|$/, "")
    .split(/(?<!\\)\|/)
    .map((cell) => cell.trim());
}

function rowId(cell) {
  const alias = /\[\[[^\]|\\]+\\?\|([^\]]+)\]\]/.exec(cell);
  const plain = /^\[\[cycles\/(c\d+)\]\]$/.exec(cell);
  if (alias) return alias[1].trim();
  if (plain) return plain[1].toUpperCase();
  return cell;
}

/** route.md 里 ## Cycles 表的数据行原文，按顺序；用于保留行不丢链接。 */
function cycleDataLines(text) {
  if (typeof text !== "string") return [];
  const lines = text.split("\n");
  const head = lines.findIndex((line) => /^##\s+Cycles\s*$/.test(line));
  if (head === -1) return [];
  const out = [];
  for (const line of lines.slice(head + 1)) {
    if (/^##\s/.test(line)) break;
    if (!/^\s*\|/.test(line)) continue;
    const cells = splitRow(line);
    if (isValidDate(cells[1] ?? "")) out.push(line);
  }
  return out;
}

function mainKey(list) {
  return (Array.isArray(list) ? list : []).join("、");
}

/** 周期 id 列表写成区间：连续用「–」，不连续用「、」，例如 C5–C12、C15。 */
function formatIdRanges(ids) {
  const parsed = ids
    .map((id) => ({ id, n: Number(String(id).replace(/^C/, "")) }))
    .filter((item) => Number.isFinite(item.n));
  if (parsed.length === 0) return ids.join("、");
  const parts = [];
  let first = parsed[0];
  let prev = parsed[0];
  for (let i = 1; i < parsed.length; i += 1) {
    const current = parsed[i];
    if (current.n === prev.n + 1) {
      prev = current;
      continue;
    }
    parts.push(first === prev ? first.id : `${first.id}–${prev.id}`);
    first = current;
    prev = current;
  }
  parts.push(first === prev ? first.id : `${first.id}–${prev.id}`);
  return parts.join("、");
}

/** 算出保留行 + 草稿里新排的周期（含恢复周）。route 是 parseRoute 结果（可为 null）。 */
export function planRoute(draft, route, lessonsBySubject, start) {
  const rows = [];
  const kept = [];
  const problems = [];
  const notes = [];
  let cursor = start;
  let keepEnd = -1;

  if (route !== null && route !== undefined && Array.isArray(route.rows) && route.rows.length > 0) {
    const lines = Array.isArray(route.lines) ? route.lines : cycleDataLines(route.text);
    let lastActive = -1;
    route.rows.forEach((row, index) => {
      if (!row.recovery && (row.status === "进行中" || row.status === "已完成")) lastActive = index;
    });
    keepEnd = lastActive;
    if (lastActive >= 0 && route.rows[lastActive + 1] && route.rows[lastActive + 1].recovery) {
      keepEnd = lastActive + 1;
    }
    if (keepEnd >= 0) {
      for (let i = 0; i <= keepEnd; i += 1) {
        const row = route.rows[i];
        rows.push({
          id: row.id,
          start: row.start,
          end: row.end,
          main: row.main,
          aux: row.aux,
          status: row.status,
          recovery: row.recovery,
          line: lines[i] ?? null,
        });
        if (!row.recovery) kept.push(row.id);
      }
      cursor = addDays(route.rows[keepEnd].end, 1);
    }
  }

  const keptRows = new Map();
  for (const row of rows) if (!row.recovery) keptRows.set(row.id, row);
  const keptSet = new Set(kept);
  const keptNumbers = kept.map((id) => Number(id.replace(/^C/, "")));
  let expected = keptNumbers.length > 0 ? Math.max(...keptNumbers) + 1 : 1;

  for (let cycleIndex = 0; cycleIndex < draft.cycles.length; cycleIndex += 1) {
    const cycle = draft.cycles[cycleIndex];
    const number = Number(cycle.id.replace(/^C/, ""));
    if (keptSet.has(cycle.id)) {
      const keptRow = keptRows.get(cycle.id);
      if (keptRow && mainKey(keptRow.main) !== mainKey(cycle.main)) {
        notes.push(
          `${cycle.id} 已经在学，草稿里的主项（${mainKey(cycle.main)}）和路线不同，保留路线原样`,
        );
      }
      continue;
    }
    if (!Array.isArray(cycle.main) || cycle.main.length === 0) {
      problems.push(`${cycle.id} 的主项为空`);
    }
    if (number !== expected) {
      problems.push(`${cycle.id} 的周期顺序不连续（应为 C${expected}）`);
    }
    expected = number + 1;
    const weeks = cycleWeeksFor(cycle, lessonsBySubject, draft);
    const row = {
      id: cycle.id,
      start: cursor,
      end: addDays(cursor, weeks * 7 - 1),
      main: cycle.main,
      aux: cycle.aux,
      status: "未开始",
      recovery: false,
    };
    rows.push(row);
    cursor = addDays(row.end, 1);
    const isLastCycle = cycleIndex === draft.cycles.length - 1;
    if (!isLastCycle && draft.recovery !== null && draft.recovery !== undefined && number % draft.recovery.every === 0) {
      const recovery = {
        id: "恢复周",
        start: cursor,
        end: addDays(cursor, draft.recovery.weeks * 7 - 1),
        main: [],
        aux: [],
        status: "",
        recovery: true,
      };
      rows.push(recovery);
      cursor = addDays(recovery.end, 1);
    }
  }

  if (route !== null && route !== undefined && Array.isArray(route.rows) && keepEnd >= 0) {
    const draftIds = new Set(draft.cycles.map((cycle) => cycle.id));
    const missing = [];
    for (let i = keepEnd + 1; i < route.rows.length; i += 1) {
      const row = route.rows[i];
      if (row.recovery) continue;
      if (!draftIds.has(row.id)) missing.push(row.id);
    }
    if (missing.length > 0) {
      notes.push(
        `路线里还有 ${formatIdRanges(missing)}（共 ${missing.length} 个周期）不在这份草稿里，接受后会从周期表删掉`,
      );
    }
  }

  return { rows, kept, problems, notes };
}

function formatRow(row) {
  const main = mainKey(row.main) || "—";
  const aux = mainKey(row.aux) || "—";
  return `| ${row.id} | ${row.start} | ${row.end} | ${main} | ${aux} | ${row.status} |`;
}

function updateFrontmatterEnd(text, end) {
  const fm = /^---\n([\s\S]*?)\n---/.exec(text);
  if (!fm) return text;
  let body = fm[1];
  if (/^end:\s*.*$/m.test(body)) body = body.replace(/^end:\s*.*$/m, `end: ${end}`);
  else body = `${body}\nend: ${end}`;
  return `---\n${body}\n---${text.slice(fm.index + fm[0].length)}`;
}

/** 把 route.md 的 ## Cycles 表整段换掉；保留行用原行文本。同时更新 frontmatter 的 end。 */
export function renderCycles(text, rows) {
  const lines = text.split("\n");
  const head = lines.findIndex((line) => /^##\s+Cycles\s*$/.test(line));
  if (head === -1) throw new Error("route.md 缺少 ## Cycles");
  const originalById = new Map();
  for (const line of cycleDataLines(text)) {
    originalById.set(rowId(splitRow(line)[0]), line);
  }
  const body = [];
  for (const row of rows) {
    if (row.recovery) {
      body.push(`| 恢复周 | ${row.start} | ${row.end} | — | — | |`);
    } else if (row.line) {
      body.push(row.line);
    } else if (Object.prototype.hasOwnProperty.call(row, "line") && originalById.has(row.id)) {
      body.push(originalById.get(row.id));
    } else {
      body.push(formatRow(row));
    }
  }
  const table = [MATERIAL_HEADER, MATERIAL_SEP, ...body];
  let first = -1;
  let last = -1;
  for (let i = head + 1; i < lines.length; i += 1) {
    if (/^##\s/.test(lines[i])) break;
    if (/^\s*\|/.test(lines[i])) {
      if (first === -1) first = i;
      last = i;
    }
  }
  if (first === -1) {
    let end = lines.length;
    for (let i = head + 1; i < lines.length; i += 1) {
      if (/^##\s/.test(lines[i])) {
        end = i;
        break;
      }
    }
    if (end === lines.length) lines.push("", ...table);
    else lines.splice(end, 0, ...table, "");
  } else {
    lines.splice(first, last - first + 1, ...table);
  }
  let updated = lines.join("\n");
  if (rows.length > 0) updated = updateFrontmatterEnd(updated, rows[rows.length - 1].end);
  return updated;
}

function materialColumns(material) {
  return {
    title: material.title ?? null,
    shelf: material.shelf ?? null,
    ref: material.ref ?? null,
    practice: material.practice ?? null,
  };
}

/** 周期表 + 每门资料的估算/所属周期。 */
export function routeReport(draft, route, lessonsBySubject, start) {
  const report = planRoute(draft, route, lessonsBySubject, start);
  const materials = [];
  for (const material of draft.materials) {
    let cycle = null;
    for (const item of draft.cycles) {
      if (item.main.includes(material.subject)) {
        cycle = item;
        break;
      }
    }
    if (cycle === null) {
      for (const item of draft.cycles) {
        if ((item.aux ?? []).includes(material.subject)) {
          cycle = item;
          break;
        }
      }
    }
    if (cycle === null) {
      report.problems.push(`「${material.subject}」不在路线里`);
      materials.push({
        subject: material.subject,
        cycle: null,
        lessons: null,
        weeks: null,
        ...materialColumns(material),
      });
      continue;
    }
    const found = lessonsBySubject ? lessonsBySubject.get(material.subject) : null;
    const lessons = typeof found === "number" ? found : null;
    const perWeek = perWeekFor(cycle, draft);
    materials.push({
      subject: material.subject,
      cycle: cycle.id,
      lessons,
      weeks: lessons === null ? null : Math.ceil(lessons / perWeek),
      ...materialColumns(material),
    });
  }
  return { ...report, materials };
}

// ---- 读库 ----

function routesDir(vault) {
  return join(vault, "wiki", "plans", ".routes");
}

function routeFile(vault, slug) {
  return join(routesDir(vault), `${slug}.json`);
}

async function readDraft(vault, slug) {
  let text;
  try {
    text = await readFile(routeFile(vault, slug), "utf8");
  } catch {
    throw new Error(`没有草稿 ${slug}`);
  }
  return parseRouteDraft(text, slug);
}

async function readRouteText(vault) {
  try {
    const text = await readFile(join(vault, "wiki", "cycles", "route.md"), "utf8");
    const route = parseRoute(text);
    route.text = text;
    return { text, route };
  } catch (error) {
    if (error instanceof Error && error.message.startsWith("cycles/route.md")) throw error;
    return { text: null, route: null };
  }
}

function nextMonday(today) {
  let date = today;
  do {
    date = addDays(date, 1);
  } while (weekday(date) !== 1);
  return date;
}

async function lessonMap(vault, materials, problems) {
  const map = new Map();
  for (const material of materials) {
    let toc = null;
    if (typeof material.shelf === "string" && material.shelf !== null) {
      try {
        toc = parseToc(await readFile(join(vault, "wiki", "shelf", `${material.shelf}.md`), "utf8"));
      } catch {
        problems.push(`书房里没有 ${material.shelf}`);
        toc = [];
      }
    }
    map.set(material.subject, materialLessons(material, toc));
  }
  return map;
}

async function reportFor(vault, draft, today) {
  const { text, route } = await readRouteText(vault);
  const extra = [];
  const lessons = await lessonMap(vault, draft.materials, extra);
  if (text !== null) {
    const inDraft = new Set(draft.materials.map((material) => material.subject));
    const fromRoute = draftFromRoute(text).materials.filter((material) => !inDraft.has(material.subject));
    const routeLessons = await lessonMap(vault, fromRoute, []);
    for (const [subject, count] of routeLessons) {
      if (!lessons.has(subject)) lessons.set(subject, count);
    }
  }
  const report = routeReport(draft, route, lessons, nextMonday(today));
  for (const problem of extra) {
    if (!report.problems.includes(problem)) report.problems.push(problem);
  }
  return { text, route, report };
}

function daysBetween(from, to) {
  return Math.round(
    (Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000,
  );
}

function newRows(report) {
  const kept = new Set(report.kept);
  return report.rows.filter((row) => !row.recovery && !kept.has(row.id));
}

// ---- 写路线页 ----

function template(start, end) {
  return [
    "---",
    "title: 两年学习路线",
    `start: ${start}`,
    `end: ${end}`,
    "buffer_weeks: 0",
    "---",
    "",
    "# 学习路线",
    "",
    "## Cycles",
    "",
    MATERIAL_HEADER,
    MATERIAL_SEP,
    "",
    "",
    "## Log",
    "",
  ].join("\n");
}

function replacePending(text, subject) {
  const lines = text.split("\n");
  for (let i = 0; i < lines.length; i += 1) {
    if (!lines[i].trim().startsWith("|")) continue;
    if (splitRow(lines[i])[0] !== subject) continue;
    lines[i] = lines[i].replace("约 0 次课", "待估");
    break;
  }
  return lines.join("\n");
}

function appendLog(text, line) {
  const lines = text.split("\n");
  const head = lines.findIndex((item) => /^##\s+Log\s*$/.test(item));
  if (head === -1) {
    if (lines.length > 0 && lines[lines.length - 1].trim() !== "") lines.push("");
    lines.push("## Log", line);
    return lines.join("\n");
  }
  let end = lines.length;
  for (let i = head + 1; i < lines.length; i += 1) {
    if (/^##\s/.test(lines[i])) {
      end = i;
      break;
    }
  }
  let at = end;
  while (at > head + 1 && lines[at - 1].trim() === "") at -= 1;
  lines.splice(at, 0, line);
  return lines.join("\n");
}

// ---- CLI ----

function fail(message, code = 1) {
  process.stderr.write(`route-draft: ${message}\n`);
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
    "做计划路线草稿：估周期长度、体检、确认后只写路线页（route-draft）",
    "",
    "用法：",
    "  node route-draft.mjs list   <库根> [--json]",
    "  node route-draft.mjs show   <库根> <slug> [--today YYYY-MM-DD] [--json]",
    "  node route-draft.mjs accept <库根> <slug> [--today YYYY-MM-DD] [--json]",
    "  node route-draft.mjs drop   <库根> <slug> [--json]",
    "  node route-draft.mjs from-route    <库根> [--slug S] [--deep-per-week N] [--json]",
    "  node route-draft.mjs save          <库根> <slug> [--json]",
    "  node route-draft.mjs set-material  <库根> <slug> --subject 名 --title T (--shelf S | --ref R) [--practice book|list|tutor] [--lessons N] [--json]",
    "  node route-draft.mjs unset-material <库根> <slug> --subject 名 [--json]",
    "  node route-draft.mjs set-shape     <库根> <slug> [--cycle-weeks N] [--deep-per-week N] [--recovery-every N --recovery-weeks N | --no-recovery] [--json]",
    "  node route-draft.mjs candidates <库根> --subject 名 [--json]",
    "",
    "草稿放 <库根>/wiki/plans/.routes/<slug>.json。accept 只写 wiki/cycles/route.md：",
    "## Cycles 表里还没开始的周期 + ## 资料 表；已经在学的周期原样保留。",
    "from-route 从 wiki/cycles/route.md 生成草稿；save 从标准输入读草稿 JSON；",
    "set-material / unset-material 改草稿里的资料，set-shape 改周期长度 / 深度块 / 恢复周，都不写 route.md。",
    "candidates 列出库里和书房里这门的候选资料，只读，不写任何文件。",
    "",
    "选项：",
    "  --today YYYY-MM-DD  注入「今天」（测试用），默认本地日期",
    "  --slug S            from-route 的草稿名，默认 current-route",
    "  --deep-per-week N   from-route 的每周深度块，默认 4",
    "  --subject 名        科目名",
    "  --title T           资料标题",
    "  --shelf S           书房里的书页 slug",
    "  --ref R             库里的文件路径",
    "  --practice P        book / list / tutor",
    "  --lessons N         课次数（正整数）",
    "  --cycle-weeks N     每个周期的周数（正整数）",
    "  --recovery-every N  每几个周期后排恢复周（正整数）",
    "  --recovery-weeks N  恢复周几周（正整数）",
    "  --no-recovery       不排恢复周",
    "  --json              输出机器可读结果",
  ].join("\n");
}

function formatDate(date) {
  const pad = (n) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function localDate() {
  return formatDate(new Date());
}

const OPTION_KEYS = new Map([
  ["today", "today"],
  ["slug", "slug"],
  ["deep-per-week", "deepPerWeek"],
  ["cycle-weeks", "cycleWeeks"],
  ["recovery-every", "recoveryEvery"],
  ["recovery-weeks", "recoveryWeeks"],
  ["subject", "subject"],
  ["title", "title"],
  ["shelf", "shelf"],
  ["ref", "ref"],
  ["practice", "practice"],
  ["lessons", "lessons"],
]);

function parseArgs(argv) {
  const positional = [];
  const options = {};
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (token === "--json") {
      options.json = true;
      continue;
    }
    if (token === "--no-recovery") {
      options.noRecovery = true;
      continue;
    }
    if (!token.startsWith("--")) {
      positional.push(token);
      continue;
    }
    const body = token.slice(2);
    const eq = body.indexOf("=");
    const name = eq === -1 ? body : body.slice(0, eq);
    if (!OPTION_KEYS.has(name)) fail(`未知选项：${token}`, 2);
    let value;
    if (eq === -1) {
      value = argv[i + 1];
      i += 1;
    } else {
      value = body.slice(eq + 1);
    }
    if (value === undefined) fail(`选项 ${token} 需要一个值`, 2);
    options[OPTION_KEYS.get(name)] = value;
  }
  return { positional, options };
}

function draftSubjects(draft) {
  const set = new Set();
  for (const cycle of draft.cycles) {
    for (const subject of cycle.main) set.add(subject);
    for (const subject of cycle.aux ?? []) set.add(subject);
  }
  return set;
}

function listLine(entry) {
  return `《${entry.title}》 · ${entry.cycles} 个周期 · 已填 ${entry.filled}/${entry.subjects} 门资料`;
}

async function commandList(vault, options) {
  let names = [];
  try {
    names = await readdir(routesDir(vault));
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
      const draft = await readDraft(vault, slug);
      const subjects = draftSubjects(draft);
      const filled = new Set(
        draft.materials.map((item) => item.subject).filter((subject) => subjects.has(subject)),
      ).size;
      const file = await stat(routeFile(vault, slug));
      entries.push({
        slug,
        title: draft.title,
        cycles: draft.cycles.length,
        filled,
        subjects: subjects.size,
        updated: formatDate(file.mtime),
      });
    } catch (error) {
      entries.push({ slug, error: error instanceof Error ? error.message : String(error) });
    }
  }
  output(options, entries, () =>
    entries.length === 0
      ? "没有路线草稿。"
      : entries
          .map((entry) => (entry.error ? `${entry.slug}：${entry.error}` : listLine(entry)))
          .join("\n"),
  );
}

function showText(entry) {
  const lines = newRows(entry).map((row) => {
    const weeks = Math.round((daysBetween(row.start, row.end) + 1) / 7);
    return `${row.id} ${row.start}–${row.end} · ${weeks} 周 · ${row.main.join("、")}`;
  });
  for (const problem of entry.problems) lines.push(`问题：${problem}`);
  for (const note of entry.notes) lines.push(`提示：${note}`);
  lines.push(...diffLines(entry.diff));
  return lines.join("\n");
}

function diffLines(diff) {
  const lines = [`和现在比：${diff.same.length} 个周期没变`];
  for (const item of diff.changed) {
    if (item.main !== null) {
      lines.push(`${item.id} 主项：${item.main.from.join("、")} → ${item.main.to.join("、")}`);
    }
    if (item.aux !== null) {
      lines.push(`${item.id} 辅助：${item.aux.from.join("、")} → ${item.aux.to.join("、")}`);
    }
  }
  if (diff.added.length > 0) lines.push(`新加：${diff.added.join("、")}`);
  if (diff.removed.length > 0) lines.push(`去掉：${diff.removed.join("、")}`);
  return lines;
}

function shapeSource(source) {
  const lines = {};
  const raw = source.lines;
  if (raw !== null && typeof raw === "object" && !Array.isArray(raw)) {
    for (const key of SOURCE_LINE_KEYS) {
      const value = raw[key];
      if (isPositiveInt(value) || (typeof value === "string" && value.trim() !== "")) lines[key] = value;
    }
  }
  const missed = Array.isArray(source.missed)
    ? source.missed.filter((item) => typeof item === "string" && item.trim() !== "")
    : [];
  return { ref: source.ref, lines, missed };
}

async function commandShow(vault, slug, options, today) {
  const draft = await readDraft(vault, slug);
  const { route, report } = await reportFor(vault, draft, today);
  const data = {
    slug,
    title: draft.title,
    shape: {
      cycleWeeks: draft.cycleWeeks,
      deepPerWeek: draft.deepPerWeek,
      recovery: draft.recovery ?? null,
    },
    source: shapeSource(draft.source),
    ...report,
    diff: routeDiff(draft, route),
  };
  output(options, data, () => showText(data));
}

async function commandAccept(vault, slug, options, today) {
  const draft = await readDraft(vault, slug);
  const { text: original, report } = await reportFor(vault, draft, today);
  if (report.problems.length > 0) {
    for (const problem of report.problems) process.stderr.write(`route-draft: ${problem}\n`);
    process.exit(1);
  }

  let text = original;
  if (text === null) {
    const first = report.rows[0];
    const last = report.rows[report.rows.length - 1];
    const start = first ? first.start : nextMonday(today);
    const end = last ? last.end : start;
    text = template(start, end);
  } else {
    try {
      parseRoute(text);
    } catch (error) {
      fail(error instanceof Error ? error.message : String(error));
    }
  }

  let updated = renderCycles(text, report.rows);
  for (const material of draft.materials) {
    const found = report.materials.find((item) => item.subject === material.subject);
    const entry = {
      subject: { name: material.subject },
      routeCycle: found ? found.cycle : null,
      title: material.title,
      source: { shelf: material.shelf ?? null, ref: material.ref ?? null },
      practice: material.practice ?? null,
    };
    const lessons = found ? found.lessons : null;
    updated = upsertMaterialRow(updated, entry, { lessons: { length: lessons ?? 0 } });
    if (lessons === null) updated = replacePending(updated, material.subject);
  }

  const planned = newRows(report).length;
  updated = appendLog(
    updated,
    `- ${today}: 导入路线《${draft.title}》：新排 ${planned} 个周期，资料 ${draft.materials.length} 门`,
  );

  try {
    parseRoute(updated);
  } catch (error) {
    fail(`路线页改完解析失败：${error instanceof Error ? error.message : String(error)}`);
  }

  await mkdir(join(vault, "wiki", "cycles"), { recursive: true });
  await writeFile(join(vault, "wiki", "cycles", "route.md"), updated, "utf8");
  await unlink(routeFile(vault, slug));
  const jj = jjCommit(vault, `计划 路线 ${slug} ${today}`, [
    "wiki/cycles/route.md",
    `wiki/plans/.routes/${slug}.json`,
  ]);
  const data = { ok: true, slug, cycles: planned, materials: draft.materials.length, jj };
  output(options, data, () =>
    `路线 ${slug}：新排 ${planned} 个周期，资料 ${draft.materials.length} 门` +
    (jj === "ok" ? "，已提交" : jj === "skipped" ? "" : `（jj ${jj}）`),
  );
}

async function commandDrop(vault, slug, options) {
  let dropped = true;
  try {
    await unlink(routeFile(vault, slug));
  } catch {
    dropped = false;
  }
  output(options, { ok: true, slug, dropped }, () =>
    dropped ? `已删掉路线草稿 ${slug}。` : `没有路线草稿 ${slug}。`,
  );
}

async function writeDraft(vault, slug, draft) {
  await mkdir(routesDir(vault), { recursive: true });
  await writeFile(routeFile(vault, slug), `${JSON.stringify(draft, null, 2)}\n`, "utf8");
}

async function commandFromRoute(vault, options) {
  const slug = options.slug ?? "current-route";
  const deepPerWeek = options.deepPerWeek === undefined ? 4 : Number(options.deepPerWeek);
  if (!isPositiveInt(deepPerWeek)) fail(`--deep-per-week 必须是正整数：${options.deepPerWeek}`, 2);
  let text;
  try {
    text = await readFile(join(vault, "wiki", "cycles", "route.md"), "utf8");
  } catch {
    fail("还没有路线页");
  }
  if (existsSync(routeFile(vault, slug))) fail(`已有草稿 ${slug}`);
  const draft = draftFromRoute(text, { slug, deepPerWeek });
  await writeDraft(vault, slug, draft);
  const data = { ok: true, slug, cycles: draft.cycles.length, materials: draft.materials.length };
  output(options, data, () =>
    `从路线页生成草稿 ${slug}：${draft.cycles.length} 个周期，资料 ${draft.materials.length} 门`,
  );
}

async function readStdin() {
  const chunks = [];
  for await (const chunk of process.stdin) chunks.push(chunk);
  return Buffer.concat(chunks).toString("utf8");
}

async function commandSave(vault, slug, options) {
  if (!/^[a-z0-9-]+$/.test(slug)) fail(`slug 只能用小写字母、数字和连字符：${slug}`, 2);
  const draft = parseRouteDraft(await readStdin(), slug);
  await writeDraft(vault, slug, draft);
  output(options, { ok: true, slug }, () => `已保存路线草稿 ${slug}。`);
}

async function commandSetMaterial(vault, slug, options) {
  const subject = options.subject;
  if (!subject) fail("set-material 需要 --subject", 2);
  const hasShelf = options.shelf !== undefined;
  const hasRef = options.ref !== undefined;
  if (hasShelf === hasRef) fail("set-material 需要 --shelf 或 --ref 其中一个", 2);
  if (options.practice !== undefined && !PRACTICES.includes(options.practice)) {
    fail(`--practice 不认识：${options.practice}`, 2);
  }
  let lessons = null;
  if (options.lessons !== undefined) {
    lessons = Number(options.lessons);
    if (!isPositiveInt(lessons)) fail(`--lessons 必须是正整数：${options.lessons}`, 2);
  }
  const draft = await readDraft(vault, slug);
  const next = setMaterial(draft, {
    subject,
    title: options.title,
    shelf: hasShelf ? options.shelf : null,
    ref: hasRef ? options.ref : null,
    practice: options.practice ?? null,
    lessons,
  });
  await writeDraft(vault, slug, next);
  output(options, { ok: true, slug, subject }, () => `草稿 ${slug} 的资料 ${subject} 已写入。`);
}

async function commandUnsetMaterial(vault, slug, options) {
  const subject = options.subject;
  if (!subject) fail("unset-material 需要 --subject", 2);
  const draft = await readDraft(vault, slug);
  const next = unsetMaterial(draft, subject);
  await writeDraft(vault, slug, next);
  output(options, { ok: true, slug, subject }, () => `草稿 ${slug} 已去掉资料 ${subject}。`);
}

async function commandSetShape(vault, slug, options) {
  const hasCycleWeeks = options.cycleWeeks !== undefined;
  const hasDeep = options.deepPerWeek !== undefined;
  const hasEvery = options.recoveryEvery !== undefined;
  const hasWeeks = options.recoveryWeeks !== undefined;
  const noRecovery = options.noRecovery === true;
  if (!hasCycleWeeks && !hasDeep && !hasEvery && !hasWeeks && !noRecovery) {
    fail("set-shape 至少要改一项", 2);
  }
  if (hasEvery !== hasWeeks) {
    fail("set-shape 的 --recovery-every 和 --recovery-weeks 要一起给", 2);
  }
  if (noRecovery && (hasEvery || hasWeeks)) {
    fail("set-shape 的 --no-recovery 不能和恢复周一起给", 2);
  }
  const shape = {};
  if (hasCycleWeeks) {
    const cycleWeeks = Number(options.cycleWeeks);
    if (!isPositiveInt(cycleWeeks)) fail(`--cycle-weeks 必须是正整数：${options.cycleWeeks}`, 2);
    shape.cycleWeeks = cycleWeeks;
  }
  if (hasDeep) {
    const deepPerWeek = Number(options.deepPerWeek);
    if (!isPositiveInt(deepPerWeek)) fail(`--deep-per-week 必须是正整数：${options.deepPerWeek}`, 2);
    shape.deepPerWeek = deepPerWeek;
  }
  if (noRecovery) {
    shape.recovery = null;
  } else if (hasEvery) {
    const every = Number(options.recoveryEvery);
    if (!isPositiveInt(every)) fail(`--recovery-every 必须是正整数：${options.recoveryEvery}`, 2);
    const weeks = Number(options.recoveryWeeks);
    if (!isPositiveInt(weeks)) fail(`--recovery-weeks 必须是正整数：${options.recoveryWeeks}`, 2);
    shape.recovery = { every, weeks };
  }
  const draft = await readDraft(vault, slug);
  const next = setShape(draft, shape);
  await writeDraft(vault, slug, next);
  output(options, { ok: true, slug }, () => `已改路线草稿 ${slug} 的周期设置。`);
}

function candidateLine(item) {
  if (item.shelf === null) return `《${item.title}》 · 库里有 · 没登记`;
  const parts = [`《${item.title}》`, "书房有", item.hasToc ? "有目录" : "没目录"];
  if (item.lessons !== null) parts.push(`约 ${item.lessons} 次课`);
  return parts.join(" · ");
}

async function commandCandidates(vault, options) {
  const subject = options.subject;
  if (!subject) fail("candidates 需要 --subject", 2);
  const found = await subjectCandidates(vault, subject);
  output(options, found, () =>
    found.items.length === 0 ? found.reason : found.items.map(candidateLine).join("\n"),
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
  if (options.today !== undefined && !isValidDate(String(options.today))) {
    fail(`--today 日期非法：${options.today}`, 2);
  }
  const today = options.today === undefined ? localDate() : options.today;
  const vault = positional[0];
  if (!vault) fail(`${command} 需要库根路径`, 2);

  if (command === "list") {
    await commandList(vault, options);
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
  } else if (command === "from-route") {
    await commandFromRoute(vault, options);
  } else if (command === "save") {
    const slug = positional[1];
    if (!slug) fail("save 需要 slug", 2);
    await commandSave(vault, slug, options);
  } else if (command === "set-material") {
    const slug = positional[1];
    if (!slug) fail("set-material 需要 slug", 2);
    await commandSetMaterial(vault, slug, options);
  } else if (command === "unset-material") {
    const slug = positional[1];
    if (!slug) fail("unset-material 需要 slug", 2);
    await commandUnsetMaterial(vault, slug, options);
  } else if (command === "set-shape") {
    const slug = positional[1];
    if (!slug) fail("set-shape 需要 slug", 2);
    await commandSetShape(vault, slug, options);
  } else if (command === "candidates") {
    await commandCandidates(vault, options);
  } else {
    fail(`未知命令：${command}`, 2);
  }
}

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
