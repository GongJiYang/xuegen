#!/usr/bin/env node
// Xuegen 书房：自己读的整本书的排期与进度。无第三方依赖。
// <vault> 为 Wiki 库根目录；书页在 <vault>/wiki/shelf/<slug>.md，目录页是 index.md。
//   node bookshelf.mjs list <vault> [--today YYYY-MM-DD] [--from YYYY-MM-DD --to YYYY-MM-DD] [--json]
//   node bookshelf.mjs today <vault> [--today YYYY-MM-DD] [--json]
//   node bookshelf.mjs done <vault> <slug> [--today YYYY-MM-DD] [--json]
//     （同一天只能记一段；导读书 slot: guided 不受此限，一日可读两段）
//   node bookshelf.mjs pause <vault> <slug> [--today YYYY-MM-DD] [--json]
//   node bookshelf.mjs resume <vault> <slug> [--today YYYY-MM-DD] [--json]
//     （暂停＝停在当前进度、不再往后排；恢复＝从明天接着排）
//   node bookshelf.mjs plan <vault> <slug> [--today YYYY-MM-DD] [--write] [--json]
//   node bookshelf.mjs index <vault> [--today YYYY-MM-DD] [--write] [--json]
//   node bookshelf.mjs extract <vault> <slug> --page <n> --text <原句> [--today YYYY-MM-DD] [--json]
//   node bookshelf.mjs card <vault> <slug> --index <逗号分隔的序号> [--today YYYY-MM-DD] [--json]
//   node bookshelf.mjs target <vault> <slug> (--date YYYY-MM-DD | --clear) [--json]
//   node bookshelf.mjs week <vault> [--today YYYY-MM-DD] [--from YYYY-MM-DD] [--json]
//   node bookshelf.mjs check <vault> [<slug>] [--json]
//   node bookshelf.mjs draft <list|check|accept|drop> <vault> [<slug>] [--option <排法>] [--today YYYY-MM-DD] [--json]
//   node bookshelf.mjs mode <vault> <slug> --set self|proxy|course [--today YYYY-MM-DD] [--json]
//   node bookshelf.mjs cards <vault> <slug> --set on|off [--json]
//   node bookshelf.mjs digest next <vault> <slug> [--today YYYY-MM-DD] [--json]
//   node bookshelf.mjs digest save <vault> <slug> --index N --text-file <路径> [--today YYYY-MM-DD] [--json]
//   node bookshelf.mjs digest seen <vault> <slug> --index N [--today YYYY-MM-DD] [--json]
//   node bookshelf.mjs digest show <vault> <slug> --index N [--json]
//   node bookshelf.mjs outline <vault> <slug> [--today YYYY-MM-DD] [--json]
// 所有命令支持 --json；日期由 --today 注入，默认本地日期。
// 写完各记一笔 jj（库是 jj 仓库时；除 draft drop 外都先重画 index.md）；
// 提交失败或跳过不阻断，--json 里有 committed。
// 书页 frontmatter：kind/slot/order/status/title/short/source/file/page_offset/started/position/target；
// 加书草稿另有 reason（学根写的「为什么这样切」）；
// 导读书（slot: guided）另有 subject/days/limit：subject 是周期页模板辅助列的科目 slug，
// days 是导读日（mon,wed 逗号分隔），limit 是每次 ≤ N 分钟（只作提示）。
// 正文 `## 分段` 每行 `N. <标题> pp.<起>–<止>`；`## 排期` 两个 xuegen:shelf 标记间由本脚本生成；
// `## 读书记录` 每行 `- <日期>: <说明>`；`## 讲后读已读` 每行 `- pp.<页码列表> · <课程slug> · <标签> · <日期>`
// （旧书页里这一节叫 `## 核心页已读`，读取兼容，再写入时就地改名）；
// `## 摘录` 每行 `- p.<页码>: <原句> <标记>`，标记是行尾的 `#待做卡` 或 `#卡/<日期>`。
// 代读书的要点每段一节 `## 要点 · 第 N 段　<段名>（pp.a–b）`，按段号升序放在
// `## 读书记录` 之前（有 `## 摘录` 就在它之后）；要点由模型写好、digest save 落盘。
// 规则：每天一段（每块 ≤ 10 页），计划内一次只读一本，
// 读完自动开 order 最小的 queued；计划外同时最多一本在读。只排页码与日期，不估时长。
// 导读书一段 = `## 分段` 里的一行（不按 10 页切），只在 days 的星期读，
// 同日可读两段、读完不开下一本；排期算法在 shelf-guided.mjs。
// `pace: segments` 的自读书 `## 分段` 一行一段（学根按目录切，≤ 20 页），`days`
// 写了就只在那几天读；没有 pace 的旧书照旧按 10 页切、每天一块。
// 书房每天合计 ≤ 30 页（自读 + 导读，课后读不算），`week` 报告、不拦。
// 加书先写草稿 `wiki/shelf/.drafts/<slug>.md`，`draft check` 给几种排法，
// 用户选了 `draft accept --option` 才搬进书房。
import { readFile, writeFile, readdir, rename, mkdir, unlink } from "node:fs/promises";
import { existsSync, readFileSync, realpathSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve, basename } from "node:path";
import { fileURLToPath } from "node:url";
import { AFTER_HEADING, formatPageList, parsePageList } from "./shelf-after.mjs";
import { bookAfterReads } from "./course-after-reads.mjs";
import { guidedDayAt, guidedSchedule, nextGuidedDay, parseDays } from "./shelf-guided.mjs";
import { parseEntry, parseToc } from "./book-toc.mjs";
import { markSubjectScheduled, sourceTarget, subjectsBySource } from "./shelf-subject.mjs";
import { jjCommit } from "../course/close/jj.mjs";

// 页码列表的解析与格式化挪在 shelf-after.mjs（课后读与 coreOverlap 共用），这里继续导出。
export { formatPageList, parsePageList };

const INDEX_FILE = "index.md";
const PLAN_START = "<!-- xuegen:shelf:start -->";
const PLAN_END = "<!-- xuegen:shelf:end -->";
const FIELD_ORDER = [
  "kind",
  "slot",
  "mode",
  "cards",
  "order",
  "status",
  "subject",
  "pace",
  "days",
  "limit",
  "title",
  "short",
  "reason",
  "source",
  "file",
  "page_offset",
  "started",
  "position",
  "target",
];
// 始终以双引号写入的字符串字段；未加引号的 `[[...]]` 会被 YAML 当作嵌套列表。
const STRING_FIELDS = new Set(["title", "short", "reason", "source", "file"]);
const STATUSES = ["queued", "reading", "paused", "done"];
const MODES = ["self", "proxy", "course"];
const BAD_SLUG = /[/\\:*?"<>|#^[\]]/;
const SEGMENT_RE = /^\s*\d+\.\s+(.+?)\s+pp\.\s*(\d+)\s*[–-]\s*(\d+)\s*$/;
const RECORD_RE = /^-\s+(\d{4}-\d{2}-\d{2}):/;
const CORE_READ_RE =
  /^-\s+pp\.(.+?)\s+·\s+([a-z0-9-]+)\s+·\s+(.+?)\s+·\s+(\d{4}-\d{2}-\d{2})\s*$/;
// 讲后读一行一节的标题：新写入用 CORE_READ_HEADING，旧书页可能还是 LEGACY_...。
const CORE_READ_HEADING = "## 讲后读已读";
const LEGACY_CORE_READ_HEADING = "## 核心页已读";
const EXTRACT_RE = /^-\s+p\.(\d+):\s+(.*?)\s+(#待做卡|#卡\/(\d{4}-\d{2}-\d{2}))\s*$/;
const DIGEST_RE = /^##\s+要点\s+·\s+第\s+(\d+)\s+段/;

function fail(message) {
  process.stderr.write(`bookshelf: ${message}\n`);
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

function addDays(date, n) {
  const time = Date.parse(`${date}T00:00:00Z`);
  const next = new Date(time + n * 86400000);
  return next.toISOString().slice(0, 10);
}

// b - a 的天数（可负）。
function daysBetween(a, b) {
  return Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86400000);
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

// 解析书页：frontmatter 单行 key: value（值可带引号），正文其余原样保留。
function parsePage(text, file) {
  const lines = text.split("\n");
  if (lines[0] !== "---") fail(`${file} 缺少 frontmatter 起始 "---"`);
  const end = lines.indexOf("---", 1);
  if (end === -1) fail(`${file} frontmatter 未闭合`);
  const fmLines = lines.slice(1, end);
  const fields = [];
  for (const raw of fmLines) {
    const trimmed = raw.trim();
    if (trimmed === "") continue;
    const match = raw.match(/^([A-Za-z_][\w-]*):\s?(.*)$/);
    if (!match) fail(`${file} frontmatter 无法解析：${raw}`);
    let value = match[2].trim();
    if (value.startsWith('"') && value.endsWith('"') && value.length >= 2) {
      value = value.slice(1, -1);
      if (STRING_FIELDS.has(match[1])) value = unescapeString(value);
    }
    fields.push({ key: match[1], value });
  }
  return {
    fields,
    body: lines.slice(end + 1),
  };
}

export function field(page, key) {
  const found = page.fields.find((entry) => entry.key === key);
  return found ? found.value : "";
}

function sectionRange(body, heading) {
  const start = body.findIndex((line) => line.trim() === heading);
  if (start === -1) return null;
  const rest = body.slice(start + 1);
  const end = rest.findIndex((line) => /^##\s/.test(line));
  return { start: start + 1, end: end === -1 ? body.length : start + 1 + end };
}

// 渲染 frontmatter：已知字段按 FIELD_ORDER 排前（缺席的跳过，free 书可省 order），
// 其余字段原样跟在后面；正文原样。
// 正文末尾的空行被裁掉：plan/done 每次都会在章节边界插空行，若不归一化，
// 反复运行会在文件尾部逐次累积空行。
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

function setField(page, key, value) {
  const found = page.fields.find((entry) => entry.key === key);
  if (found) found.value = value;
  else page.fields.push({ key, value });
}

function removeField(page, key) {
  page.fields = page.fields.filter((entry) => entry.key !== key);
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

// 书房目录：wiki/shelf。
function shelfDir(vault) {
  return join(wikiDir(vault), "shelf");
}

// index.md 里 [[…]] 链接的前缀。
function shelfName() {
  return "shelf";
}

// ---- 书页字段访问（frontmatter 原样是字符串，这里统一落成可用值）----

export function bookSlot(page) {
  const slot = field(page, "slot");
  return slot === "free" || slot === "guided" ? slot : "planned";
}

// 读法：mode 写了合法值就用它，没写或乱写 = self（旧书页都没有 mode）。
export function bookMode(page) {
  const mode = field(page, "mode");
  return MODES.includes(mode) ? mode : "self";
}

// 做卡开关：只有写了 on 才是开。
export function bookCards(page) {
  return field(page, "cards") === "on" ? "on" : "off";
}

// 导读书的 frontmatter：days 原串（解析交给 shelf-guided 的 parseDays，坏值抛错）、
// subject（周期页模板的辅助列科目 slug）、limit（每次 ≤ N 分钟，只是提示；没有或乱写为 null）。
function bookGuidedDays(page) {
  return parseDays(field(page, "days"));
}

function bookSubject(page) {
  return field(page, "subject") || null;
}

function bookLimit(page) {
  const raw = field(page, "limit");
  if (raw === "") return null;
  const n = Number(raw);
  return Number.isInteger(n) && n > 0 ? n : null;
}

export function bookStatus(page) {
  const status = field(page, "status");
  return STATUSES.includes(status) ? status : "queued";
}

function bookOrder(page) {
  const raw = field(page, "order");
  if (raw === "") return null;
  const n = Number(raw);
  return Number.isInteger(n) ? n : null;
}

export function bookPosition(page) {
  const n = Number(field(page, "position"));
  return Number.isInteger(n) && n >= 0 ? n : 0;
}

function bookStarted(page) {
  const started = field(page, "started");
  return isDate(started) ? started : "";
}

// 目标日期：合法 YYYY-MM-DD 原样返回；空、缺失、乱写都为 null。
export function bookTarget(page) {
  const target = field(page, "target");
  return isDate(target) ? target : null;
}

export function bookTitle(page, slug) {
  return field(page, "title") || slug;
}

export function bookShort(page, slug) {
  return field(page, "short") || field(page, "title") || slug;
}

// ---- 切块与单本视图（纯函数，导出供测试）----

// 解析 `## 分段` 一节 → [{title, from, to}]；格式不对的行忽略。
export function parseSegments(body) {
  const range = sectionRange(body, "## 分段");
  if (!range) return [];
  const segments = [];
  for (const line of body.slice(range.start, range.end)) {
    const match = line.match(SEGMENT_RE);
    if (!match) continue;
    const from = Number(match[2]);
    const to = Number(match[3]);
    if (from > to) continue;
    segments.push({ title: match[1].trim(), from, to });
  }
  return segments;
}

// 每个分段：n = to - from + 1，k = ceil(n / 10)，size = ceil(n / k)；
// 从 from 起每块 size 页，最后一块到 to 为止。index 从 1 连续编号。
export function chunksOf(segments) {
  const chunks = [];
  for (const segment of segments) {
    const n = segment.to - segment.from + 1;
    const k = Math.ceil(n / 10);
    const size = Math.ceil(n / k);
    for (let from = segment.from; from <= segment.to; from += size) {
      chunks.push({
        index: chunks.length + 1,
        title: segment.title,
        from,
        to: Math.min(from + size - 1, segment.to),
      });
    }
  }
  return chunks;
}

// 用户 11-30 定：自读一段 ≤ 20 页（导读不受限），书房每天合计 ≤ 30 页（课后读不算）。
export const SEGMENT_CAP = 20;
export const DAILY_CAP = 30;

export function readCaps(env = process.env) {
  const caps = { segmentPages: SEGMENT_CAP, dailyPages: DAILY_CAP };
  try {
    const home = env.XUEGEN_HOME ? env.XUEGEN_HOME : join(homedir(), ".xuegen");
    const parsed = JSON.parse(readFileSync(join(home, "desktop.json"), "utf8"));
    if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) return caps;
    const learning = parsed.learning;
    if (typeof learning !== "object" || learning === null || Array.isArray(learning)) return caps;
    if (
      typeof learning.segmentPages === "number" &&
      Number.isInteger(learning.segmentPages) &&
      learning.segmentPages >= 10 &&
      learning.segmentPages <= 40
    ) {
      caps.segmentPages = learning.segmentPages;
    }
    if (
      typeof learning.dailyPages === "number" &&
      Number.isInteger(learning.dailyPages) &&
      learning.dailyPages >= 10 &&
      learning.dailyPages <= 80
    ) {
      caps.dailyPages = learning.dailyPages;
    }
  } catch {
    return caps;
  }
  return caps;
}

const DEFAULT_CAPS = { segmentPages: SEGMENT_CAP, dailyPages: DAILY_CAP };

// 新加的自读书写 `pace: segments`：`## 分段` 每行就是一天读的一段（学根按目录切）。
export function isPaced(page) {
  return bookSlot(page) !== "guided" && field(page, "pace") === "segments";
}

// 自读书的块：pace: segments 一行一块；旧书按 10 页切。
export function selfChunks(page) {
  const segments = parseSegments(page.body);
  return isPaced(page) ? segments.map((segment, i) => ({ index: i + 1, ...segment })) : chunksOf(segments);
}

// 自读书一周哪几天读：`days` 没写 = 每天（null）；导读书不走这里。
function selfDays(page) {
  if (bookSlot(page) === "guided") return null;
  const raw = field(page, "days");
  if (raw === "") return null;
  try {
    return parseDays(raw);
  } catch (error) {
    fail(`${page.slug ?? ""} 的 days 写错了：${error.message}`);
  }
}

// 从 from 起第 k 个读书日（k = 0 是 from 当天或之后的第一个）；没有 days 就是每天。
function readDayAt(days, from, k) {
  return days === null ? addDays(from, k) : guidedDayAt(days, from, k);
}

// 解析 `## 讲后读已读` 一节的各行 → [{pages, course, label, date}]（pages 保留原文），
// 不匹配的行忽略；没有该节返回 []。旧书页的 `## 核心页已读` 同样认（两节都在就都读）。
export function parseCoreRead(body) {
  const rows = [];
  for (let line = 0; line < body.length; line += 1) {
    const heading = body[line].trim();
    if (heading !== CORE_READ_HEADING && heading !== LEGACY_CORE_READ_HEADING) continue;
    let next = line + 1;
    for (; next < body.length && !/^##\s/.test(body[next]); next += 1) {
      const match = body[next].match(CORE_READ_RE);
      if (!match) continue;
      rows.push({ pages: match[1], course: match[2], label: match[3], date: match[4] });
    }
    line = next - 1;
  }
  return rows;
}

// 解析 `## 摘录` 一节 → [{index, page, text, carded}]；index 是匹配行从 1 起的序号，
// carded 是 `#卡/<日期>` 的日期或 null（`#待做卡`）；没有该节返回 []。
export function parseExtracts(body) {
  const range = sectionRange(body, "## 摘录");
  if (!range) return [];
  const extracts = [];
  for (const line of body.slice(range.start, range.end)) {
    const match = line.match(EXTRACT_RE);
    if (!match) continue;
    extracts.push({
      index: extracts.length + 1,
      page: Number(match[1]),
      text: match[2],
      carded: match[4] ?? null,
    });
  }
  return extracts;
}

const BAD_LINE_RULES = [
  {
    section: "## 分段",
    checked: () => true,
    valid: (text) => {
      const match = text.match(SEGMENT_RE);
      if (match === null) return false;
      return Number(match[2]) <= Number(match[3]);
    },
  },
  { section: "## 摘录", checked: () => true, valid: (text) => EXTRACT_RE.test(text) },
  { section: "## 读书记录", checked: (text) => text.startsWith("- "), valid: (text) => RECORD_RE.test(text) },
  {
    section: "## 目录",
    checked: (text) => text.startsWith("-"),
    valid: (text) => parseEntry(text.replace(/^-\s*/, "")) !== null,
  },
];

export function badLines(body) {
  const lines = Array.isArray(body) ? body : String(body ?? "").split("\n");
  let first = 0;
  while (first < lines.length && String(lines[first] ?? "").trim() === "") first += 1;
  const bad = [];
  for (const rule of BAD_LINE_RULES) {
    const range = sectionRange(lines, rule.section);
    if (range === null) continue;
    for (let i = range.start; i < range.end; i += 1) {
      const text = String(lines[i] ?? "").trim();
      if (text === "" || text.startsWith(">") || text.startsWith("<!--")) continue;
      if (!rule.checked(text)) continue;
      if (rule.valid(text)) continue;
      bad.push({ section: rule.section, line: i - first + 1, text });
    }
  }
  return bad.sort((a, b) => a.line - b.line);
}

// ---- 代读要点（`## 要点 · 第 N 段　<段名>（pp.a–b）`，每段一节）----

// 解析书页里的要点节 → [{index, heading}]，按出现顺序；heading 是去掉 `## ` 的标题文字。
export function parseDigests(body) {
  const digests = [];
  for (const line of body) {
    const match = line.match(DIGEST_RE);
    if (!match) continue;
    digests.push({ index: Number(match[1]), heading: line.trim().replace(/^##\s+/, "") });
  }
  return digests;
}

// 第 index 段要点节的正文：标题下一行到下一个 `## ` 之前（去首尾空行）；没有该节返回 null。
export function digestText(body, index) {
  for (let at = 0; at < body.length; at += 1) {
    const match = body[at].match(DIGEST_RE);
    if (!match || Number(match[1]) !== index) continue;
    let end = body.length;
    for (let i = at + 1; i < body.length; i += 1) {
      if (/^##\s/.test(body[i])) {
        end = i;
        break;
      }
    }
    const lines = body.slice(at + 1, end);
    let start = 0;
    let last = lines.length;
    while (start < last && lines[start].trim() === "") start += 1;
    while (last > start && lines[last - 1].trim() === "") last -= 1;
    return lines.slice(start, last).join("\n");
  }
  return null;
}

// 写入/替换第 index 段的要点节：已有同段号的节就整节替换；没有就插在「段号比它大的
// 第一个要点节」之前，没有更大的就插在 `## 读书记录` 之前（没有读书记录节就加在文末）。
// 节与前后各留一个空行；heading 不含 `## `（这里补）。
export function withDigest(body, index, heading, text) {
  const content = text.split("\n");
  while (content.length > 0 && content[0].trim() === "") content.shift();
  while (content.length > 0 && content[content.length - 1].trim() === "") content.pop();
  const section = [`## ${heading}`, "", ...content, ""];
  const headings = [];
  body.forEach((line, at) => {
    const match = line.match(DIGEST_RE);
    if (match) headings.push({ at, index: Number(match[1]) });
  });
  const copy = body.slice();
  const same = headings.find((entry) => entry.index === index);
  if (same !== undefined) {
    let end = body.length;
    for (let i = same.at + 1; i < body.length; i += 1) {
      if (/^##\s/.test(body[i])) {
        end = i;
        break;
      }
    }
    copy.splice(same.at, end - same.at, ...section);
    return copy;
  }
  const larger = headings.find((entry) => entry.index > index);
  const at =
    larger !== undefined
      ? larger.at
      : copy.findIndex((line) => line.trim() === "## 读书记录");
  if (at === -1) {
    if (copy.length > 0 && copy[copy.length - 1].trim() !== "") copy.push("");
    copy.push(...section);
    return copy;
  }
  const needsBlank = at > 0 && copy[at - 1].trim() !== "";
  copy.splice(at, 0, ...(needsBlank ? ["", ...section] : section));
  return copy;
}

// `## 读书记录` 里今天有「第 index 段要点已看」记录（「段」与「要点」之间没有空格，
// 与 recordDate 的「第 N 段 pp.…」区分）时返回 true。
export function digestSeen(body, index, today) {
  const range = sectionRange(body, "## 读书记录");
  if (!range) return false;
  const matcher = new RegExp(`^-\\s+${today}:\\s+第\\s+${index}\\s+段要点已看`);
  return body.slice(range.start, range.end).some((line) => matcher.test(line));
}

// 单本视图。page 是 parsePage 结果并带 slug 属性（loadBooks 会附上）。
// plannedEnd：按计划（started 起每天一段）读完的日子；started 为空时用 today 起算。
// end：预计读完 = 下一段该读的那天 + 剩余段数 - 1；读完了 = 最后一条读书记录的日期。
// late：end 比 plannedEnd 晚几天（不晚为 0）。
// target：frontmatter 里的目标日期，不是合法日期（空、缺失、乱写）为 null。
// targetLate：end 比 target 晚几天（不晚为 0）；target 为 null 时它也是 null。
// doneToday：今天的读书记录里已有「第 position 段」（今天这块已读）；
// doneChunk：已读的这块（chunks[position - 1]），doneToday 为假时是 null。
// resumedToday：今天有一条「恢复」记录（resume 当天）——chunk 是明天要读的，不是今天的。
export function bookView(page, today, afterReads = []) {
  const slot = bookSlot(page);
  const segments = parseSegments(page.body);
  // 导读的一段 = `## 分段` 里的一行，不按 10 页切；自读书走 selfChunks。
  const chunks =
    slot === "guided" ? segments.map((segment, i) => ({ index: i + 1, ...segment })) : selfChunks(page);
  const total = chunks.length;
  const position = bookPosition(page);
  const started = bookStarted(page);
  const finished = position >= total;
  const lastRecord = lastRecordDate(page.body);
  let plannedEnd;
  let end;
  // 下一段排在哪天：导读书是下一个导读日（含今天）；读完为 null；自读书没有这个字段。
  let nextDay = null;
  if (slot === "guided") {
    if (finished) {
      end = lastRecord ?? today;
      plannedEnd = end;
    } else {
      const rows = guidedRows(page, today);
      end = rows.length === 0 ? (lastRecord ?? today) : rows[rows.length - 1].date;
      nextDay = rows.find((row) => !row.done)?.date ?? null;
      // 名义读完日：若一段都没读、从今天起每个导读日一段，最后一段排哪天。
      const nominal = guidedSchedule({
        segments,
        position: 0,
        started: started || today,
        days: bookGuidedDays(page),
        today: started || today,
        readDates: new Map(),
      });
      plannedEnd = nominal.length === 0 ? started || today : nominal[nominal.length - 1].date;
    }
  } else {
    plannedEnd = readDayAt(selfDays(page), started || today, Math.max(total - 1, 0));
    end = finished
      ? (lastRecord ?? today)
      : readDayAt(selfDays(page), nextReadDay(page, today), total - position - 1);
  }
  const chunk = finished ? null : chunks[position];
  const doneToday = position > 0 && recordDate(page.body, position) === today;
  const doneChunk = doneToday ? (chunks[position - 1] ?? null) : null;
  let coreOverlap = null;
  if (chunk !== null) {
    const read = new Set([
      ...parseCoreRead(page.body).flatMap((row) => parsePageList(row.pages)),
      ...afterReads.filter((row) => row.done).flatMap((row) => parsePageList(row.pages)),
    ]);
    const overlap = [...read].filter((page) => page >= chunk.from && page <= chunk.to);
    if (overlap.length > 0) coreOverlap = `pp.${formatPageList(overlap)}`;
  }
  const target = bookTarget(page);
  return {
    slug: typeof page.slug === "string" ? page.slug : "",
    title: bookTitle(page, typeof page.slug === "string" ? page.slug : ""),
    short: bookShort(page, typeof page.slug === "string" ? page.slug : ""),
    slot,
    mode: bookMode(page),
    cards: bookCards(page),
    subject: bookSubject(page),
    days: slot === "guided" ? field(page, "days") : null,
    limit: slot === "guided" ? bookLimit(page) : null,
    total,
    position,
    chunk,
    nextDay,
    coreOverlap,
    afterReads,
    doneToday,
    doneChunk,
    digests: parseDigests(page.body).map((digest) => digest.index),
    digestSeenToday: doneToday ? digestSeen(page.body, position, today) : false,
    resumedToday: resumedToday(page.body, today),
    plannedEnd,
    end,
    late: Math.max(0, daysBetween(plannedEnd, end)),
    target,
    targetLate: target === null ? null : Math.max(0, daysBetween(target, end)),
  };
}

// 排队书的预计起讫（入参是 loadBooks 的结果）：所有非导读的 queued 书按 order 升序
// （无 order 排最后）串起来，第一本从占位者的 end 的次日起（没有占位者从 today 起），
// 每本 start = 链上起点当天或之后的第一个读书日、end = 从 start 起第 total-1 个读书日，
// 下一本接着前一本 end 的次日。占位者是「计划内」在读或暂停的书（旧数据里没有
// free 占位；free 在读的书不顶位）。暂停的占位者哪天恢复未知，排队书的预计读完
// 给不出来（空串，同「没日期」写空串的约定），但位子不被让出。
// 排队书还没开始读，日期不能从今天算——否则会和在读的书重叠。
// 返回 Map<slug, {start, end}>；非排队书不出现在 Map 里。
function queueSpans(books, today) {
  const spans = new Map();
  const waiting = books
    .filter(({ page }) => bookSlot(page) !== "guided" && bookMode(page) !== "course")
    .map(({ slug, page }) => ({ slug, page, status: bookStatus(page), order: bookOrder(page) }))
    .sort(compareBooks);
  const occupant = waiting.find(
    (book) =>
      bookSlot(book.page) === "planned" && (book.status === "reading" || book.status === "paused"),
  );
  let start =
    occupant === undefined
      ? today
      : occupant.status === "paused"
        ? null
        : addDays(bookView(occupant.page, today).end, 1);
  for (const { slug, page } of waiting.filter((book) => book.status === "queued")) {
    if (start === null) {
      spans.set(slug, { start: "", end: "" });
      continue;
    }
    const total = selfChunks(page).length;
    const first = readDayAt(selfDays(page), start, 0);
    const end = readDayAt(selfDays(page), first, Math.max(total - 1, 0));
    spans.set(slug, { start: first, end });
    start = addDays(end, 1);
  }
  return spans;
}

// queueSpans 的 end 视图：Map<slug, end>。
export function queueEnds(books, today) {
  const ends = new Map();
  for (const [slug, span] of queueSpans(books, today)) ends.set(slug, span.end);
  return ends;
}

// `## 读书记录` 最后一条记录的日期；没有记录返回 null。
function lastRecordDate(body) {
  const range = sectionRange(body, "## 读书记录");
  if (!range) return null;
  let found = null;
  for (const line of body.slice(range.start, range.end)) {
    const match = line.match(RECORD_RE);
    if (match) found = match[1];
  }
  return found;
}

// `- <日期>: 第 <n> 段 …` 这种读书记录里，第 n 段最后一条的日期；没有为 null。
// 「讲后读 … 已读」的记录没有「第 n 段」，不算。
export function recordDate(body, index) {
  const range = sectionRange(body, "## 读书记录");
  if (!range) return null;
  const matcher = new RegExp(`^-\\s+(\\d{4}-\\d{2}-\\d{2}):\\s+第\\s+${index}\\s+段\\s`);
  let found = null;
  for (const line of body.slice(range.start, range.end)) {
    const match = line.match(matcher);
    if (match) found = match[1];
  }
  return found;
}

// `## 读书记录` 里今天有「恢复」记录（resume 追加的行）时返回 true。
function resumedToday(body, today) {
  const range = sectionRange(body, "## 读书记录");
  if (!range) return false;
  const matcher = new RegExp(`^-\\s+${today}:\\s+恢复`);
  return body.slice(range.start, range.end).some((line) => matcher.test(line));
}

// 下一段该读的那天：今天已经记过「第 position 段」或记过「恢复」就是明天，
// 否则今天；不早于 started。resume 当天恢复的书，下一段从明天起——它的 started
// 被设成「明天 − position」，只为排期表里没记日期的已读段顺推用。
function nextReadDay(page, today) {
  const started = bookStarted(page) || today;
  const position = bookPosition(page);
  const readToday = position > 0 && recordDate(page.body, position) === today;
  const base = readToday || resumedToday(page.body, today) ? addDays(today, 1) : today;
  return base > started ? base : started;
}

// ---- 读取书页 ----

export async function loadBooks(vault) {
  const dir = shelfDir(vault);
  if (!existsSync(dir)) return [];
  const entries = await readdir(dir);
  const books = [];
  for (const name of entries.sort()) {
    if (!name.endsWith(".md") || name.startsWith(".") || name === INDEX_FILE) continue;
    const file = join(dir, name);
    const page = parsePage(await readFile(file, "utf8"), file);
    if (field(page, "kind") !== "book") continue;
    page.slug = basename(name, ".md");
    books.push({ slug: page.slug, page, file });
  }
  return books;
}

export async function loadBook(vault, slug) {
  if (!validSlug(slug)) fail(`slug 非法：${slug}`);
  const file = join(shelfDir(vault), `${slug}.md`);
  if (!existsSync(file)) fail(`书页不存在：${file}`);
  const page = parsePage(await readFile(file, "utf8"), file);
  if (field(page, "kind") !== "book") fail(`不是书页（kind 不是 book）：${file}`);
  page.slug = slug;
  return { slug, page, file };
}

// ---- 排期表（`## 排期` 标记之间）----

// 导读书的排期行：已读段按读书记录的日期（没记录按 started 起每导读日一段顺推），
// 未读段从「下一个导读日」起往后排；resume 当天恢复的书从再下一个导读日起
// （自读的「恢复＝明天接着排」对导读就是「下一个导读日」）。
export function guidedRows(page, today) {
  const position = bookPosition(page);
  const readDates = new Map();
  for (let index = 1; index <= position; index += 1) {
    const date = recordDate(page.body, index);
    if (date !== null) readDates.set(index, date);
  }
  const from = resumedToday(page.body, today) ? addDays(today, 1) : today;
  return guidedSchedule({
    segments: parseSegments(page.body),
    position,
    started: bookStarted(page) || today,
    days: bookGuidedDays(page),
    today: from,
    readDates,
  });
}

// 排期表：已读的块按实际记录日期（没记录就按 started 顺推），未读的块从
// 「下一段该读的那天」起每天一块。
export function planRows(page, today) {
  const started = bookStarted(page) || today;
  const position = bookPosition(page);
  const next = nextReadDay(page, today);
  const days = selfDays(page);
  const chunks = selfChunks(page);
  return {
    started,
    rows: chunks.map((chunk) => ({
      index: chunk.index,
      date:
        chunk.index <= position
          ? (recordDate(page.body, chunk.index) ?? readDayAt(days, started, chunk.index - 1))
          : readDayAt(days, next, chunk.index - position - 1),
      title: chunk.title,
      from: chunk.from,
      to: chunk.to,
    })),
  };
}

// `list --from/--to` 的 schedule：每段该读的那天。
//
// - 已读段：读书记录的日期（没记录按 `start + index - 1` 顺推）；
// - 过去没读的原定日子（`start + index - 1 < today`）：留在原定日子上，`missed: true`，
//   这样按周看的时候能看到哪天没读；
// - 今天及以后：用 planRows 顺延后的日期（今天从今天起，每天一块）。
//
// 于是同一段可能出现两次：过去漏掉的原定日一行 + 顺延后的一行——设计稿
// `plan2.jsx` 的 WEEK 就是这样（11-09、11-10 各一行「没读，顺到明天」，11-11 起按
// 顺延后的段显示）。排队书还没开始读，没有「漏掉」这回事，只给 queueEnds 串接出来的
// 今后日期；读完的书只给已读段。
// start 由调用方给：在读书是 started（或 today），排队书是 queueEnds 串接的起点。
function scheduleRows(page, start, today) {
  const position = bookPosition(page);
  const status = bookStatus(page);
  const days = selfDays(page);
  const rows = [];
  for (const chunk of selfChunks(page)) {
    const base = {
      index: chunk.index,
      title: chunk.title,
      from: chunk.from,
      to: chunk.to,
    };
    if (chunk.index <= position) {
      rows.push({
        ...base,
        date: recordDate(page.body, chunk.index) ?? readDayAt(days, start, chunk.index - 1),
        done: true,
      });
      continue;
    }
    if (status === "queued") {
      rows.push({ ...base, date: readDayAt(days, start, chunk.index - 1), done: false });
      continue;
    }
    if (status !== "reading") continue;
    const planned = readDayAt(days, start, chunk.index - 1);
    if (planned < today) rows.push({ ...base, date: planned, done: false, missed: true });
  }
  if (status === "reading") {
    for (const row of planRows(page, today).rows) {
      if (row.index <= position) continue;
      rows.push({
        index: row.index,
        date: row.date,
        title: row.title,
        from: row.from,
        to: row.to,
        done: false,
      });
    }
  }
  // 同一天里按段号排（漏掉的原定日与晚读的已读段可能同一天）。
  return rows.sort((a, b) => (a.date === b.date ? a.index - b.index : a.date < b.date ? -1 : 1));
}

// `list --from/--to` 的参数校验：两个都要给且都是合法日期，from 不晚于 to；
// 都没给返回 null（输出与以前完全一样，不出现 schedule 键）。
function scheduleRange(options) {
  const { from, to } = options;
  if (from === undefined && to === undefined) return null;
  if (from === undefined || to === undefined) fail("list 的 --from 与 --to 要一起给");
  if (!isDate(from) || !isDate(to)) fail(`--from/--to 日期非法：${from} ${to}`);
  if (from > to) fail(`--from 不能晚于 --to：${from} > ${to}`);
  return { from, to };
}

function renderPlanTable(rows) {
  const lines = ["| 块 | 日期 | 读什么 |", "|---|---|---|"];
  for (const row of rows) {
    lines.push(`| ${row.index} | ${row.date} | ${row.title} pp.${row.from}–${row.to} |`);
  }
  return lines.join("\n");
}

// 用新排期表替换两个标记之间的内容；没有标记时在 `## 读书记录` 前插入
// `## 排期` 与标记（也没有 `## 读书记录` 就追加到文末）。
// 已经有 `## 排期` 但人把标记删了时，重写该节而不是再插一个同名标题。
function withPlan(body, table) {
  const block = [PLAN_START, ...table.split("\n"), PLAN_END];
  const start = body.findIndex((line) => line.trim() === PLAN_START);
  const end = body.findIndex((line) => line.trim() === PLAN_END);
  if (start !== -1 && end !== -1 && end > start) {
    const copy = body.slice();
    copy.splice(start, end - start + 1, ...block);
    return copy;
  }
  const existing = sectionRange(body, "## 排期");
  if (existing) {
    // Keep whatever the human wrote under the heading and add the markers after it;
    // later runs replace the block between the markers.
    let at = existing.end;
    while (at > existing.start && body[at - 1].trim() === "") at -= 1;
    const copy = body.slice();
    copy.splice(at, 0, "", ...block);
    return copy;
  }
  const section = ["## 排期", "", ...block, ""];
  const copy = body.slice();
  const recordAt = copy.findIndex((line) => line.trim() === "## 读书记录");
  if (recordAt === -1) {
    if (copy.length > 0 && copy[copy.length - 1].trim() !== "") copy.push("");
    copy.push(...section);
    return copy;
  }
  const needsBlank = recordAt > 0 && copy[recordAt - 1].trim() !== "";
  copy.splice(recordAt, 0, ...(needsBlank ? ["", ...section] : section));
  return copy;
}

// ---- 命令 ----

const STATUS_RANK = { reading: 0, paused: 1, queued: 2, done: 3 };

function compareBooks(a, b) {
  const rank = (STATUS_RANK[a.status] ?? 9) - (STATUS_RANK[b.status] ?? 9);
  if (rank !== 0) return rank;
  const order = (a.order ?? Number.MAX_SAFE_INTEGER) - (b.order ?? Number.MAX_SAFE_INTEGER);
  if (order !== 0) return order;
  return a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0;
}

async function afterReadsOf(vault, books) {
  const map = new Map();
  for (const { slug } of books) map.set(slug, await bookAfterReads(vault, slug));
  return map;
}

async function commandList(vault, options, today) {
  const books = await loadBooks(vault);
  const bySource = await subjectsBySource(vault);
  const afterReads = await afterReadsOf(vault, books);
  const queue = queueSpans(books, today);
  const range = scheduleRange(options);
  const items = books.map(({ slug, page }) => {
    const view = bookView(page, today, afterReads.get(slug) ?? []);
    const status = bookStatus(page);
    const chained = queue.get(slug);
    // 排队书的预计读完日期由 queueSpans 串接得出，不是从今天算；暂停的书
    // 不再往后排，「没日期」照 done 书的写法给空串（同排队书的 started ""）。
    const end = status === "paused" ? "" : (chained?.end ?? view.end);
    const item = {
      slug,
      title: view.title,
      short: view.short,
      slot: view.slot,
      mode: view.mode,
      cards: view.cards,
      order: bookOrder(page),
      status,
      total: view.total,
      position: view.position,
      started: bookStarted(page),
      end,
      target: view.target,
      // 排队书的 targetLate 按串接后的 end 重算，不能直接拿 view.targetLate；
      // 没有预计日期的（暂停书、被暂停卡住的排队书）算不出晚几天，给 null。
      targetLate:
        view.target === null || end === "" ? null : Math.max(0, daysBetween(view.target, end)),
      extracts: parseExtracts(page.body),
      coreRead: parseCoreRead(page.body),
      afterReads: afterReads.get(slug) ?? [],
      digests: view.digests,
      // 不在读的书没有日程（排队书没开始、暂停书不再往后排、读完的书没有下一段）。
      upcoming:
        status !== "reading" || view.mode === "course"
          ? []
          : view.slot === "guided"
            ? guidedRows(page, today)
                .filter((row) => !row.done)
                .slice(0, 5)
            : planRows(page, today)
                .rows.filter((row) => row.index > bookPosition(page))
                .slice(0, 5),
    };
    // 所有书都带 days 原串（没写为 null）；读法的日程信息下面再补。
    item.days = field(page, "days") || null;
    // 每本书都带科目（书房按科目分组，shelf-1206 ①）：书页 subject: 优先，否则看科目页的资料行链着哪本。
    const target = sourceTarget(field(page, "source"));
    item.subject = view.subject ?? (target === null ? null : (bySource.get(target) ?? null));
    // 导读书带节奏信息（limit 分钟 / nextDay 下一个导读日）。
    if (view.slot === "guided") {
      item.limit = view.limit;
      item.nextDay = view.nextDay;
    }
    if (range !== null) {
      // 排队书没有 started：queueSpans 给的是串接后的预计起讫，
      // 起点直接取链上的 start（有 days 的书是链上起点后的第一个读书日）；
      // 被暂停书卡住的排队书没有预计日，不给日程。
      const start =
        status === "queued" && chained !== undefined && chained.end !== ""
          ? chained.start
          : bookStarted(page) || today;
      item.schedule =
        view.mode === "course"
          ? []
          : view.slot === "guided"
            ? guidedRows(page, today).filter(
                (row) => row.date >= range.from && row.date <= range.to,
              )
            : status === "queued" && chained?.end === ""
              ? []
              : scheduleRows(page, start, today).filter(
                  (row) => row.date >= range.from && row.date <= range.to,
                );
    }
    return item;
  });
  items.sort(compareBooks);
  output(options, items, () => {
    if (items.length === 0) return "书房是空的。";
    return items
      .map(
        (item) =>
          `${item.slug}｜${item.title}｜${item.mode}｜${item.status}｜` +
          `${item.position}/${item.total} 段｜` +
          (item.status === "paused"
            ? "已暂停"
            : item.end === ""
              ? "排队中"
              : `预计 ${item.end} 读完`) +
          (item.target === null || item.end === ""
            ? ""
            : `｜目标 ${item.target}${item.targetLate > 0 ? `，晚 ${item.targetLate} 天` : ""}`),
      )
      .join("\n");
  });
}

async function commandToday(vault, options, today) {
  const books = await loadBooks(vault);
  const afterReads = await afterReadsOf(vault, books);
  const pick = (slot) => {
    const reading = books
      .filter(
        (book) =>
          bookSlot(book.page) === slot &&
          bookStatus(book.page) === "reading" &&
          bookMode(book.page) !== "course",
      )
      .sort((a, b) => compareBooks(
        { slug: a.slug, status: "reading", order: bookOrder(a.page) },
        { slug: b.slug, status: "reading", order: bookOrder(b.page) },
      ));
    return reading.length === 0
      ? null
      : bookView(reading[0].page, today, afterReads.get(reading[0].slug) ?? []);
  };
  // 导读：所有 slot: guided 且在读、且今天排了一段的书（今天不是它的导读日就不列）。
  const guided = books
    .filter(
      (book) =>
        bookSlot(book.page) === "guided" &&
        bookStatus(book.page) === "reading" &&
        bookMode(book.page) !== "course",
    )
    .map((book) => bookView(book.page, today, afterReads.get(book.slug) ?? []))
    .filter((view) => view.nextDay === today);
  // self：所有在读的非导读书（planned + free），按 compareBooks 排。
  // 书架还没有 pace: segments 的书时不加这个键——全旧书的输出一字不差。
  const self = books
    .filter(
      (book) =>
        bookSlot(book.page) !== "guided" &&
        bookStatus(book.page) === "reading" &&
        bookMode(book.page) !== "course",
    )
    .sort((a, b) => compareBooks(
      { slug: a.slug, status: "reading", order: bookOrder(a.page) },
      { slug: b.slug, status: "reading", order: bookOrder(b.page) },
    ))
    .map((book) => bookView(book.page, today, afterReads.get(book.slug) ?? []));
  const result = { planned: pick("planned"), free: pick("free"), guided };
  if (books.some((book) => isPaced(book.page))) result.self = self;
  output(options, result, () => {
    const line = (label, view) => {
      if (view === null) return `${label}：没有在读的书。`;
      const chunk = view.chunk;
      const doing = chunk
        ? view.resumedToday
          ? `今天恢复，明天从 ${chunk.title} pp.${chunk.from}–${chunk.to} 接着读`
          : `下一段 ${chunk.title} pp.${chunk.from}–${chunk.to}`
        : "已读完全部分段";
      const target =
        view.target === null
          ? ""
          : `，目标 ${view.target}${view.targetLate > 0 ? `，晚 ${view.targetLate} 天` : ""}`;
      return `${label}：${view.title}（${view.position}/${view.total} 段，${doing}，预计 ${view.end} 读完${target}）`;
    };
    const guidedLine =
      result.guided.length === 0
        ? "导读：今天没有安排。"
        : `导读：${result.guided
            .map(
              (view) =>
                `${view.title}（${view.position}/${view.total} 节` +
                (view.chunk ? `，下一段 ${view.chunk.title} pp.${view.chunk.from}–${view.chunk.to}` : "，已读完全部分段") +
                `）`,
            )
            .join("；")}`;
    return [line("计划内", result.planned), line("计划外", result.free), guidedLine].join("\n");
  });
}

// 单节在书页正文里的先后：`## 排期` → `## 课后读` → `## 讲后读已读` → `## 摘录` → `## 读书记录`。
// 旧标题 `## 核心页已读` 与 `## 讲后读已读` 同位置。
const NEXT_SECTIONS = {
  [AFTER_HEADING]: [CORE_READ_HEADING, LEGACY_CORE_READ_HEADING, "## 摘录", "## 读书记录"],
  [CORE_READ_HEADING]: ["## 摘录", "## 读书记录"],
  [LEGACY_CORE_READ_HEADING]: ["## 摘录", "## 读书记录"],
  "## 摘录": ["## 读书记录"],
};

// 在 `heading` 一节末尾追加一行（末尾的空行保持在 line 之后）。
// 节不存在时：`## 读书记录` 直接加在文末（同原 appendRecord）；其余新节插在
// 它后面那节之前（`## 讲后读已读` 插在 `## 摘录` 或 `## 读书记录` 之前），
// 都没有就加在文末，前后补空行。
function appendToSection(body, heading, line) {
  const range = sectionRange(body, heading);
  if (range) {
    let insertAt = range.end;
    while (insertAt > range.start && body[insertAt - 1].trim() === "") insertAt -= 1;
    const copy = body.slice();
    copy.splice(insertAt, 0, line);
    return copy;
  }
  if (heading === "## 读书记录") {
    const copy = body.slice();
    if (copy.length > 0 && copy[copy.length - 1].trim() !== "") copy.push("");
    copy.push("## 读书记录", "", line);
    return copy;
  }
  const section = [heading, "", line, ""];
  const copy = body.slice();
  const followers = NEXT_SECTIONS[heading] ?? [];
  const anchor = copy.findIndex((item) => followers.some((name) => item.trim() === name));
  if (anchor === -1) {
    if (copy.length > 0 && copy[copy.length - 1].trim() !== "") copy.push("");
    copy.push(...section);
    return copy;
  }
  const needsBlank = anchor > 0 && copy[anchor - 1].trim() !== "";
  copy.splice(anchor, 0, ...(needsBlank ? ["", ...section] : section));
  return copy;
}

// 在 `## 读书记录` 末尾追加一行；没有这一节就在文末补一节。
function appendRecord(body, date, message) {
  return appendToSection(body, "## 读书记录", `- ${date}: ${message}`);
}

// ---- jj：写命令写完、重画 index.md 后各记一笔 ----

// 提交这次写过的文件：书页 + extraPaths（例如加书时删掉的草稿）+ 重画过的 index.md（一笔）。
// 返回 "ok" | "skipped" | "failed: …"，不抛。
function commitShelf(vault, message, slugs, extraPaths = []) {
  const paths = [
    ...slugs.map((slug) => `wiki/shelf/${slug}.md`),
    ...extraPaths,
    `wiki/shelf/${INDEX_FILE}`,
  ];
  return jjCommit(vault, message, paths);
}

// 文字输出尾巴：committed 非 ok 时补一行原因；ok 不加。
function commitNote(committed) {
  if (committed === "ok") return "";
  const reason =
    committed === "skipped" ? "库不是 jj 仓库" : committed.replace(/^failed:\s*/, "");
  return `\n（没有记进 jj：${reason}）`;
}

// 读完一本书后，自动开 order 最小的非导读 queued：
// status → reading、started → 明天、position → 0，并写入它的排期表。
async function startNextPlanned(vault, today) {
  const books = await loadBooks(vault);
  const queued = books
    .filter(
      (book) =>
        bookSlot(book.page) !== "guided" &&
        bookStatus(book.page) === "queued" &&
        bookMode(book.page) !== "course",
    )
    .sort((a, b) => compareBooks(
      { slug: a.slug, status: "queued", order: bookOrder(a.page) },
      { slug: b.slug, status: "queued", order: bookOrder(b.page) },
    ));
  if (queued.length === 0) return null;
  const { slug, page, file } = queued[0];
  setField(page, "status", "reading");
  setField(page, "started", addDays(today, 1));
  setField(page, "position", "0");
  const { rows } = planRows(page, today);
  page.body = withPlan(page.body, renderPlanTable(rows));
  await writeAtomic(file, renderPage(page.fields, page.body));
  return slug;
}

async function commandDone(vault, positional, options, today) {
  const slug = positional[0];
  if (!slug) fail("done 需要 slug");
  const { page, file } = await loadBook(vault, slug);
  const status = bookStatus(page);
  if (bookMode(page) === "course") {
    fail(`${slug} 是跟课读的教材，没有自己的分段；课后读在课程页，不在这里记`);
  }
  if (bookMode(page) === "proxy") {
    fail(`${slug} 是代读的书，读完一段由 digest save 记`);
  }
  if (status !== "reading") fail(`${slug} 状态为 ${status}，只有在读的书可以记读完`);
  const slot = bookSlot(page);
  // 导读的一段 = `## 分段` 里的一行，不按 10 页切。
  const chunks =
    slot === "guided"
      ? parseSegments(page.body).map((segment, i) => ({ index: i + 1, ...segment }))
      : selfChunks(page);
  const position = bookPosition(page);
  const chunk = chunks[position];
  if (!chunk) fail(`${slug} 没有下一段（position=${position}，共 ${chunks.length} 段）`);
  // 用户 11-11 定：同一天只记一段，防止连点两次前进两段。
  // 导读书不套这条：导读日一次可以读两节（用户 11-15 定）。
  if (slot !== "guided" && bookView(page, today).doneToday) {
    fail(`${slug} 今天这段已记过（第 ${position} 段），明天再记下一段`);
  }

  const nextPosition = position + 1;
  setField(page, "position", String(nextPosition));
  page.body = appendRecord(
    page.body,
    today,
    `第 ${nextPosition} 段 pp.${chunk.from}–${chunk.to} 读完（用户自报）`,
  );
  const finished = nextPosition >= chunks.length;
  if (finished) setField(page, "status", "done");
  // 没读完就把排期表按「今天已经读了这段」重算：后面每块从现在起每天一块
  // （导读书：每个导读日一段）。
  if (!finished) {
    page.body = withPlan(
      page.body,
      renderPlanTable(slot === "guided" ? guidedRows(page, today) : planRows(page, today).rows),
    );
  }
  await writeAtomic(file, renderPage(page.fields, page.body));

  let next = null;
  // 读完自动开下一本：planned 照旧；paced 自读书（pace: segments）也接。
  // 旧的 free 书（没写 pace）不触发——计划外读完不开下一本是旧行为，不能动。
  if (finished && (bookSlot(page) === "planned" || isPaced(page))) {
    next = await startNextPlanned(vault, today);
  }
  await writeIndex(vault, today);
  // 自动开的下一本书页也写过了，进同一笔。
  const committed = commitShelf(vault, `读书 ${slug} ${today}`, next ? [slug, next] : [slug]);

  const result = { slug, position: nextPosition, total: chunks.length, finished, next, committed };
  output(
    options,
    result,
    `done: ${slug} 第 ${nextPosition}/${chunks.length} 段` +
      (finished ? `（读完${next ? `，下一本 ${next}` : ""}）` : "") +
      commitNote(committed),
  );
}

// 暂停：停在当前进度、不再往后排（status → paused，记一条「暂停」，重写 index）。
// 只对在读的书有效；计划内一次一本，暂停仍占位，不自动开排队的下一本。
async function commandPause(vault, positional, options, today) {
  const slug = positional[0];
  if (!slug) fail("pause 需要 slug");
  const { page, file } = await loadBook(vault, slug);
  const status = bookStatus(page);
  if (status !== "reading") fail(`${slug} 状态为 ${status}，只有在读的书可以暂停`);
  setField(page, "status", "paused");
  page.body = appendRecord(page.body, today, "暂停");
  await writeAtomic(file, renderPage(page.fields, page.body));
  await writeIndex(vault, today);
  const committed = commitShelf(vault, `暂停 ${slug} ${today}`, [slug]);
  output(
    options,
    { slug, status: "paused", position: bookPosition(page), committed },
    `pause: ${slug} 已暂停${commitNote(committed)}`,
  );
}

// 恢复：从明天接着排。started 设成「明天 − 已读段数」：排期表里没记日期的已读段
// 仍按 started 顺推（到明天前一天为止），planRows 把第 position+1 段排在明天；
// position 不动。只对暂停的书有效；重写 `## 排期` 与 index。
async function commandResume(vault, positional, options, today) {
  const slug = positional[0];
  if (!slug) fail("resume 需要 slug");
  const { page, file } = await loadBook(vault, slug);
  const status = bookStatus(page);
  if (status !== "paused") fail(`${slug} 状态为 ${status}，只有暂停的书可以恢复`);
  const position = bookPosition(page);
  const slot = bookSlot(page);
  setField(page, "status", "reading");
  setField(page, "started", addDays(addDays(today, 1), -position));
  page.body = appendRecord(page.body, today, "恢复，明天接着读");
  page.body = withPlan(
    page.body,
    renderPlanTable(slot === "guided" ? guidedRows(page, today) : planRows(page, today).rows),
  );
  await writeAtomic(file, renderPage(page.fields, page.body));
  await writeIndex(vault, today);
  const committed = commitShelf(vault, `恢复 ${slug} ${today}`, [slug]);
  output(
    options,
    { slug, status: "reading", started: bookStarted(page), position, committed },
    `resume: ${slug} 恢复，明天接着读${commitNote(committed)}`,
  );
}

async function commandPlan(vault, positional, options, today) {
  const slug = positional[0];
  if (!slug) fail("plan 需要 slug");
  const { page, file } = await loadBook(vault, slug);
  const status = bookStatus(page);
  if (status !== "reading") {
    fail(`${slug} 还在排队（或已读完），开始读时会自动排期`);
  }
  if (bookStarted(page) === "") setField(page, "started", today);
  const guided = bookSlot(page) === "guided";
  const started = bookStarted(page);
  const rows = guided ? guidedRows(page, today) : planRows(page, today).rows;
  const table = renderPlanTable(rows);
  if (options.write) {
    page.body = withPlan(page.body, table);
    await writeAtomic(file, renderPage(page.fields, page.body));
  }
  output(
    options,
    { slug, started, rows, wrote: options.write === true },
    () => `${table}${options.write ? `\n（已写入 ${file}）` : ""}`,
  );
}

// 存一句摘录：在 `## 摘录` 末尾加 `- p.<n>: <原句> #待做卡`；不改 frontmatter。
// 写完重画 index.md（index 是派生文件，每次书房写入都跟着重画才不会旧）。
async function commandExtract(vault, positional, options, today) {
  const slug = positional[0];
  if (!slug) fail("extract 需要 slug");
  const { page, file } = await loadBook(vault, slug);
  const pageNo = Number(options.page);
  if (!Number.isInteger(pageNo) || pageNo < 1 || pageNo > 99999) {
    fail(`--page 非法：${options.page}`);
  }
  const text = String(options.text ?? "")
    .replace(/\s*\r?\n\s*/g, " ")
    .trim();
  if (text === "" || text.length > 500) fail(`--text 非法：${options.text}`);
  page.body = appendToSection(page.body, "## 摘录", `- p.${pageNo}: ${text} #待做卡`);
  await writeAtomic(file, renderPage(page.fields, page.body));
  await writeIndex(vault, today);
  const committed = commitShelf(vault, `摘录 ${slug} ${today}`, [slug]);
  const index = parseExtracts(page.body).length;
  output(options, { slug, index, page: pageNo, text, committed }, () =>
    `extract: ${slug} 摘录 ${index}（p.${pageNo}）${commitNote(committed)}`);
}

// 把摘录标成已做卡：`#待做卡` → `#卡/<today>`；已是 `#卡/…` 的序号进 skipped。
async function commandCard(vault, positional, options, today) {
  const slug = positional[0];
  if (!slug) fail("card 需要 slug");
  const { page, file } = await loadBook(vault, slug);
  const total = parseExtracts(page.body).length;
  const wanted = new Set(
    String(options.index ?? "")
      .split(",")
      .map((part) => Number(part.trim())),
  );
  for (const index of wanted) {
    if (!Number.isInteger(index) || index < 1 || index > total) {
      fail(`--index 非法：${options.index}（共 ${total} 条摘录）`);
    }
  }
  const range = sectionRange(page.body, "## 摘录");
  if (!range) fail(`${slug} 没有 \`## 摘录\` 可以标记`);
  const next = page.body.slice();
  const marked = [];
  const skipped = [];
  let counter = 0;
  for (let line = range.start; line < range.end; line += 1) {
    const match = next[line].match(EXTRACT_RE);
    if (!match) continue;
    counter += 1;
    if (!wanted.has(counter)) continue;
    if (match[3] === "#待做卡") {
      next[line] = next[line].replace(/#待做卡\s*$/, `#卡/${today}`);
      marked.push(counter);
    } else {
      skipped.push(counter);
    }
  }
  if (marked.length > 0) {
    page.body = next;
    await writeAtomic(file, renderPage(page.fields, page.body));
  }
  await writeIndex(vault, today);
  const committed = commitShelf(vault, `制卡 ${slug} ${today}`, [slug]);
  output(options, { slug, marked, skipped, committed }, () =>
    `card: ${slug} 做卡 ${marked.join("、") || "无"}${skipped.length ? `（跳过 ${skipped.join("、")}）` : ""}${commitNote(committed)}`,
  );
}

// 设/清目标日期：只改 frontmatter 的 target（裸日期，--clear 写成空值即 `target: ""`）；
// 不改排期、不动 position。写完像 done 一样刷新 index.md。
async function commandTarget(vault, positional, options, today) {
  const slug = positional[0];
  if (!slug) fail("target 需要 slug");
  const hasDate = options.date !== undefined;
  const hasClear = options.clear !== undefined;
  if (hasDate === hasClear) fail("target 要 --date <日期> 或 --clear 二选一");
  if (hasDate && !isDate(String(options.date))) fail("目标日期要写成 YYYY-MM-DD");
  const { page, file } = await loadBook(vault, slug);
  setField(page, "target", hasDate ? String(options.date) : "");
  await writeAtomic(file, renderPage(page.fields, page.body));
  await writeIndex(vault, today);
  const committed = commitShelf(vault, `目标 ${slug} ${today}`, [slug]);

  const view = bookView(page, today);
  // 排队书的预计读完按 queueEnds 串接算，与 list/index 一致；暂停书没有预计读完。
  const queue = queueEnds(await loadBooks(vault), today);
  const end = bookStatus(page) === "paused" ? "" : (queue.get(slug) ?? view.end);
  const targetLate =
    view.target === null || end === "" ? null : Math.max(0, daysBetween(view.target, end));
  output(
    options,
    { slug, target: view.target, end, targetLate, committed },
    () => `target: ${slug} ${hasDate ? `目标 ${options.date}` : "不设目标"}${commitNote(committed)}`,
  );
}

// 改读法：frontmatter mode ← self / proxy / course，读书记录加一条「改读法」，重画 index。
async function commandMode(vault, positional, options, today) {
  const slug = positional[0];
  if (!slug) fail("mode 需要 slug");
  const value = String(options.set ?? "");
  if (!MODES.includes(value)) fail("mode 要 --set self / proxy / course");
  const { page, file } = await loadBook(vault, slug);
  setField(page, "mode", value);
  const name = { self: "自己读", proxy: "代读", course: "跟课读" }[value];
  page.body = appendRecord(page.body, today, `改读法：${name}`);
  await writeAtomic(file, renderPage(page.fields, page.body));
  await writeIndex(vault, today);
  const committed = commitShelf(vault, `读法 ${slug} ${value} ${today}`, [slug]);
  output(
    options,
    { slug, mode: value, committed },
    () => `mode: ${slug} ${name}${commitNote(committed)}`,
  );
}

// 做卡开关：frontmatter cards ← on / off；只改字段不记读书记录，重画 index。
async function commandCards(vault, positional, options, today) {
  const slug = positional[0];
  if (!slug) fail("cards 需要 slug");
  const value = String(options.set ?? "");
  if (value !== "on" && value !== "off") fail("cards 要 --set on / off");
  const { page, file } = await loadBook(vault, slug);
  setField(page, "cards", value);
  await writeAtomic(file, renderPage(page.fields, page.body));
  await writeIndex(vault, today);
  const committed = commitShelf(vault, `做卡 ${slug} ${value}`, [slug]);
  output(
    options,
    { slug, cards: value, committed },
    () => `cards: ${slug} ${{ on: "开", off: "关" }[value]}${commitNote(committed)}`,
  );
}

// ---- digest：代读书的要点（读原文、写要点是模型的事，脚本只管状态与写文件）----

// 分段切块，同 commandDone：导读一段 = `## 分段` 一行，其余走 selfChunks。
function bookChunks(page) {
  return bookSlot(page) === "guided"
    ? parseSegments(page.body).map((segment, i) => ({ index: i + 1, ...segment }))
    : selfChunks(page);
}

// digest 的 --index N：缺或不是 ≥1 的整数都拒。
function digestIndex(options, sub) {
  if (options.index === undefined) fail(`digest ${sub} 需要 --index N`);
  const index = Number(options.index);
  if (!Number.isInteger(index) || index < 1) fail(`--index 非法：${options.index}`);
  return index;
}

// digest next：下一段要代读的块（只读）。要点点了才写——written 是该段要点节已存在。
async function commandDigestNext(vault, positional, options, today) {
  const slug = positional[0];
  if (!slug) fail("digest next 需要 slug");
  const { page } = await loadBook(vault, slug);
  if (bookMode(page) !== "proxy") fail(`${slug} 不是代读的书`);
  const status = bookStatus(page);
  if (status !== "reading") fail(`${slug} 状态为 ${status}，只有在读的书可以记读完`);
  const chunks = bookChunks(page);
  const position = bookPosition(page);
  const index = position + 1;
  const chunk = chunks[position] ?? null;
  const result = {
    slug,
    title: bookTitle(page, slug),
    file: field(page, "file"),
    page_offset: field(page, "page_offset"),
    index,
    chunk: chunk === null ? null : { title: chunk.title, from: chunk.from, to: chunk.to },
    written: parseDigests(page.body).some((digest) => digest.index === index),
    doneToday: bookView(page, today).doneToday,
  };
  output(options, result, () =>
    chunk === null
      ? `${result.title}：已读完全部分段`
      : `第 ${index} 段 ${chunk.title} pp.${chunk.from}–${chunk.to}` +
        `（PDF/epub：${result.file}，页码偏移 ${result.page_offset}）`,
  );
}

// digest save：把模型写好的要点存成 `## 要点 · 第 N 段` 一节，并像 done 一样推进：
// position = N、追加读书记录「代读要点已写」、读完置 done、没读完重算排期表。
// 一天只写一段（下一段明天再写）；要点要按顺序写（N 必须是 position + 1）。
async function commandDigestSave(vault, positional, options, today) {
  const slug = positional[0];
  if (!slug) fail("digest save 需要 slug");
  const { page, file } = await loadBook(vault, slug);
  if (bookMode(page) !== "proxy") fail(`${slug} 不是代读的书`);
  const status = bookStatus(page);
  if (status !== "reading") fail(`${slug} 状态为 ${status}，只有在读的书可以记读完`);
  const index = digestIndex(options, "save");
  const position = bookPosition(page);
  if (index !== position + 1) fail(`要点要按顺序写：下一段是第 ${position + 1} 段`);
  if (bookView(page, today).doneToday) fail("今天这段要点已写过，明天再写下一段");
  if (typeof options["text-file"] !== "string") fail("digest save 需要 --text-file <路径>");
  const text = await readFile(resolve(options["text-file"]), "utf8");
  if (text.trim() === "") fail("--text-file 内容为空");
  const slot = bookSlot(page);
  const chunks = bookChunks(page);
  const chunk = chunks[position];
  if (!chunk) fail(`${slug} 没有下一段（position=${position}，共 ${chunks.length} 段）`);
  const heading = `要点 · 第 ${index} 段　${chunk.title}（pp.${chunk.from}–${chunk.to}）`;
  page.body = withDigest(page.body, index, heading, text);
  setField(page, "position", String(index));
  page.body = appendRecord(
    page.body,
    today,
    `第 ${index} 段 pp.${chunk.from}–${chunk.to} 代读要点已写`,
  );
  const finished = index >= chunks.length;
  if (finished) setField(page, "status", "done");
  // 没读完就把排期表按「今天已经写了这段要点」重算（同 commandDone）。
  if (!finished) {
    page.body = withPlan(
      page.body,
      renderPlanTable(slot === "guided" ? guidedRows(page, today) : planRows(page, today).rows),
    );
  }
  await writeAtomic(file, renderPage(page.fields, page.body));
  await writeIndex(vault, today);
  const committed = commitShelf(vault, `代读 ${slug} 第 ${index} 段 ${today}`, [slug]);
  output(
    options,
    { slug, index, total: chunks.length, finished, committed },
    `digest save: ${slug} 第 ${index}/${chunks.length} 段要点已写` +
      (finished ? "（读完）" : "") +
      commitNote(committed),
  );
}

// digest seen：用户看过第 N 段要点，读书记录加「第 N 段要点已看」（不重画 index）。
// 今天已记过就什么都不写。
async function commandDigestSeen(vault, positional, options, today) {
  const slug = positional[0];
  if (!slug) fail("digest seen 需要 slug");
  const index = digestIndex(options, "seen");
  const { page, file } = await loadBook(vault, slug);
  if (!parseDigests(page.body).some((digest) => digest.index === index)) {
    fail(`${slug} 没有第 ${index} 段的要点`);
  }
  if (digestSeen(page.body, index, today)) {
    output(
      options,
      { slug, index, seen: true, committed: "skipped" },
      `digest seen: ${slug} 第 ${index} 段今天已记过「已看」`,
    );
    return;
  }
  page.body = appendRecord(page.body, today, `第 ${index} 段要点已看`);
  await writeAtomic(file, renderPage(page.fields, page.body));
  const committed = commitShelf(vault, `要点已看 ${slug} 第 ${index} 段`, [slug]);
  output(
    options,
    { slug, index, seen: true, committed },
    `digest seen: ${slug} 第 ${index} 段要点已看${commitNote(committed)}`,
  );
}

// digest show：回读第 N 段要点节的标题与正文（只读）。
async function commandDigestShow(vault, positional, options) {
  const slug = positional[0];
  if (!slug) fail("digest show 需要 slug");
  const index = digestIndex(options, "show");
  const { page } = await loadBook(vault, slug);
  const digest = parseDigests(page.body).find((entry) => entry.index === index);
  if (digest === undefined) fail(`${slug} 没有第 ${index} 段的要点`);
  const text = digestText(page.body, index);
  output(options, { slug, index, heading: digest.heading, text }, `## ${digest.heading}\n\n${text}`);
}

// outline：书的会话左栏（分段 / 目录）与右栏（要点）的数据（只读，不改文件）。
async function commandOutline(vault, positional, options) {
  const slug = positional[0];
  if (!slug) fail("outline 需要 slug");
  if (!validSlug(slug) || !existsSync(join(shelfDir(vault), `${slug}.md`))) {
    fail(`没有这本书：${slug}`);
  }
  const { page } = await loadBook(vault, slug);
  const position = bookPosition(page);
  const digests = parseDigests(page.body);
  const rows = selfChunks(page).map((chunk) => ({
    index: chunk.index,
    title: chunk.title,
    from: chunk.from,
    to: chunk.to,
    read: chunk.index <= position,
    digest: digests.some((entry) => entry.index === chunk.index),
  }));
  const toc = parseToc(page.body);
  const unit = rows.length > 0 ? "段" : toc.length > 0 ? "节" : "段";
  const total =
    rows.length > 0
      ? rows.length
      : toc.length > 0
        ? toc.reduce((sum, chapter) => sum + (chapter.sections.length > 0 ? chapter.sections.length : 1), 0)
        : 0;
  const nextToday = rows.length > 0 && position < rows.length ? position + 1 : null;
  const result = {
    slug,
    title: bookTitle(page, slug),
    short: bookShort(page, slug),
    mode: bookMode(page),
    cards: bookCards(page),
    unit,
    position,
    total,
    today: nextToday,
    rows,
    toc,
    digests: digests.map((entry) => ({ index: entry.index, heading: entry.heading })),
  };
  output(options, result, () => {
    const modeName = { self: "自己读", proxy: "代读", course: "跟课读" }[result.mode];
    const lines = [bookTitle(page, slug), `读法：${modeName}`, `进度：${position} / ${total} ${unit}`];
    for (const row of rows) {
      const mark = row.read ? "✓" : row.index === nextToday ? "●" : " ";
      lines.push(`${mark} ${row.index} ${row.title} ${row.from}–${row.to}`);
    }
    return lines.join("\n");
  });
}

// ---- index.md ----

function indexLine(view, status, end, shelfName, after) {
  const prefix = `- [[${shelfName}/${view.slug}|${view.short}]] · ${view.title} · ${view.position}/${view.total} 段`;
  if (status === "done") return `${prefix} · ${end} 读完`;
  if (status === "paused") return `${prefix} · 已暂停`;
  // 排队书被暂停的书卡住时没有预计读完，写明它排在谁后面。
  if (end === "") return `${prefix} · 排在 ${after ?? "前一本"} 后面`;
  // 晚几天按传入的 end 重算：排队书的 end 来自 queueEnds，不是 view.end。
  const targetLate = view.target === null ? 0 : Math.max(0, daysBetween(view.target, end));
  const target =
    view.target === null ? "" : ` · 目标 ${view.target}${targetLate > 0 ? `（晚 ${targetLate} 天）` : ""}`;
  return `${prefix} · 预计 ${end} 读完${target}`;
}

const WEEKDAY_NAMES = ["日", "一", "二", "三", "四", "五", "六"];
// week 命令的输出按周一起排：from 一定是周一，第 i 天就是这个数组的第 i 项。
const WEEKDAY_ORDER = ["一", "二", "三", "四", "五", "六", "日"];

// 导读书的 index 行：`- [[shelf/<slug>|<short>]] · <title> · <n>/<N> 节 · 每周 <一、三> · 预计 <日期> 读完`；
// 暂停的导读书没有预计日，写「已暂停」。
function guidedIndexLine(page, view, shelfName) {
  const weekdays = bookGuidedDays(page)
    .map((day) => WEEKDAY_NAMES[day])
    .join("、");
  const base = `- [[${shelfName}/${view.slug}|${view.short}]] · ${view.title} · ${view.position}/${view.total} 节 · 每周 ${weekdays}`;
  if (bookStatus(page) === "paused") return `${base} · 已暂停`;
  return `${base} · 预计 ${view.end} 读完`;
}

function renderIndex(books, today, shelfName) {
  const queue = queueEnds(books, today);
  const groups = { reading: [], paused: [], queued: [], done: [] };
  const guidedLines = [];
  const courseLines = [];
  // 每本排队书的前一本：计划内占位（在读或暂停）的书，或上一本排队书。
  const planned = books
    .filter(({ page }) => bookSlot(page) === "planned" && bookMode(page) !== "course")
    .map(({ slug, page }) => ({ slug, page, status: bookStatus(page), order: bookOrder(page) }))
    .sort(compareBooks);
  const after = new Map();
  let previous = planned.find((book) => book.status === "reading" || book.status === "paused") ?? null;
  for (const book of planned.filter((item) => item.status === "queued")) {
    if (previous) after.set(book.slug, bookShort(previous.page, previous.slug));
    previous = book;
  }
  for (const { slug, page } of books) {
    const status = bookStatus(page);
    if (bookMode(page) === "course") {
      courseLines.push({
        slug,
        order: bookOrder(page),
        status,
        line: `- [[${shelfName}/${slug}|${bookShort(page, slug)}]] · ${bookTitle(page, slug)} · 跟课读`,
      });
      continue;
    }
    const view = bookView(page, today);
    // 导读书不进在读/暂停/排队三组：读完的进「读完」，其余单列一节「导读」。
    if (view.slot === "guided" && status !== "done") {
      guidedLines.push({
        slug,
        order: bookOrder(page),
        status,
        line: guidedIndexLine(page, view, shelfName),
      });
      continue;
    }
    // 排队书用 queueEnds 的串接日期（等在读的读完再算），暂停的书没有预计日，
    // 其余用 bookView 的 end。
    const end =
      status === "paused" ? "" : status === "queued" ? (queue.get(slug) ?? view.end) : view.end;
    groups[status].push({
      slug,
      order: bookOrder(page),
      status,
      line: indexLine(view, status, end, shelfName, after.get(slug)),
    });
  }
  const blocks = ["# 书房"];
  for (const [status, heading] of [
    ["reading", "## 在读"],
    ["guided", "## 导读"],
    ["course", "## 主课教材（跟课读）"],
    ["paused", "## 暂停"],
    ["queued", "## 排队"],
    ["done", "## 读完"],
  ]) {
    const group = (
      status === "guided" ? guidedLines : status === "course" ? courseLines : groups[status]
    ).sort(compareBooks);
    // 空组也保留标题：界面按标题定位，缺一组会让人以为文件坏了。
    blocks.push(
      group.length === 0 ? heading : [heading, "", ...group.map((item) => item.line)].join("\n"),
    );
  }
  return `${blocks.join("\n\n")}\n`;
}

export async function writeIndex(vault, today) {
  const books = await loadBooks(vault);
  const dir = shelfDir(vault);
  await mkdir(dir, { recursive: true });
  await writeAtomic(join(dir, INDEX_FILE), renderIndex(books, today, shelfName(vault)));
}

async function commandIndex(vault, options, today) {
  const books = await loadBooks(vault);
  const text = renderIndex(books, today, shelfName(vault));
  const file = join(shelfDir(vault), INDEX_FILE);
  if (options.write) {
    await mkdir(shelfDir(vault), { recursive: true });
    await writeAtomic(file, text);
  }
  output(options, { file, text }, () => `${text}${options.write ? `\n（已写入 ${file}）` : ""}`);
}

function weekdayOf(date) {
  return new Date(`${date}T00:00:00Z`).getUTCDay();
}

// date 所在那周的周一（一周从周一开始、周日结束）。
function mondayOf(date) {
  return addDays(date, -((weekdayOf(date) + 6) % 7));
}

// 在读的书每天读多少页：Map<date, { total, books: Map<slug, { slug, short, slot, pages }> }>，
// 只含 [from, to] 里有读的日子。只算自己读（mode self）的在读书：已读的段按读书记录的
// 日期计、missed 的行不算。week 拿它补成整周；加书草稿拿它算「这天已经排了多少页」。
export function loadByDate(books, today, from, to) {
  const byDate = new Map();
  for (const { slug, page } of books) {
    if (bookStatus(page) !== "reading" || bookMode(page) !== "self") continue;
    const slot = bookSlot(page);
    const rows =
      slot === "guided"
        ? guidedRows(page, today)
        : scheduleRows(page, bookStarted(page) || today, today);
    for (const row of rows) {
      if (row.missed === true) continue;
      if (row.date < from || row.date > to) continue;
      const day = byDate.get(row.date) ?? { total: 0, books: new Map() };
      const pages = row.to - row.from + 1;
      day.total += pages;
      const entry = day.books.get(slug) ?? { slug, short: bookShort(page, slug), slot, pages: 0 };
      entry.pages += pages;
      day.books.set(slug, entry);
      byDate.set(row.date, day);
    }
  }
  return byDate;
}

// week：from 起 7 天（默认 today 所在那周的周一到周日）每天的合计页数。
// 每天合计超过 DAILY_CAP 就标 over——只报告，不拦写入。
async function commandWeek(vault, options, today, caps = DEFAULT_CAPS) {
  let from;
  if (options.from === undefined) {
    from = mondayOf(today);
  } else {
    if (!isDate(String(options.from))) fail(`--from 日期非法：${options.from}`);
    if (mondayOf(String(options.from)) !== String(options.from)) fail("--from 要是周一");
    from = String(options.from);
  }
  const to = addDays(from, 6);
  const byDate = loadByDate(await loadBooks(vault), today, from, to);
  const result = {
    from,
    to,
    cap: caps.dailyPages,
    days: WEEKDAY_ORDER.map((weekday, i) => {
      const date = addDays(from, i);
      const day = byDate.get(date) ?? { total: 0, books: new Map() };
      return {
        date,
        weekday,
        total: day.total,
        over: day.total > caps.dailyPages,
        books: [...day.books.values()].sort((a, b) => (a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0)),
      };
    }),
  };
  output(options, result, () =>
    result.days
      .map(
        (day) =>
          `${day.date.slice(5)} 周${day.weekday} ${day.total} 页` +
          (day.books.length === 0
            ? ""
            : `（${day.books.map((book) => `${book.short} ${book.pages}`).join(" · ")}）`) +
          (day.over ? `，超过 ${caps.dailyPages} 页` : ""),
      )
      .join("\n"),
  );
}

// check：paced 自读书（pace: segments）的段长体检——一段超过 SEGMENT_CAP 页就报出来。
// 只报告：不写任何文件，ok: false 退出码仍是 0。给了 slug 只查那本。
async function commandCheck(vault, positional, options, caps = DEFAULT_CAPS) {
  const targets =
    positional[0] === undefined ? await loadBooks(vault) : [await loadBook(vault, positional[0])];
  const problems = [];
  const bad = [];
  for (const { slug, page } of targets) {
    if (isPaced(page)) {
      for (const chunk of selfChunks(page)) {
        const pages = chunk.to - chunk.from + 1;
        if (pages > caps.segmentPages) {
          problems.push({ slug, index: chunk.index, title: chunk.title, pages });
        }
      }
    }
    for (const line of badLines(page.body)) bad.push({ slug, ...line });
  }
  const ok = problems.length === 0 && bad.length === 0;
  output(options, { ok, cap: caps.segmentPages, problems, badLines: bad }, () => {
    const rows = problems.map(
      (problem) =>
        `${problem.slug} 第 ${problem.index} 段 ${problem.title} ${problem.pages} 页，超过 ${caps.segmentPages} 页`,
    );
    for (const line of bad) {
      rows.push(
        `${line.slug} ${line.section.replace(/^##\s*/, "")} 第 ${line.line} 行格式不对：${line.text}`,
      );
    }
    if (rows.length === 0) return `check: 都不超过 ${caps.segmentPages} 页，书页格式都对`;
    return rows.join("\n");
  });
}

// ---- 加书草稿：wiki/shelf/.drafts/<slug>.md ----
// 学根把新书页先写成草稿（格式同书页，另有字符串字段 reason 写「为什么这样切」），
// draft check 校验并给出几种排法，用户点了一种 draft accept 才搬进书房。

function draftsDir(vault) {
  return join(shelfDir(vault), ".drafts");
}

// loadBooks 的草稿版：读 .drafts/ 下的书页（loadBooks 跳过 . 开头的名字，草稿不算书）。
async function loadDrafts(vault) {
  const dir = draftsDir(vault);
  if (!existsSync(dir)) return [];
  const entries = await readdir(dir);
  const drafts = [];
  for (const name of entries.sort()) {
    if (!name.endsWith(".md") || name.startsWith(".")) continue;
    const file = join(dir, name);
    const page = parsePage(await readFile(file, "utf8"), file);
    if (field(page, "kind") !== "book") continue;
    page.slug = basename(name, ".md");
    drafts.push({ slug: page.slug, page, file });
  }
  return drafts;
}

async function loadDraft(vault, slug) {
  if (!validSlug(slug)) fail(`slug 非法：${slug}`);
  const file = join(draftsDir(vault), `${slug}.md`);
  if (!existsSync(file)) fail(`没有 ${slug} 的草稿`);
  const page = parsePage(await readFile(file, "utf8"), file);
  if (field(page, "kind") !== "book") fail(`不是书页（kind 不是 book）：${file}`);
  page.slug = slug;
  return { slug, page, file };
}

// 草稿的一段 = `## 分段` 的一行（草稿只走新格式，不按 10 页切；导读一行也是一节）。
function draftChunks(page) {
  return parseSegments(page.body).map((segment, i) => ({ index: i + 1, ...segment }));
}

// 草稿的读书日：导读必须有 days；自读 days 没写 = 每天（null）。
function draftDays(page) {
  return bookSlot(page) === "guided" ? bookGuidedDays(page) : selfDays(page);
}

// 超段的段：导读不受限；自读一段超过 SEGMENT_CAP 页先改草稿再收。
function draftProblems(slug, page, segmentCap = SEGMENT_CAP) {
  if (bookSlot(page) === "guided") return [];
  return draftChunks(page)
    .filter((chunk) => chunk.to - chunk.from + 1 > segmentCap)
    .map((chunk) => ({ slug, index: chunk.index, title: chunk.title, pages: chunk.to - chunk.from + 1 }));
}

// 把草稿的段依次排在读书日上：第 i 段 = 从 start 起第 i-1 个读书日（start 当天算第 0 个）。
// 行同时是 draft check / list 每种排法输出的 rows：{index, title, from, to, date}。
function draftRows(chunks, days, start) {
  return chunks.map((chunk) => ({
    index: chunk.index,
    title: chunk.title,
    from: chunk.from,
    to: chunk.to,
    date: readDayAt(days, start, chunk.index - 1),
  }));
}

// 每行那天书房已有的合计 + 这行页数：maxDaily 是各行合计的最大值，
// overDays 是合计 > DAILY_CAP 的日子（行序即日期升序）。
function draftDaily(rows, books, today, dailyCap = DAILY_CAP) {
  let maxDaily = 0;
  const overDays = [];
  if (rows.length === 0) return { maxDaily, overDays };
  const loads = loadByDate(books, today, rows[0].date, rows[rows.length - 1].date);
  for (const row of rows) {
    const total = (loads.get(row.date)?.total ?? 0) + (row.to - row.from + 1);
    if (total > maxDaily) maxDaily = total;
    if (total > dailyCap) overDays.push(row.date);
  }
  return { maxDaily, overDays };
}

// 占位者与插队位置：计划内在读（或暂停）的书占着计划内的位子，queue 排法把草稿
// 插成 order = 占位者 order + 1，order >= 它的非导读排队书各 +1（bumped）。
// 没有占位者返回 null——queue 排法也就不出。
function queuePlacement(books) {
  const waiting = books
    .filter(({ page }) => bookSlot(page) !== "guided")
    .map(({ slug, page, file }) => ({
      slug,
      page,
      file,
      status: bookStatus(page),
      order: bookOrder(page),
    }))
    .sort(compareBooks);
  const occupant = waiting.find(
    (book) =>
      bookSlot(book.page) === "planned" && (book.status === "reading" || book.status === "paused"),
  );
  if (occupant === undefined) return null;
  const order = (occupant.order ?? 0) + 1;
  const bumped = waiting.filter(
    (book) => book.status === "queued" && book.order !== null && book.order >= order,
  );
  return { order, bumped };
}

// 改字段的页拷贝：check 算排法不动原页；value 为 null 表示删掉这个字段。
function withFields(page, updates) {
  const clone = { ...page, fields: page.fields.map((entry) => ({ ...entry })) };
  for (const [key, value] of Object.entries(updates)) {
    if (value === null) removeField(clone, key);
    else setField(clone, key, value);
  }
  return clone;
}

// 星期序号（getUTCDay：0 = 周日）→ days 原串里的名字。
const WEEKDAY_TOKEN = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];
// 排 days 原串或挑轻日子时的顺序：周一在前、周日最后。
const weekdayRank = (weekday) => (weekday + 6) % 7;

// light-days 排法：把草稿排在「加起来也不超上限」的星期。load(w) = start 起 28 天里
// 每个星期 w 现有合计的最大值（没读为 0）；load + segMax <= DAILY_CAP 的星期是候选，
// 按 load 升序（相同按周一到周日）取前 n 个（n = 草稿 days 的个数，没写为 7；
// 候选不够就全取）。挑出来的 days 按周一到周日写回原串；排完仍超上限就不出这一项。
function lightDaysOption(chunks, daysCount, books, today, start, segMax, dailyCap = DAILY_CAP) {
  const loads = loadByDate(books, today, start, addDays(start, 27));
  const weekly = new Map(Array.from({ length: 7 }, (_, w) => [w, 0]));
  for (const [date, day] of loads) {
    const w = weekdayOf(date);
    if (day.total > weekly.get(w)) weekly.set(w, day.total);
  }
  const picked = [1, 2, 3, 4, 5, 6, 0]
    .filter((w) => weekly.get(w) + segMax <= dailyCap)
    .sort((a, b) => weekly.get(a) - weekly.get(b) || weekdayRank(a) - weekdayRank(b))
    .slice(0, daysCount)
    .sort((a, b) => weekdayRank(a) - weekdayRank(b));
  if (picked.length === 0) return null;
  const rows = draftRows(chunks, picked, start);
  const { maxDaily, overDays } = draftDaily(rows, books, today, dailyCap);
  if (overDays.length > 0) return null;
  return {
    kind: "light-days",
    days: picked.map((w) => WEEKDAY_TOKEN[w]).join(","),
    start: rows[0].date,
    end: rows[rows.length - 1].date,
    maxDaily,
    overDays,
    shifted: [],
    rows,
  };
}

// queue 排法：草稿当 queued 插进计划内队伍，用 queueSpans 串出它的 start / end；
// shifted 是排队链上预计读完被挪后的书（按 slug 排）。没有占位者、或草稿是导读
// （不进计划内队伍）时不出这一项。占位者暂停时串不出日期，start / end 给空串。
function queueOption(draft, chunks, daysRaw, books, today, dailyCap = DAILY_CAP) {
  const placement = queuePlacement(books);
  if (placement === null) return null;
  const before = queueSpans(books, today);
  const bumpedSlugs = new Set(placement.bumped.map((book) => book.slug));
  const hypothetical = books.map((book) =>
    bumpedSlugs.has(book.slug)
      ? { ...book, page: withFields(book.page, { order: String(bookOrder(book.page) + 1) }) }
      : book,
  );
  hypothetical.push({
    slug: draft.slug,
    file: draft.file,
    page: withFields(draft.page, {
      status: "queued",
      order: String(placement.order),
      position: "0",
      started: null,
    }),
  });
  const after = queueSpans(hypothetical, today);
  const span = after.get(draft.slug);
  if (span === undefined) return null;
  const shifted = [];
  for (const book of books) {
    const was = before.get(book.slug)?.end;
    const now = after.get(book.slug)?.end;
    if (was !== undefined && now !== undefined && was !== now) {
      shifted.push({ slug: book.slug, short: bookShort(book.page, book.slug), from: was, to: now });
    }
  }
  shifted.sort((a, b) => (a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0));
  let maxDaily = 0;
  let overDays = [];
  // 占位者暂停时串不出日期，start / end 与逐段日子都给不出来（空）。
  let rows = [];
  if (span.start !== "") {
    rows = draftRows(chunks, draftDays(draft.page), span.start);
    ({ maxDaily, overDays } = draftDaily(rows, books, today, dailyCap));
  }
  return {
    kind: "queue",
    days: daysRaw,
    start: span.start,
    end: span.end,
    maxDaily,
    overDays,
    shifted,
    rows,
  };
}

// 一本草稿的体检 + 排法：draft check / list 的结果，accept 也用它找选中的排法。
// 开始日 S = 明天。fits（照排不超上限）时只有 as-is；否则依次给 light-days、
// queue、ignore-cap，recommended 是第一项的 kind。
export function draftReport(slug, page, books, today, caps = DEFAULT_CAPS) {
  const chunks = draftChunks(page);
  const segPages = chunks.map((chunk) => chunk.to - chunk.from + 1);
  const segMax = segPages.length === 0 ? 0 : Math.max(...segPages);
  const daysRaw = field(page, "days");
  const days = draftDays(page);
  const rows = draftRows(chunks, days, addDays(today, 1));
  const daily = draftDaily(rows, books, today, caps.dailyPages);
  const asIs = {
    kind: "as-is",
    days: daysRaw === "" ? null : daysRaw,
    start: rows[0]?.date ?? "",
    end: rows.length === 0 ? "" : rows[rows.length - 1].date,
    maxDaily: daily.maxDaily,
    overDays: daily.overDays,
    shifted: [],
    rows,
  };
  const fits = asIs.overDays.length === 0;
  const options = [asIs];
  if (!fits) {
    const light = lightDaysOption(
      chunks,
      days === null ? 7 : days.length,
      books,
      today,
      addDays(today, 1),
      segMax,
      caps.dailyPages,
    );
    const queue = queueOption({ slug, page, file: "" }, chunks, asIs.days, books, today, caps.dailyPages);
    options.length = 0;
    if (light !== null) options.push(light);
    if (queue !== null) options.push(queue);
    options.push({ ...asIs, kind: "ignore-cap" });
  }
  return {
    slug,
    title: bookTitle(page, slug),
    short: bookShort(page, slug),
    slot: bookSlot(page),
    reason: field(page, "reason") || null,
    pages: segPages.reduce((sum, n) => sum + n, 0),
    segments: chunks.length,
    segmentPages: { min: segPages.length === 0 ? 0 : Math.min(...segPages), max: segMax },
    problems: draftProblems(slug, page, caps.segmentPages),
    fits,
    recommended: options[0].kind,
    options,
  };
}

// draft check / list 的文字输出：一行概要，超段的段一行一个，每种排法一行。
function draftReportText(report, caps = DEFAULT_CAPS) {
  const lines = [
    `《${report.title}》${report.pages} 页 · ${report.segments} 段 · ` +
      `每段 ${report.segmentPages.min}–${report.segmentPages.max} 页`,
  ];
  for (const problem of report.problems) {
    lines.push(`第 ${problem.index} 段 ${problem.title} ${problem.pages} 页，超过 ${caps.segmentPages} 页`);
  }
  for (const option of report.options) {
    lines.push(
      `${option.kind}：${option.days ?? "每天"} · ${option.start.slice(5)} 开始 · ` +
        `预计 ${option.end.slice(5)} 读完 · 每天最多 ${option.maxDaily} 页` +
        (option.overDays.length > 0
          ? ` · ${option.overDays.map((date) => date.slice(5)).join("、")} 超过 ${caps.dailyPages} 页`
          : "") +
        (option.shifted.length > 0
          ? ` · ${option.shifted.map((book) => `${book.short} 挪到 ${book.to.slice(5)}`).join("、")}`
          : ""),
    );
  }
  return lines.join("\n");
}

async function commandDraftList(vault, options, today, caps = DEFAULT_CAPS) {
  const books = await loadBooks(vault);
  const reports = [];
  for (const { slug, page } of await loadDrafts(vault)) {
    reports.push(draftReport(slug, page, books, today, caps));
  }
  reports.sort((a, b) => (a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0));
  output(options, reports, () =>
    reports.length === 0 ? "没有加书草稿。" : reports.map((report) => draftReportText(report, caps)).join("\n"),
  );
}

async function commandDraftCheck(vault, positional, options, today, caps = DEFAULT_CAPS) {
  const slug = positional[0];
  if (!slug) fail("draft check 需要 slug");
  const { page } = await loadDraft(vault, slug);
  const report = draftReport(slug, page, await loadBooks(vault), today, caps);
  output(options, report, () => draftReportText(report, caps));
}

// accept：把草稿按选中的排法搬进书房。校验顺序：草稿在不在 → 书房有没有同名 →
// 有没有超段的段 → --option 是不是算出来的排法之一。
async function commandDraftAccept(vault, positional, options, today, caps = DEFAULT_CAPS) {
  const slug = positional[0];
  if (!slug) fail("draft accept 需要 slug");
  const draft = await loadDraft(vault, slug);
  if (existsSync(join(shelfDir(vault), `${slug}.md`))) fail(`书房里已经有 ${slug}`);
  const books = await loadBooks(vault);
  const report = draftReport(slug, draft.page, books, today, caps);
  if (report.problems.length > 0) fail(`有段超过 ${caps.segmentPages} 页，先改草稿`);
  const kind = options.option;
  if (typeof kind !== "string" || kind === "") fail("draft accept 需要 --option <排法>");
  const chosen = report.options.find((option) => option.kind === kind);
  if (chosen === undefined) fail(`这本没有 ${kind} 这种排法`);

  const page = draft.page;
  const bumped = [];
  if (chosen.kind === "queue") {
    // 排进计划内队伍：order 插在占位者后面，被挤的排队书 order 各 +1；不写排期。
    const placement = queuePlacement(books);
    setField(page, "status", "queued");
    setField(page, "order", String(placement.order));
    setField(page, "position", "0");
    removeField(page, "started");
    for (const book of placement.bumped) {
      setField(book.page, "order", String(bookOrder(book.page) + 1));
      await writeAtomic(book.file, renderPage(book.page.fields, book.page.body));
      bumped.push(book.slug);
    }
  } else {
    // as-is / light-days / ignore-cap 都开读：started = 排法的开始日，
    // days 用排法的那组（null 就是每天，删掉 days 字段），排期表照排法写。
    setField(page, "status", "reading");
    setField(page, "started", chosen.start);
    setField(page, "position", "0");
    if (chosen.days === null) removeField(page, "days");
    else setField(page, "days", chosen.days);
    removeField(page, "order");
    page.body = withPlan(
      page.body,
      renderPlanTable(
        bookSlot(page) === "guided" ? guidedRows(page, today) : planRows(page, today).rows,
      ),
    );
  }
  await writeAtomic(join(shelfDir(vault), `${slug}.md`), renderPage(page.fields, page.body));
  // 顺手把科目页里这本资料那行从 ◌ 未制定计划改成 ○ 已排期（排队也是已排期）。
  const subject = await markSubjectScheduled(vault, field(page, "source"), slug, bookShort(page, slug));
  await unlink(draft.file);
  await writeIndex(vault, today);
  // 草稿路径也进这一笔：jj 里看得到草稿被搬走。
  const committed = commitShelf(vault, `加书 ${slug} ${today}`, [slug, ...bumped], [
    `wiki/shelf/.drafts/${slug}.md`,
    ...(subject ? [subject] : []),
  ]);
  output(
    options,
    { slug, option: chosen.kind, status: bookStatus(page), start: chosen.start, end: chosen.end, subject, committed },
    `draft accept: ${slug} 按 ${chosen.kind} 加进书房` +
      `（${chosen.start.slice(5)} 起，预计 ${chosen.end.slice(5)} 读完）` +
      (subject === null ? "" : "，科目页已改为已排期") +
      commitNote(committed),
  );
}

async function commandDraftDrop(vault, positional, options, today) {
  const slug = positional[0];
  if (!slug) fail("draft drop 需要 slug");
  const draft = await loadDraft(vault, slug);
  await unlink(draft.file);
  const committed = jjCommit(vault, `放弃加书 ${slug} ${today}`, [
    `wiki/shelf/.drafts/${slug}.md`,
  ]);
  output(
    options,
    { slug, dropped: true, committed },
    `draft drop: ${slug} 的草稿已删${commitNote(committed)}`,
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
    "书房：整本书自读的排期与进度（bookshelf）",
    "",
    "用法：",
    "  node bookshelf.mjs list <vault> [--json]",
    "  node bookshelf.mjs today <vault> [--today YYYY-MM-DD] [--json]",
    "  node bookshelf.mjs done <vault> <slug> [--today YYYY-MM-DD] [--json]",
    "  node bookshelf.mjs pause <vault> <slug> [--today YYYY-MM-DD] [--json]",
    "  node bookshelf.mjs resume <vault> <slug> [--today YYYY-MM-DD] [--json]",
    "  node bookshelf.mjs plan <vault> <slug> [--today YYYY-MM-DD] [--write] [--json]",
    "  （list 可加 --from YYYY-MM-DD --to YYYY-MM-DD：每本书多一个 schedule，逐段的日子）",
    "  node bookshelf.mjs index <vault> [--today YYYY-MM-DD] [--write] [--json]",
    "  node bookshelf.mjs after add <vault> <slug> --label <标签> --pages <页码> --course <课程slug> --date YYYY-MM-DD [--json]",
    "  node bookshelf.mjs after done <vault> <slug> --index N [--today YYYY-MM-DD] [--json]",
    "  node bookshelf.mjs extract <vault> <slug> --page <n> --text <原句> [--today YYYY-MM-DD] [--json]",
    "  node bookshelf.mjs card <vault> <slug> --index <逗号分隔的序号> [--today YYYY-MM-DD] [--json]",
    "  node bookshelf.mjs target <vault> <slug> (--date YYYY-MM-DD | --clear) [--json]",
    "  node bookshelf.mjs week <vault> [--today YYYY-MM-DD] [--from YYYY-MM-DD] [--json]",
    "  node bookshelf.mjs check <vault> [<slug>] [--json]",
    "  node bookshelf.mjs draft list <vault> [--today YYYY-MM-DD] [--json]",
    "  node bookshelf.mjs draft check <vault> <slug> [--today YYYY-MM-DD] [--json]",
    "  node bookshelf.mjs draft accept <vault> <slug> --option <排法> [--today YYYY-MM-DD] [--json]",
    "  node bookshelf.mjs draft drop <vault> <slug> [--today YYYY-MM-DD] [--json]",
    "  node bookshelf.mjs mode <vault> <slug> --set self|proxy|course [--today YYYY-MM-DD] [--json]",
    "  node bookshelf.mjs cards <vault> <slug> --set on|off [--json]",
    "  node bookshelf.mjs digest next <vault> <slug> [--today YYYY-MM-DD] [--json]",
    "  node bookshelf.mjs digest save <vault> <slug> --index N --text-file <路径> [--today YYYY-MM-DD] [--json]",
    "  node bookshelf.mjs digest seen <vault> <slug> --index N [--today YYYY-MM-DD] [--json]",
    "  node bookshelf.mjs digest show <vault> <slug> --index N [--json]",
    "  node bookshelf.mjs outline <vault> <slug> [--today YYYY-MM-DD] [--json]",
    "",
    "<vault> 为 Wiki 库根目录，须包含 wiki/ 子目录；书页在 wiki/shelf/<slug>.md。",
    "done：记完一段（position+1、追加读书记录）；读完时置 done，计划内的书自动开",
    "order 最小的 queued（明天起读），最后重写 index.md。",
    "pause：在读书暂停——status 置 paused、记「暂停」；停在当前进度不再往后排，",
    "计划内一次一本，暂停仍占位，不自动开排队的下一本。",
    "resume：暂停的书恢复——started 改成明天减已读段数，从明天接着排，重写排期与 index。",
    "plan：生成/重写 `## 排期` 的排期表（不带 --write 只打印）。",
    "index：生成/重写 wiki/shelf/index.md（不带 --write 只打印）。",
    "after add：在 `## 课后读` 加一条；同课同标签的未勾行已有则只改页码与日期。",
    "after done：勾 `## 课后读` 第 N 条（写「读于」），读书记录加一行「课后读 … 已读」。",
    "extract：在 `## 摘录` 末尾存一句摘录（行尾标 `#待做卡`）。",
    "card：把 `## 摘录` 里指定序号的 `#待做卡` 改成 `#卡/<today>`。",
    "target：设/清书页的目标日期（frontmatter 裸日期），只和预计读完对比，不改排期。",
    "week：一周（默认 today 所在那周的周一到周日，--from 要周一）每天在读书目",
    "的页数合计，超过 30 页标出来——只报告，不拦。",
    "check：检查 pace: segments 的自读书每段 ≤ 20 页，超的段列出来；不写文件。",
    "draft：加书草稿（wiki/shelf/.drafts/<slug>.md）。list / check 给体检与排法：",
    "fits 直接收（as-is），否则给 light-days（挑读得少的日子）、queue（排进计划内",
    "队伍）、ignore-cap（照排、不管每天上限）；accept 按 --option 搬进书房，drop 删草稿。",
    "书页 frontmatter 的 pace: segments 表示 `## 分段` 每行就是一天读的一段（不按",
    "10 页切）；days（mon,wed 逗号分隔）写了就只在那几天读，没写每天读。",
    "digest：代读书（mode: proxy）的要点。next 给下一段该读的块；save 把要点写进",
    "`## 要点 · 第 N 段` 一节并推进进度（一天一段、按顺序）；seen 记「要点已看」；",
    "show 回读某段要点。",
    "写入命令（done / after / extract / card / pause / resume / target / draft accept /",
    "draft drop / mode / cards / digest save / digest seen）写完各记一笔 jj（库是 jj",
    "仓库时；draft drop 不重画 index.md）；提交失败或跳过不阻断，--json 里有 committed。",
    "",
    "选项：",
    "  --today YYYY-MM-DD  注入「今天」（测试用），默认本地日期",
    "  --write             plan / index 真正写文件",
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
  if (options.today !== undefined && !isDate(String(options.today))) {
    fail(`--today 日期非法：${options.today}`);
  }
  const today = todayFrom(options);
  const caps = readCaps();
  const vaultArg = () => resolve(positional[0] ?? fail(`${command} 需要 vault 路径`));

  if (command === "list") {
    const vault = vaultArg();
    requireVault(vault);
    await commandList(vault, options, today);
  } else if (command === "today") {
    const vault = vaultArg();
    requireVault(vault);
    await commandToday(vault, options, today);
  } else if (command === "done") {
    const vault = vaultArg();
    requireVault(vault);
    await commandDone(vault, positional.slice(1), options, today);
  } else if (command === "pause") {
    const vault = vaultArg();
    requireVault(vault);
    await commandPause(vault, positional.slice(1), options, today);
  } else if (command === "resume") {
    const vault = vaultArg();
    requireVault(vault);
    await commandResume(vault, positional.slice(1), options, today);
  } else if (command === "plan") {
    const vault = vaultArg();
    requireVault(vault);
    await commandPlan(vault, positional.slice(1), options, today);
  } else if (command === "index") {
    const vault = vaultArg();
    requireVault(vault);
    await commandIndex(vault, options, today);
  } else if (command === "extract") {
    const vault = vaultArg();
    requireVault(vault);
    await commandExtract(vault, positional.slice(1), options, today);
  } else if (command === "card") {
    const vault = vaultArg();
    requireVault(vault);
    await commandCard(vault, positional.slice(1), options, today);
  } else if (command === "target") {
    const vault = vaultArg();
    requireVault(vault);
    await commandTarget(vault, positional.slice(1), options, today);
  } else if (command === "mode") {
    const vault = vaultArg();
    requireVault(vault);
    await commandMode(vault, positional.slice(1), options, today);
  } else if (command === "cards") {
    const vault = vaultArg();
    requireVault(vault);
    await commandCards(vault, positional.slice(1), options, today);
  } else if (command === "week") {
    const vault = vaultArg();
    requireVault(vault);
    await commandWeek(vault, options, today, caps);
  } else if (command === "check") {
    const vault = vaultArg();
    requireVault(vault);
    await commandCheck(vault, positional.slice(1), options, caps);
  } else if (command === "outline") {
    const vault = vaultArg();
    requireVault(vault);
    await commandOutline(vault, positional.slice(1), options);
  } else if (command === "digest") {
    const sub = positional[0];
    if (!["next", "save", "seen", "show"].includes(sub)) {
      fail(
        sub === undefined
          ? "digest 需要子命令 next / save / seen / show"
          : `未知 digest 子命令：${sub}`,
      );
    }
    const vault = resolve(positional[1] ?? fail(`digest ${sub} 需要 vault 路径`));
    requireVault(vault);
    if (sub === "next") {
      await commandDigestNext(vault, positional.slice(2), options, today);
    } else if (sub === "save") {
      await commandDigestSave(vault, positional.slice(2), options, today);
    } else if (sub === "seen") {
      await commandDigestSeen(vault, positional.slice(2), options, today);
    } else {
      await commandDigestShow(vault, positional.slice(2), options);
    }
  } else if (command === "draft") {
    const sub = positional[0];
    if (!["list", "check", "accept", "drop"].includes(sub)) {
      fail(sub === undefined ? "draft 需要子命令 list / check / accept / drop" : `未知 draft 子命令：${sub}`);
    }
    const vault = resolve(positional[1] ?? fail(`draft ${sub} 需要 vault 路径`));
    requireVault(vault);
    if (sub === "list") {
      await commandDraftList(vault, options, today, caps);
    } else if (sub === "check") {
      await commandDraftCheck(vault, positional.slice(2), options, today, caps);
    } else if (sub === "accept") {
      await commandDraftAccept(vault, positional.slice(2), options, today, caps);
    } else {
      await commandDraftDrop(vault, positional.slice(2), options, today);
    }
  } else {
    fail(`未知命令：${command}`);
  }
}

// 只有直接运行时才进入 CLI；测试 import 纯函数不触发 main。
// 两边都取真实路径再比：经符号链接调用（~/.xuegen/app、/tmp → /private/tmp）时
// argv[1] 与 import.meta.url 字面不同，只比字面路径会静默不执行。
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
