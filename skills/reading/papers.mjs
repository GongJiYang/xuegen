#!/usr/bin/env node
// Xuegen 书房·论文：待读清单与「一篇一页」的要点登记页。无第三方依赖。
// <vault> 为 Wiki 库根目录；论文页在 <vault>/wiki/knowledge/sources/<slug>.md，
// slug = <添加日期>-<标题生成的英文 slug>。论文不排日子：收进待读、点了才读。
//   node papers.mjs add <vault> --title <标题> --file <库内路径> [--url <链接>] [--authors <作者>]
//       [--year <年>] [--pages N] [--priority high|medium|low] [--cards on|off] [--today YYYY-MM-DD] [--json]
//   node papers.mjs list <vault> [--json]
//   node papers.mjs priority <vault> <slug> --set high|medium|low [--json]
//   node papers.mjs cards <vault> <slug> --set on|off [--json]
//   node papers.mjs done <vault> <slug> --mode proxy|self --text-file <要点文件> [--today YYYY-MM-DD] [--json]
//   node papers.mjs drop <vault> <slug> [--json]
//   node papers.mjs show <vault> <slug> [--json]
// 所有命令支持 --json；日期由 --today 注入，默认本地日期。
// 写入命令（add / priority / cards / done / drop）写完各记一笔 jj（库是 jj 仓库时）；
// 提交失败或跳过不阻断，--json 里有 committed。
// 脚本只管状态和写文件：下载 PDF、读原文、写要点是模型的事——done 的 --text-file
// 内容原样替换 `## 要点` 一节（到下一个 `## ` 或文末）。
// 论文页 frontmatter 单行 key: value；只认这些键：
// kind/status/priority/mode/cards/title/authors/year/url/file/pages/added/read。
// 字符串字段（mode/cards/title/authors/year/url/file/read）始终以双引号写入；
// status: inbox | done | dropped，priority: high | medium | low，pages 是数字。
import { readFile, writeFile, readdir, rename, mkdir } from "node:fs/promises";
import { existsSync, realpathSync, statSync } from "node:fs";
import { join, resolve, isAbsolute } from "node:path";
import { fileURLToPath } from "node:url";
import { jjCommit } from "../course/close/jj.mjs";

const FIELD_ORDER = [
  "kind",
  "status",
  "priority",
  "mode",
  "cards",
  "title",
  "authors",
  "year",
  "url",
  "file",
  "pages",
  "added",
  "read",
];
const KNOWN_KEYS = new Set(FIELD_ORDER);
// 始终以双引号写入的字符串字段；status/priority/kind 是取值固定的记号，pages/added 是数字与日期。
const STRING_FIELDS = new Set(["mode", "cards", "title", "authors", "year", "url", "file", "read"]);
const PRIORITIES = ["high", "medium", "low"];
const CARDS_VALUES = ["on", "off"];
const MODES = ["proxy", "self"];
const BAD_SLUG = /[/\\:*?"<>|#^[\]]/;
const DIGEST_HEADING = "## 要点";
const UNREAD = "（还没读）";

function fail(message) {
  process.stderr.write(`papers: ${message}\n`);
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

function todayFrom(options) {
  if (options.today === undefined) return localDate();
  if (!isDate(options.today)) fail(`--today 日期非法：${options.today}`);
  return options.today;
}

// 解析 CLI 参数：位置参数放入 positional，其余按 --key value 读入 options。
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

function validSlug(slug) {
  return (
    slug.length > 0 &&
    slug !== "." &&
    slug !== ".." &&
    !BAD_SLUG.test(slug) &&
    !/\s/.test(slug)
  );
}

// 标题 → 英文 slug：转小写、非 a-z0-9 连成 -、去首尾 -、截 60；
// 一个 a-z0-9 都不剩（纯中文等）时用 paper。
export function paperSlug(title, added) {
  let base = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60)
    .replace(/-+$/, "");
  if (base === "") base = "paper";
  return `${added}-${base}`;
}

// 解析登记页：frontmatter 单行 key: value，只收上面列出的键（引号去掉），其余行与键忽略；
// 没有 frontmatter 返回 null（比如普通登记页 2026-11-05-ctm.md，list 跳过它）。
export function parseSourcePage(text) {
  const lines = text.split("\n");
  if (lines[0] !== "---") return null;
  const end = lines.indexOf("---", 1);
  if (end === -1) return null;
  const fields = [];
  for (const raw of lines.slice(1, end)) {
    const match = raw.match(/^([A-Za-z_][\w-]*):\s?(.*)$/);
    if (!match || !KNOWN_KEYS.has(match[1])) continue;
    let value = match[2].trim();
    if (value.startsWith('"') && value.endsWith('"') && value.length >= 2) {
      value = value.slice(1, -1);
      if (STRING_FIELDS.has(match[1])) value = unescapeString(value);
    }
    fields.push({ key: match[1], value });
  }
  return { fields, body: lines.slice(end + 1) };
}

function field(page, key) {
  const found = page.fields.find((entry) => entry.key === key);
  return found ? found.value : "";
}

function setField(page, key, value) {
  const found = page.fields.find((entry) => entry.key === key);
  if (found) found.value = value;
  else page.fields.push({ key, value });
}

// 转义 `\` 与 `"`，得到可作为 YAML 双引号标量的内层文本。
function escapeString(value) {
  return String(value).replace(/\\/g, "\\\\").replace(/"/g, '\\"');
}

// escapeString 的逆运算，仅还原 `\\` 与 `\"`，其他反斜杠原样保留。
function unescapeString(value) {
  return String(value).replace(/\\(["\\])/g, "$1");
}

function quoteString(value) {
  return `"${escapeString(value)}"`;
}

// 渲染 frontmatter：字段按 FIELD_ORDER 排；正文末尾空行裁掉。
function renderPage(fields, body) {
  const known = new Map(fields.map((entry) => [entry.key, entry.value]));
  const ordered = [];
  for (const key of FIELD_ORDER) {
    if (!known.has(key)) continue;
    ordered.push({ key, value: known.get(key) });
    known.delete(key);
  }
  for (const [key, value] of known) ordered.push({ key, value });
  const fm = ["---", ...ordered.map(renderField), "---"];
  let last = body.length;
  while (last > 0 && body[last - 1].trim() === "") last -= 1;
  return [...fm, ...body.slice(0, last)].join("\n") + "\n";
}

// 单行渲染：字符串字段始终加双引号并转义；其余字段空值写 `""`，否则原样。
function renderField(entry) {
  if (STRING_FIELDS.has(entry.key)) return `${entry.key}: ${quoteString(entry.value)}`;
  if (entry.value === "") return `${entry.key}: ""`;
  return `${entry.key}: ${entry.value}`;
}

// 原子写入：写临时文件再 rename，避免半截文件。
async function writeAtomic(file, text) {
  const tmp = `${file}.tmp-${process.pid}-${Date.now()}`;
  await writeFile(tmp, text, "utf8");
  await rename(tmp, file);
}

// Wiki 目录：<vault>/wiki，不存在时拒绝操作（不自动创建 wiki/ 本身）。
function wikiDir(vault) {
  return join(vault, "wiki");
}

// 校验 <vault> 确实为 Wiki 库根目录（存在 wiki/ 子目录），否则报错退出。
function requireVault(vault) {
  const dir = wikiDir(vault);
  if (!existsSync(dir)) fail(`不是 Wiki 库根目录：${vault}（缺少 wiki/ 子目录）`);
  return dir;
}

// 登记页目录：wiki/knowledge/sources。
function sourcesDir(vault) {
  return join(wikiDir(vault), "knowledge", "sources");
}

function paperPath(vault, slug) {
  return join(sourcesDir(vault), `${slug}.md`);
}

// ---- 读取 ----

// 扫 sources 下所有 kind: paper 的页；无 frontmatter 或 kind 不对的跳过。
async function loadPapers(vault) {
  const dir = sourcesDir(vault);
  if (!existsSync(dir)) return [];
  const names = (await readdir(dir)).filter((name) => name.endsWith(".md")).sort();
  const papers = [];
  for (const name of names) {
    const file = join(dir, name);
    const page = parseSourcePage(await readFile(file, "utf8"));
    if (page === null || field(page, "kind") !== "paper") continue;
    papers.push({ slug: name.slice(0, -3), page, file });
  }
  return papers;
}

// 按 slug 取一篇：文件不在或不是 kind: paper 都 fail。
async function loadPaper(vault, slug) {
  if (!validSlug(slug)) fail(`slug 非法：${slug}`);
  const file = paperPath(vault, slug);
  if (!existsSync(file)) fail(`论文页不存在：${slug}`);
  const page = parseSourcePage(await readFile(file, "utf8"));
  if (page === null || field(page, "kind") !== "paper") fail(`不是论文页：${slug}`);
  return { page, file };
}

// 页 → 条目视图（list 的每项与 show 的字段）；pages 不是非负整数时为 null。
function paperItem(slug, page) {
  const rawPages = field(page, "pages");
  return {
    slug,
    title: field(page, "title") || slug,
    authors: field(page, "authors"),
    year: field(page, "year"),
    url: field(page, "url"),
    file: field(page, "file"),
    pages: /^\d+$/.test(rawPages) ? Number(rawPages) : null,
    priority: PRIORITIES.includes(field(page, "priority")) ? field(page, "priority") : "medium",
    cards: field(page, "cards") === "on" ? "on" : "off",
    mode: field(page, "mode"),
    added: field(page, "added"),
    read: field(page, "read"),
  };
}

// `## 要点` 一节的范围：start 是标题行之后第一行，end 是下一个 `## ` 或文末。
function digestRange(body) {
  const head = body.findIndex((line) => line.trim() === DIGEST_HEADING);
  if (head === -1) return null;
  const rest = body.slice(head + 1);
  const next = rest.findIndex((line) => /^##\s/.test(line));
  return { head, start: head + 1, end: next === -1 ? body.length : head + 1 + next };
}

// 要点正文：去掉首尾空行；没有 `## 要点` 一节时是空串。
function digestOf(body) {
  const range = digestRange(body);
  if (range === null) return "";
  const lines = body.slice(range.start, range.end);
  let first = 0;
  let last = lines.length;
  while (first < last && lines[first].trim() === "") first += 1;
  while (last > first && lines[last - 1].trim() === "") last -= 1;
  return lines.slice(first, last).join("\n");
}

// ---- 命令 ----

async function commandAdd(vault, options, today) {
  const title = options.title === true ? "" : String(options.title ?? "");
  if (title === "") fail("add 需要 --title <标题>");
  const rel = options.file === true ? "" : String(options.file ?? "");
  if (rel === "") fail("add 需要 --file <库内路径>");
  // --file 是库内相对路径：绝对路径与带 .. 的（哪怕绕一圈又回库里）都不算库内。
  if (isAbsolute(rel) || rel.split(/[\\/]/).includes("..")) {
    fail(`--file 必须是库内相对路径：${rel}（先把 PDF 放进库里）`);
  }
  const abs = join(vault, rel);
  if (!existsSync(abs) || !statSync(abs).isFile()) {
    fail(`--file 指向的文件不在库里：${rel}（先把 PDF 放进库里）`);
  }
  const priority = options.priority === undefined ? "medium" : String(options.priority);
  if (!PRIORITIES.includes(priority)) fail(`--priority 非法：${priority}`);
  const cards = options.cards === undefined ? "off" : String(options.cards);
  if (!CARDS_VALUES.includes(cards)) fail(`--cards 非法：${cards}`);
  let pages = "";
  if (options.pages !== undefined) {
    const raw = String(options.pages);
    if (!/^\d+$/.test(raw) || Number(raw) <= 0) fail(`--pages 非法：${raw}`);
    pages = String(Number(raw));
  }

  const slug = paperSlug(title, today);
  const file = paperPath(vault, slug);
  if (existsSync(file)) fail(`已存在同名论文页：${slug}`);

  const fields = [
    { key: "kind", value: "paper" },
    { key: "status", value: "inbox" },
    { key: "priority", value: priority },
    { key: "mode", value: "" },
    { key: "cards", value: cards },
    { key: "title", value: title },
    { key: "authors", value: options.authors === true ? "" : String(options.authors ?? "") },
    { key: "year", value: options.year === true ? "" : String(options.year ?? "") },
    { key: "url", value: options.url === true ? "" : String(options.url ?? "") },
    { key: "file", value: rel },
    { key: "pages", value: pages },
    { key: "added", value: today },
    { key: "read", value: "" },
  ];
  const body = ["", `# ${title}`, "", DIGEST_HEADING, "", UNREAD];
  await mkdir(sourcesDir(vault), { recursive: true });
  await writeAtomic(file, renderPage(fields, body));

  const relPath = `wiki/knowledge/sources/${slug}.md`;
  const committed = jjCommit(vault, `论文 收进 ${slug} ${today}`, [relPath]);
  output(options, { slug, path: relPath, committed }, `收进待读：${slug}`);
}

async function commandList(vault, options) {
  const papers = await loadPapers(vault);
  const rank = { high: 0, medium: 1, low: 2 };
  const bySlug = (a, b) => (a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0);
  const inbox = papers
    .filter(({ page }) => field(page, "status") === "inbox" || field(page, "status") === "")
    .map(({ slug, page }) => paperItem(slug, page))
    .sort((a, b) => {
      const byPriority = (rank[a.priority] ?? 3) - (rank[b.priority] ?? 3);
      if (byPriority !== 0) return byPriority;
      const byAdded = a.added < b.added ? -1 : a.added > b.added ? 1 : 0;
      if (byAdded !== 0) return byAdded;
      return bySlug(a, b);
    });
  const done = papers
    .filter(({ page }) => field(page, "status") === "done")
    .map(({ slug, page }) => paperItem(slug, page))
    .sort((a, b) => (a.read < b.read ? 1 : a.read > b.read ? -1 : bySlug(a, b)));
  output(options, { inbox, done }, () => {
    const line = (item) =>
      `${item.priority} ${item.title}（${item.pages ?? "?"} 页 · ${item.added} 收进来）`;
    return ["待读", ...inbox.map(line), "", "读完", ...done.map(line)].join("\n");
  });
}

async function commandPriority(vault, positional, options, today) {
  const slug = positional[0];
  if (!slug) fail("priority 需要 slug");
  const value = String(options.set ?? "");
  if (!PRIORITIES.includes(value)) fail(`--set 非法：${value}`);
  const { page, file } = await loadPaper(vault, slug);
  setField(page, "priority", value);
  await writeAtomic(file, renderPage(page.fields, page.body));
  const committed = jjCommit(vault, `论文 优先级 ${slug} ${value} ${today}`, [
    `wiki/knowledge/sources/${slug}.md`,
  ]);
  output(options, { slug, priority: value, committed }, `优先级：${slug} → ${value}`);
}

async function commandCards(vault, positional, options, today) {
  const slug = positional[0];
  if (!slug) fail("cards 需要 slug");
  const value = String(options.set ?? "");
  if (!CARDS_VALUES.includes(value)) fail(`--set 非法：${value}`);
  const { page, file } = await loadPaper(vault, slug);
  setField(page, "cards", value);
  await writeAtomic(file, renderPage(page.fields, page.body));
  const committed = jjCommit(vault, `论文 做卡 ${slug} ${value} ${today}`, [
    `wiki/knowledge/sources/${slug}.md`,
  ]);
  output(options, { slug, cards: value, committed }, `做卡：${slug} → ${value}`);
}

async function commandDone(vault, positional, options, today) {
  const slug = positional[0];
  if (!slug) fail("done 需要 slug");
  const mode = String(options.mode ?? "");
  if (!MODES.includes(mode)) fail(`--mode 非法：${mode}（proxy | self）`);
  const textFile = options["text-file"] === true ? "" : String(options["text-file"] ?? "");
  if (textFile === "") fail("done 需要 --text-file <要点文件>");
  if (!existsSync(resolve(textFile))) fail(`要点文件不存在：${textFile}`);
  const digest = (await readFile(resolve(textFile), "utf8")).trim();
  if (digest === "") fail(`要点文件是空的：${textFile}`);

  const { page, file } = await loadPaper(vault, slug);
  if (field(page, "status") !== "inbox" && field(page, "status") !== "") {
    fail(`不是待读的论文：${slug}（status: ${field(page, "status")}）`);
  }
  const range = digestRange(page.body);
  if (range === null) fail(`${slug} 的页里缺少 ${DIGEST_HEADING} 一节`);

  const after = page.body.slice(range.end);
  const gap = after.length > 0 && /^##\s/.test(after[0]) ? [""] : [];
  const body = [
    ...page.body.slice(0, range.head),
    DIGEST_HEADING,
    "",
    ...digest.split("\n"),
    ...gap,
    ...after,
  ];
  setField(page, "status", "done");
  setField(page, "mode", mode);
  setField(page, "read", today);
  await writeAtomic(file, renderPage(page.fields, body));

  const committed = jjCommit(vault, `论文 读完 ${slug} ${today}`, [
    `wiki/knowledge/sources/${slug}.md`,
  ]);
  output(options, { slug, mode, read: today, committed }, `读完：${slug}（${mode}）`);
}

async function commandDrop(vault, positional, options) {
  const slug = positional[0];
  if (!slug) fail("drop 需要 slug");
  const { page, file } = await loadPaper(vault, slug);
  setField(page, "status", "dropped");
  await writeAtomic(file, renderPage(page.fields, page.body));
  const committed = jjCommit(vault, `论文 不读了 ${slug}`, [
    `wiki/knowledge/sources/${slug}.md`,
  ]);
  output(options, { slug, dropped: true, committed }, `不读了：${slug}`);
}

async function commandShow(vault, positional, options) {
  const slug = positional[0];
  if (!slug) fail("show 需要 slug");
  const { page } = await loadPaper(vault, slug);
  const item = paperItem(slug, page);
  const digest = digestOf(page.body);
  output(
    options,
    { ...item, status: field(page, "status") || "inbox", digest },
    () => page.body.join("\n").trim(),
  );
}

// 统一输出：--json 输出机器可读，否则调用 render（字符串或函数）。
function output(options, data, render) {
  if (options.json) {
    const payload = typeof data === "function" ? data() : data;
    process.stdout.write(`${JSON.stringify(payload)}\n`);
    return;
  }
  const text = typeof render === "function" ? render() : render;
  process.stdout.write(`${text}\n`);
}

function usage() {
  return [
    "书房·论文：待读清单与一篇一页的要点登记（papers）",
    "",
    "用法：",
    "  node papers.mjs add <vault> --title <标题> --file <库内路径> [--url <链接>] [--authors <作者>]",
    "      [--year <年>] [--pages N] [--priority high|medium|low] [--cards on|off] [--today YYYY-MM-DD] [--json]",
    "  node papers.mjs list <vault> [--json]",
    "  node papers.mjs priority <vault> <slug> --set high|medium|low [--json]",
    "  node papers.mjs cards <vault> <slug> --set on|off [--json]",
    "  node papers.mjs done <vault> <slug> --mode proxy|self --text-file <要点文件> [--today YYYY-MM-DD] [--json]",
    "  node papers.mjs drop <vault> <slug> [--json]",
    "  node papers.mjs show <vault> <slug> [--json]",
    "",
    "<vault> 为 Wiki 库根目录，须包含 wiki/ 子目录；论文页在 wiki/knowledge/sources/<slug>.md，",
    "slug = <添加日期>-<标题生成的英文 slug>（纯中文标题用 paper）。论文不排日子、点了才读。",
    "add：收进待读；--file 必须是库内已存在的文件。priority/cards 默认 medium/off。",
    "list：待读按 priority（high→medium→low）→ 收进日期 → slug 排；读完按读的那天倒排；",
    "不读的不列。",
    "done：只对 status: inbox 的页；--text-file 的内容（不能为空）整节替换 `## 要点`，",
    "status 记 done、mode 记 proxy|self、read 记今天。drop：记 status: dropped。",
    "show：看一篇，--json 里 digest 是 `## 要点` 的正文。",
    "写入命令（add / priority / cards / done / drop）写完各记一笔 jj（库是 jj 仓库时）；",
    "提交失败或跳过不阻断，--json 里有 committed。",
    "",
    "选项：",
    "  --today YYYY-MM-DD  注入「今天」（测试用），默认本地日期",
    "  --json              输出机器可读结果",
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
  const today = todayFrom(options);
  const vaultArg = () => resolve(positional[0] ?? fail(`${command} 需要 vault 路径`));

  if (command === "add") {
    const vault = vaultArg();
    requireVault(vault);
    await commandAdd(vault, options, today);
  } else if (command === "list") {
    const vault = vaultArg();
    requireVault(vault);
    await commandList(vault, options);
  } else if (command === "priority") {
    const vault = vaultArg();
    requireVault(vault);
    await commandPriority(vault, positional.slice(1), options, today);
  } else if (command === "cards") {
    const vault = vaultArg();
    requireVault(vault);
    await commandCards(vault, positional.slice(1), options, today);
  } else if (command === "done") {
    const vault = vaultArg();
    requireVault(vault);
    await commandDone(vault, positional.slice(1), options, today);
  } else if (command === "drop") {
    const vault = vaultArg();
    requireVault(vault);
    await commandDrop(vault, positional.slice(1), options);
  } else if (command === "show") {
    const vault = vaultArg();
    requireVault(vault);
    await commandShow(vault, positional.slice(1), options);
  } else {
    fail(`未知命令：${command}`);
  }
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
