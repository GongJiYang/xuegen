#!/usr/bin/env node
// Xuegen 每日必做：条目（名字 + 星期）与每天的勾选记录。无第三方依赖。
// <vault> 为 Wiki 库根目录；库页固定为 <vault>/wiki/routine.md，格式：
//   # 每日必做
//   ## 条目
//   - 背单词 30 个 · 一二三四五六日
//   ## 记录
//   - 2026-12-05：背单词 30 个；锻炼 20 分钟
//   node routine.mjs list <vault> [--date YYYY-MM-DD] [--json]
//   node routine.mjs add <vault> --name <名字> [--days 1234567] [--date YYYY-MM-DD] [--json]
//   node routine.mjs rename <vault> --name <名字> --to <新名字> [--date YYYY-MM-DD] [--json]
//   node routine.mjs days <vault> --name <名字> --set 135 [--date YYYY-MM-DD] [--json]
//   node routine.mjs move <vault> --name <名字> --to <从 0 起的位置> [--date YYYY-MM-DD] [--json]
//   node routine.mjs remove <vault> --name <名字> [--date YYYY-MM-DD] [--json]
//   node routine.mjs check <vault> --name <名字> --date YYYY-MM-DD [--json]
//   node routine.mjs uncheck <vault> --name <名字> --date YYYY-MM-DD [--json]
// 所有命令支持 --json；日期一律 --date 注入，缺省用本地日期。
// 写命令写完记一笔 jj（库是 jj 仓库时）；提交失败或跳过不阻断，--json 里有 committed。
// 条目名去首尾空白后 1–40 字，不得含 ； · ： 或换行，条目间不得重名。
// 星期字按「一二三四五六日」对应 1–7；条目的先后就是排序。
import { readFile, writeFile, rename, mkdir } from "node:fs/promises";
import { existsSync, realpathSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { jjCommit } from "../course/close/jj.mjs";

const TITLE = "# 每日必做";
const ITEMS_HEADING = "## 条目";
const RECORDS_HEADING = "## 记录";
const WEEK_CHARS = ["一", "二", "三", "四", "五", "六", "日"];
const BAD_NAME = /[；·：\n\r]/;
const REL_PATH = "wiki/routine.md";
let JSON_MODE = false;

function fail(message) {
  process.stderr.write(`routine: ${message}\n`);
  if (JSON_MODE) process.stdout.write(`${JSON.stringify({ error: message })}\n`);
  process.exit(1);
}

function localDate() {
  const now = new Date();
  const pad = (n) => String(n).padStart(2, "0");
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

function isDate(text) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return false;
  const time = Date.parse(`${text}T00:00:00Z`);
  if (Number.isNaN(time)) return false;
  return new Date(time).toISOString().slice(0, 10) === text;
}

function dateFrom(options) {
  if (options.date === undefined) return localDate();
  const value = options.date === true ? "" : String(options.date);
  if (!isDate(value)) fail(`--date 日期非法：${value}`);
  return value;
}

function parseArgs(argv) {
  const positional = [];
  const options = {};
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (!token.startsWith("--")) {
      positional.push(token);
      continue;
    }
    const body = token.slice(2);
    if (body.includes("=")) {
      const eq = body.indexOf("=");
      options[body.slice(0, eq)] = body.slice(eq + 1);
      continue;
    }
    const next = argv[i + 1];
    if (next === undefined || next.startsWith("--")) {
      options[body] = true;
    } else {
      options[body] = next;
      i += 1;
    }
  }
  return { positional, options };
}

function optionText(options, key) {
  const value = options[key];
  if (value === undefined || value === true) return "";
  return String(value);
}

function dayNumber(date) {
  const day = new Date(`${date}T00:00:00Z`).getUTCDay();
  return day === 0 ? 7 : day;
}

function addDays(date, delta) {
  const [year, month, day] = date.split("-").map(Number);
  const time = Date.UTC(year, month - 1, day) + delta * 86_400_000;
  return new Date(time).toISOString().slice(0, 10);
}

function nameError(name) {
  const trimmed = name.trim();
  const length = [...trimmed].length;
  if (length < 1 || length > 40) return `名字长度须为 1–40 字：${JSON.stringify(name)}`;
  if (BAD_NAME.test(trimmed)) return `名字不得含 ； · ： 或换行：${trimmed}`;
  return null;
}

function cleanName(raw) {
  const name = String(raw).trim();
  const error = nameError(name);
  if (error !== null) fail(error);
  return name;
}

// 解析 --days / --set 的数字串（1–7），去重后按升序返回。
function parseDays(raw, { allowEmpty = false } = {}) {
  const text = String(raw);
  if (text === "" && !allowEmpty) fail("星期不能为空（至少一天）");
  if (!/^[1-7]*$/.test(text)) fail(`星期串非法：${text}（只用 1–7）`);
  const numbers = [...new Set([...text].map(Number))].sort((a, b) => a - b);
  if (numbers.length === 0 && !allowEmpty) fail("星期不能为空（至少一天）");
  return numbers;
}

function daysToChars(days) {
  return days.map((day) => WEEK_CHARS[day - 1]).join("");
}

function charsToDays(chars) {
  const numbers = [];
  for (const char of chars) {
    const index = WEEK_CHARS.indexOf(char);
    if (index === -1) fail(`星期字非法：${char}`);
    numbers.push(index + 1);
  }
  return [...new Set(numbers)].sort((a, b) => a - b);
}

// ---- 读写 ----

function routinePath(vault) {
  return join(vault, "wiki", "routine.md");
}

async function load(vault) {
  const file = routinePath(vault);
  if (!existsSync(file)) return { items: [], records: new Map() };
  return parse(await readFile(file, "utf8"));
}

function parse(text) {
  const items = [];
  const records = new Map();
  let section = "";
  for (const raw of text.split("\n")) {
    const line = raw.trimEnd();
    if (line.trim() === ITEMS_HEADING) {
      section = "items";
      continue;
    }
    if (line.trim() === RECORDS_HEADING) {
      section = "records";
      continue;
    }
    if (line.trim() === TITLE || line.trim() === "") continue;
    if (!line.startsWith("- ")) continue;
    if (section === "items") {
      const match = line.match(/^-\s+(.*?)\s*·\s*([一二三四五六日]+)\s*$/);
      if (!match) continue;
      const name = match[1].trim();
      const error = nameError(name);
      if (error !== null) fail(error);
      if (items.some((item) => item.name === name)) fail(`条目重名：${name}`);
      items.push({ name, days: charsToDays(match[2]) });
    } else if (section === "records") {
      const match = line.match(/^-\s+(\d{4}-\d{2}-\d{2})：\s*(.*)$/);
      if (!match || !isDate(match[1])) continue;
      const names = match[2]
        .split("；")
        .map((name) => name.trim())
        .filter((name) => name !== "");
      records.set(match[1], [...new Set(names)]);
    }
  }
  return { items, records };
}

function render(state) {
  const itemLines = state.items.map((item) => `- ${item.name} · ${daysToChars(item.days)}`);
  const recordLines = [];
  const dates = [...state.records.keys()].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  for (const date of dates) {
    const names = state.records.get(date) ?? [];
    if (names.length === 0) continue;
    recordLines.push(`- ${date}：${names.join("；")}`);
  }
  return [
    TITLE,
    "",
    ITEMS_HEADING,
    ...itemLines,
    "",
    RECORDS_HEADING,
    ...recordLines,
    "",
  ].join("\n");
}

async function writeAtomic(file, text) {
  const tmp = `${file}.tmp-${process.pid}-${Date.now()}`;
  await writeFile(tmp, text, "utf8");
  await rename(tmp, file);
}

async function save(vault, state) {
  const dir = join(vault, "wiki");
  if (!existsSync(dir)) fail(`不是 Wiki 库根目录：${vault}（缺少 wiki/ 子目录）`);
  await mkdir(dir, { recursive: true });
  await writeAtomic(routinePath(vault), render(state));
}

// ---- 视图 ----

function buildState(state, date) {
  const names = state.items.map((item) => item.name);
  const dayView = (day) => {
    const due = state.items
      .filter((item) => item.days.includes(dayNumber(day)))
      .map((item) => item.name);
    const recorded = state.records.get(day) ?? [];
    const done = recorded.filter((name) => names.includes(name));
    return { date: day, due, done };
  };
  const week = [];
  for (let offset = -6; offset <= 0; offset += 1) week.push(dayView(addDays(date, offset)));
  return {
    items: state.items.map((item) => ({ name: item.name, days: [...item.days] })),
    date,
    due: dayView(date).due,
    done: dayView(date).done,
    week,
  };
}

function output(options, data, render) {
  if (options.json) {
    const payload = typeof data === "function" ? data() : data;
    process.stdout.write(`${JSON.stringify(payload)}\n`);
    return;
  }
  const text = typeof render === "function" ? render() : render;
  process.stdout.write(`${text}\n`);
}

// 勾选 / 取消：保持条目顺序；删掉空行；已勾 / 未勾都不报错、不重复。
function toggle(state, name, date, checked) {
  const names = [...(state.records.get(date) ?? [])];
  const at = names.indexOf(name);
  if (checked && at === -1) names.push(name);
  if (!checked && at !== -1) names.splice(at, 1);
  const order = new Map(state.items.map((item, index) => [item.name, index]));
  const known = names.filter((entry) => order.has(entry)).sort((a, b) => order.get(a) - order.get(b));
  const unknown = names.filter((entry) => !order.has(entry));
  const next = [...known, ...unknown];
  if (next.length === 0) state.records.delete(date);
  else state.records.set(date, next);
}

// ---- 命令 ----

async function commandList(vault, options, date) {
  const state = await load(vault);
  const view = buildState(state, date);
  output(options, view, () =>
    [
      `每日必做 ${date}`,
      ...view.items.map((item) => `${item.due.includes(item.name) ? "·" : " "} ${item.name}`),
    ].join("\n"),
  );
}

async function commandAdd(vault, options, date) {
  const name = cleanName(optionText(options, "name"));
  const state = await load(vault);
  if (state.items.some((item) => item.name === name)) fail(`条目已存在：${name}`);
  const days = options.days === undefined ? [1, 2, 3, 4, 5, 6, 7] : parseDays(optionText(options, "days"));
  state.items.push({ name, days });
  await save(vault, state);
  const committed = jjCommit(vault, `每日必做：加 ${name}`, [REL_PATH]) === "ok";
  output(options, { ...buildState(state, date), committed }, `加：${name}`);
}

async function commandRename(vault, options, date) {
  const name = cleanName(optionText(options, "name"));
  const to = cleanName(optionText(options, "to"));
  const state = await load(vault);
  const item = state.items.find((entry) => entry.name === name);
  if (!item) fail(`条目不存在：${name}`);
  if (to !== name && state.items.some((entry) => entry.name === to)) fail(`条目已存在：${to}`);
  item.name = to;
  for (const [day, names] of state.records) {
    const next = [...new Set(names.map((entry) => (entry === name ? to : entry)))];
    if (next.length === 0) state.records.delete(day);
    else state.records.set(day, next);
  }
  await save(vault, state);
  const committed = jjCommit(vault, `每日必做：改名 ${name} → ${to}`, [REL_PATH]) === "ok";
  output(options, { ...buildState(state, date), committed }, `改名：${name} → ${to}`);
}

async function commandDays(vault, options, date) {
  const name = cleanName(optionText(options, "name"));
  if (!("set" in options)) fail("days 需要 --set <1234567>");
  const days = parseDays(optionText(options, "set"));
  const state = await load(vault);
  const item = state.items.find((entry) => entry.name === name);
  if (!item) fail(`条目不存在：${name}`);
  item.days = days;
  await save(vault, state);
  const committed = jjCommit(vault, `每日必做：改星期 ${name} ${days.join("")}`, [REL_PATH]) === "ok";
  output(options, { ...buildState(state, date), committed }, `星期：${name} → ${days.join("")}`);
}

async function commandMove(vault, options, date) {
  const name = cleanName(optionText(options, "name"));
  const raw = optionText(options, "to");
  if (!/^-?\d+$/.test(raw)) fail(`--to 位置非法：${raw}`);
  const target = Number(raw);
  const state = await load(vault);
  const at = state.items.findIndex((entry) => entry.name === name);
  if (at === -1) fail(`条目不存在：${name}`);
  const [item] = state.items.splice(at, 1);
  const index = Math.max(0, Math.min(state.items.length, target));
  state.items.splice(index, 0, item);
  await save(vault, state);
  const committed = jjCommit(vault, `每日必做：移动 ${name} → ${index}`, [REL_PATH]) === "ok";
  output(options, { ...buildState(state, date), committed }, `移动：${name} → ${index}`);
}

async function commandRemove(vault, options, date) {
  const name = cleanName(optionText(options, "name"));
  const state = await load(vault);
  const at = state.items.findIndex((entry) => entry.name === name);
  if (at === -1) fail(`条目不存在：${name}`);
  state.items.splice(at, 1);
  await save(vault, state);
  const committed = jjCommit(vault, `每日必做：删 ${name}`, [REL_PATH]) === "ok";
  output(options, { ...buildState(state, date), committed }, `删：${name}`);
}

async function commandCheck(vault, options, date, checked) {
  const name = cleanName(optionText(options, "name"));
  const state = await load(vault);
  if (!state.items.some((entry) => entry.name === name)) fail(`条目不存在：${name}`);
  toggle(state, name, date, checked);
  await save(vault, state);
  const verb = checked ? "勾" : "去勾";
  const committed = jjCommit(vault, `每日必做：${verb} ${name} ${date}`, [REL_PATH]) === "ok";
  output(options, { ...buildState(state, date), committed }, `${verb}：${name} ${date}`);
}

function usage() {
  return [
    "每日必做：条目与每天的勾选记录（routine）",
    "",
    "用法：",
    "  node routine.mjs list <vault> [--date YYYY-MM-DD] [--json]",
    "  node routine.mjs add <vault> --name <名字> [--days 1234567] [--json]",
    "  node routine.mjs rename <vault> --name <名字> --to <新名字> [--json]",
    "  node routine.mjs days <vault> --name <名字> --set 135 [--json]",
    "  node routine.mjs move <vault> --name <名字> --to <从 0 起的位置> [--json]",
    "  node routine.mjs remove <vault> --name <名字> [--json]",
    "  node routine.mjs check <vault> --name <名字> --date YYYY-MM-DD [--json]",
    "  node routine.mjs uncheck <vault> --name <名字> --date YYYY-MM-DD [--json]",
    "",
    "库页：<vault>/wiki/routine.md。星期字按「一二三四五六日」对应 1–7。",
    "写命令写完记一笔 jj（库是 jj 仓库时），提交失败或跳过不阻断。",
    "",
    "选项：",
    "  --date YYYY-MM-DD  注入日期，默认本地日期",
    "  --json             输出机器可读结果",
  ].join("\n");
}

async function main() {
  const raw = process.argv.slice(2);
  if (raw.length === 0 || raw[0] === "--help" || raw[0] === "-h") {
    process.stdout.write(`${usage()}\n`);
    return;
  }
  const command = raw[0];
  const { positional, options } = parseArgs(raw.slice(1));
  JSON_MODE = Boolean(options.json);
  const date = dateFrom(options);
  const vaultArg = () => resolve(positional[0] ?? fail(`${command} 需要 vault 路径`));

  if (command === "list") {
    await commandList(vaultArg(), options, date);
  } else if (command === "add") {
    await commandAdd(vaultArg(), options, date);
  } else if (command === "rename") {
    await commandRename(vaultArg(), options, date);
  } else if (command === "days") {
    await commandDays(vaultArg(), options, date);
  } else if (command === "move") {
    await commandMove(vaultArg(), options, date);
  } else if (command === "remove") {
    await commandRemove(vaultArg(), options, date);
  } else if (command === "check") {
    await commandCheck(vaultArg(), options, date, true);
  } else if (command === "uncheck") {
    await commandCheck(vaultArg(), options, date, false);
  } else {
    fail(`未知命令：${command}`);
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
