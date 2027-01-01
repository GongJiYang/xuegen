#!/usr/bin/env node
// 领域总控数据（只读，不写文件）：
//   subjects — 各科目的概念页数、词条总数、有没有「## 领域小结」，以及每科链着的
//   课程 slug（courses）；
//   glossary — 一个科目的词表：每个概念页一条 kind:"page"（H1 去「书：」前缀）加
//   正文里 **中文**（English）的 kind:"term" 词条，按「哪节课收课时存的」分组
//   （沿用 course-terms.mjs 的存库记录；一个页被几节课存过只算最早那组），
//   没进任何存库记录的页进 other。
//   node domain.mjs subjects <库根> --json
//   node domain.mjs glossary <库根> <科目id> --json
import { readFile, readdir, lstat, realpath } from "node:fs/promises";
import { existsSync, realpathSync } from "node:fs";
import { basename, join, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { collectTerms, definitionOf } from "../course/course-terms.mjs";
import { completedIds, isValidDate, partialLessonIds, readSchedule } from "../course/course-schedule.mjs";
import { lessonToday } from "../course/course-today.mjs";
import { lessonsOfCourse, overview, refsOf } from "../reading/shelf-overview.mjs";

const SUBJECT_ID_RE = /^[a-z0-9][a-z0-9-]*$/;
const H1_PREFIX_RE = /^\S+?：/;
const SECTION_RE = /^##\s/;
const SUMMARY_RE = /^##\s+领域小结\s*$/;
// 新术语写法：**中文**（English）；`**中文（English）**` 这种整体加粗的不算。
const BOLD_TERM_RE = /\*\*([^*\n]{1,20})\*\*（([A-Za-z][^）\n]{0,60})）/g;
const MAX_TERM_DEFINITION = 120;
const LIST_PREFIX_RE = /^[-*]\s+/;

function fail(message) {
  process.stderr.write(`domain: ${message}\n`);
  process.exit(1);
}

function localDate() {
  const now = new Date();
  const pad = (n) => String(n).padStart(2, "0");
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

/** 库根的实路径：库根本身常是符号链接（`~/学根/库` → `~/xuegen-data/vault`），
 *  判断「库内条目是不是链接」要按实路径算，库根那一条不算链接。 */
async function vaultRealpath(root) {
  return await realpath(root).catch(() => resolve(root));
}

/** 库内条目（文件或目录）是不是符号链接。`lstat` 不跟随链接，`stat` 会。 */
async function linkedEntry(real, file) {
  if (file === real) return false;
  const info = await lstat(file).catch(() => null);
  return info?.isSymbolicLink() === true;
}

/** 概念目录下全部 .md 的绝对路径（含 topic 子目录，跳过 `.` 开头），按路径升序。
 *  库内符号链接（文件或目录）一律跳过：词表不该把库外内容读进来。 */
async function conceptFiles(root, subject) {
  const base = join(root, "wiki", "knowledge", "concepts", subject);
  const real = await vaultRealpath(root);
  if (await linkedEntry(real, base)) return [];
  const files = [];
  async function walk(dir) {
    const entries = await readdir(dir, { withFileTypes: true }).catch(() => []);
    for (const entry of entries) {
      if (entry.name.startsWith(".")) continue;
      // `readdir` 的 dirent 按 lstat 报类型：链接既不是目录也不是普通文件，先剔掉。
      if (entry.isSymbolicLink()) continue;
      const file = join(dir, entry.name);
      if (entry.isDirectory()) await walk(file);
      else if (entry.name.endsWith(".md")) files.push(file);
    }
  }
  await walk(base);
  return files.sort();
}

function escapeRegExp(text) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * 词条的一行定义：在概念页原文里找定义该词的那一行。行去掉行首 `- ` 列表符后，
 * 词以 `**<词>**` 出现，后面可选 `（English）`，再接 `：`/`:`；取冒号后到第一个
 * 「。」的文字（没有「。」就整段）。同一行可写多个词，每词各取自己冒号后那段。
 * 去掉 `**`、反引号，保留 `$…$` 公式；超过 120 字截断加「…」。找不到返回 null。
 */
export function termDefinition(lines, term) {
  const escaped = escapeRegExp(term);
  const tail = new RegExp(`^\\*\\*${escaped}\\*\\*(?:（[A-Za-z][^）\\n]{0,60}）)?[：:]`);
  for (const line of lines) {
    const body = line.trim().replace(LIST_PREFIX_RE, "");
    let from = 0;
    while (true) {
      const at = body.indexOf(`**${term}**`, from);
      if (at === -1) break;
      const before = body.slice(0, at).trimEnd();
      if (before === "" || before.endsWith("。")) {
        const rest = body.slice(at);
        const match = rest.match(tail);
        if (match) {
          const after = rest.slice(match[0].length);
          const cut = after.indexOf("。");
          const raw = (cut === -1 ? after : after.slice(0, cut)).replace(/\*\*|`/g, "").trim();
          if (!raw) return null;
          const chars = [...raw];
          return chars.length > MAX_TERM_DEFINITION
            ? `${chars.slice(0, MAX_TERM_DEFINITION).join("")}…`
            : raw;
        }
      }
      from = at + 2;
    }
  }
  return null;
}

/** 一页的词条数组：kind:"page" 词条在前，其后按出现顺序排 kind:"term" 词条。 */
function entriesOf(text, path) {
  const lines = text.split("\n");
  const h1 = (lines.find((line) => line.startsWith("# ")) ?? "").slice(2).trim();
  const page = h1 || basename(path, ".md");
  const entries = [
    {
      term: page.replace(H1_PREFIX_RE, ""),
      en: null,
      path,
      page,
      kind: "page",
      definition: definitionOf(lines),
    },
  ];
  const seen = new Set();
  for (const match of text.matchAll(BOLD_TERM_RE)) {
    const term = match[1].trim();
    if (seen.has(term)) continue;
    seen.add(term);
    entries.push({
      term,
      en: match[2].trim(),
      path,
      page,
      kind: "term",
      definition: termDefinition(lines, term),
    });
  }
  return entries;
}

/** 科目页「## 领域小结」节的正文：去首尾空行、原样保留中间换行；没有或全空 → null。 */
function summaryOf(lines) {
  const start = lines.findIndex((line) => SUMMARY_RE.test(line.trim()));
  if (start === -1) return null;
  const body = [];
  for (const line of lines.slice(start + 1)) {
    if (SECTION_RE.test(line)) break;
    body.push(line);
  }
  let lo = 0;
  let hi = body.length;
  while (lo < hi && !body[lo].trim()) lo += 1;
  while (hi > lo && !body[hi - 1].trim()) hi -= 1;
  return hi > lo ? body.slice(lo, hi).join("\n") : null;
}

/** 科目页的 H1 与领域小结；页面读不到或是指向库外的符号链接返回 null。 */
async function subjectPage(root, id) {
  const file = join(root, "wiki", "subjects", `${id}.md`);
  if (await linkedEntry(await vaultRealpath(root), file)) return null;
  const text = await readFile(file, "utf8").catch(() => null);
  if (text === null) return null;
  const lines = text.split("\n");
  const h1 = lines.find((line) => line.startsWith("# "));
  return { title: h1 ? h1.slice(2).trim() : id, summary: summaryOf(lines) };
}

/** 一段 `## <heading>` 的正文行；没有这一节返回 []。 */
function sectionLines(lines, heading) {
  const start = lines.findIndex((line) => line.trim() === heading);
  if (start === -1) return [];
  const out = [];
  for (const line of lines.slice(start + 1)) {
    if (SECTION_RE.test(line)) break;
    out.push(line);
  }
  return out;
}

/** frontmatter 里某个 key 的原值（去掉包裹引号）；找不到返回 null。 */
function frontmatterField(text, key) {
  const lines = text.split("\n");
  if (lines[0]?.trim() !== "---") return null;
  const end = lines.indexOf("---", 1);
  if (end === -1) return null;
  const re = new RegExp(`^${key}:\\s*(.*)$`);
  for (const line of lines.slice(1, end)) {
    const match = line.match(re);
    if (match) return unquoteYaml(match[1].trim());
  }
  return null;
}

function unquoteYaml(value) {
  if (value.length < 2) return value;
  const first = value[0];
  const last = value[value.length - 1];
  if ((first === '"' && last === '"') || (first === "'" && last === "'")) {
    return value.slice(1, -1).replace(/\\(["\\])/g, "$1");
  }
  return value;
}

/** 单行 YAML 数组 `["…", "…"]` 的内层 → 字符串数组；逗号在引号或括号里不算分隔。 */
function splitInlineArray(inner) {
  const parts = [];
  let current = "";
  let quote = null;
  let depth = 0;
  for (let i = 0; i < inner.length; i += 1) {
    const ch = inner[i];
    if (quote !== null) {
      current += ch;
      if (ch === quote && inner[i - 1] !== "\\") quote = null;
    } else if (ch === '"' || ch === "'") {
      quote = ch;
      current += ch;
    } else if (ch === "[" || ch === "(") {
      depth += 1;
      current += ch;
    } else if (ch === "]" || ch === ")") {
      depth -= 1;
      current += ch;
    } else if (ch === "," && depth === 0) {
      parts.push(unquoteYaml(current.trim()));
      current = "";
    } else {
      current += ch;
    }
  }
  if (current.trim() !== "") parts.push(unquoteYaml(current.trim()));
  return parts.filter((part) => part !== "");
}

/** 概念页 frontmatter 的 `sources:` → 原文数组；没有这一项或解析不出返回 []。 */
function sourcesOf(text) {
  const lines = text.split("\n");
  if (lines[0]?.trim() !== "---") return [];
  const end = lines.indexOf("---", 1);
  if (end === -1) return [];
  const at = lines.slice(1, end).findIndex((line) => /^sources:\s*/.test(line));
  if (at === -1) return [];
  const inline = lines[at + 1].replace(/^sources:\s*/, "").trim();
  if (inline !== "") {
    if (inline === "[]") return [];
    if (inline.startsWith("[") && inline.endsWith("]")) return splitInlineArray(inline.slice(1, -1));
    return [unquoteYaml(inline)];
  }
  const out = [];
  for (const line of lines.slice(at + 2, end)) {
    if (line.trim() === "") continue;
    const item = line.match(/^\s+-\s+(.*)$/);
    if (item === null) break;
    out.push(unquoteYaml(item[1].trim()));
  }
  return out;
}

/** 一段来源原文里的 `[[…]]` 链接目标；没有返回 null。 */
function linkTarget(text) {
  const match = text.match(/\[\[([^\]|]+)/);
  return match === null ? null : match[1].trim();
}

/** 一段来源原文里的页码段：[{from,to}]。`p.12` 的 to = from。 */
function pageRanges(text) {
  const ranges = [];
  const re = /pp?\.\s*(\d+(?:\s*[–-]\s*\d+)?(?:[、,，]\s*\d+(?:\s*[–-]\s*\d+)?)*)/g;
  for (const match of text.matchAll(re)) {
    for (const part of match[1].split(/[、,，]/)) {
      const pages = part.trim().match(/^(\d+)(?:\s*[–-]\s*(\d+))?$/);
      if (pages === null) continue;
      ranges.push({ from: Number(pages[1]), to: pages[2] === undefined ? Number(pages[1]) : Number(pages[2]) });
    }
  }
  return ranges;
}

/** 书页 frontmatter `source:` 的链接目标 → slug（按书页文件名排序，先到先得）。 */
async function bookSources(root) {
  const dir = join(root, "wiki", "shelf");
  if (!existsSync(dir)) return new Map();
  const map = new Map();
  for (const name of (await readdir(dir)).sort()) {
    if (!name.endsWith(".md") || name.startsWith(".") || name === "index.md") continue;
    const text = await readFile(join(dir, name), "utf8").catch(() => null);
    if (text === null) continue;
    const target = linkTarget(frontmatterField(text, "source") ?? "");
    if (target === null || !target.startsWith("knowledge/sources/") || map.has(target)) continue;
    map.set(target, basename(name, ".md"));
  }
  return map;
}

function h1Of(text) {
  const line = text.split("\n").find((item) => item.startsWith("# "));
  return line === undefined ? "" : line.slice(2).trim();
}

/** 一个科目概念的页码来源：sources 原文、能对上书的 refs，以及有没有页码。 */
async function outlineConcepts(root, subject) {
  const books = await bookSources(root);
  const concepts = [];
  for (const file of await conceptFiles(root, subject)) {
    const text = await readFile(file, "utf8").catch(() => null);
    if (text === null) continue;
    const sources = sourcesOf(text);
    const refs = [];
    for (const source of sources) {
      const target = linkTarget(source);
      const book = target === null ? undefined : books.get(target);
      if (book === undefined) continue;
      for (const range of pageRanges(source)) refs.push({ book, ...range });
    }
    concepts.push({
      path: resolve(file),
      title: h1Of(text) || basename(file, ".md"),
      refs,
      sources,
      noPages: refs.length === 0,
    });
  }
  return concepts;
}

const SKIP_LINE_RE = /^-\s*不学：/;
const GAP_HEADING = "### 明确缺口";

function compareSectionRefs(a, b) {
  const [chapA, secA] = a.split(".");
  const [chapB, secB] = b.split(".");
  return Number(chapA) === Number(chapB) ? Number(secA) - Number(secB) : Number(chapA) - Number(chapB);
}

function skipsOfCourse(courseText) {
  const lines = courseText.split("\n");
  const start = lines.findIndex((line) => line.trim() === GAP_HEADING);
  if (start === -1) return [];
  const skips = [];
  for (const line of lines.slice(start + 1)) {
    const text = line.trim();
    if (text.startsWith("#") || text.startsWith("<!--")) break;
    if (!SKIP_LINE_RE.test(text)) continue;
    const body = text.replace(SKIP_LINE_RE, "").trim();
    const match = body.match(/^(.*)[（(]([^（()）]*)[）)]$/);
    const title = (match === null ? body : match[1]).trim();
    const reason = match === null ? "" : match[2].trim();
    const refs = refsOf(title);
    skips.push({
      title,
      chapters: [...refs.chapters].sort((a, b) => a - b),
      sections: [...refs.sections].sort(compareSectionRefs),
      reason,
    });
  }
  return skips;
}

/** 科目页 → 课程 → 课次 + 书页概览 + 概念页码。只读。 */
async function outline(root, id, today) {
  const file = join(root, "wiki", "subjects", `${id}.md`);
  if (await linkedEntry(await vaultRealpath(root), file)) fail(`没有这个科目：${id}`);
  const text = await readFile(file, "utf8").catch(() => null);
  if (text === null) fail(`没有这个科目：${id}`);
  const lines = text.split("\n");
  const title = h1Of(text) || id;
  const courseSlugs = [];
  for (const line of sectionLines(lines, "## Courses")) {
    for (const match of line.matchAll(/\[\[courses\/([a-z0-9][a-z0-9-]*)/g)) {
      if (!courseSlugs.includes(match[1])) courseSlugs.push(match[1]);
    }
  }
  const courses = [];
  for (const slug of courseSlugs) {
    const courseFile = join(root, "wiki", "courses", `${slug}.md`);
    if (await linkedEntry(await vaultRealpath(root), courseFile)) continue;
    const courseText = await readFile(courseFile, "utf8").catch(() => null);
    if (courseText === null) continue;
    const bookMatch = courseText.match(/\[\[shelf\/([a-z0-9][a-z0-9-]*)(?:\||\]\])/);
    const book = bookMatch === null ? null : bookMatch[1];
    const recordsDir = join(root, "wiki", "courses", slug, "records");
    const partial = partialLessonIds(courseText, { recordsDir });
    const lessons = (lessonsOfCourse(courseText, today, { recordsDir }) ?? []).map((lesson) => ({
      id: lesson.id,
      date: lesson.date,
      plannedDate: lesson.plannedDate,
      done: lesson.done,
      partial: !lesson.done && partial.has(lesson.id),
      content: lesson.content,
    }));
    let bookOverview = null;
    if (book !== null) {
      const bookFile = join(root, "wiki", "shelf", `${book}.md`);
      const bookText = await readFile(bookFile, "utf8").catch(() => null);
      if (bookText !== null && frontmatterField(bookText, "kind") === "book") {
        bookOverview = await overview(root, book, today).catch(() => null);
      }
    }
    courses.push({
      slug,
      title: h1Of(courseText) || slug,
      book,
      lessons,
      overview: bookOverview,
      skips: skipsOfCourse(courseText),
    });
  }
  return {
    subject: { id, title },
    courses,
    concepts: await outlineConcepts(root, id),
  };
}

/** 一个科目目录下全部页的词条表：绝对路径 → 词条数组；读不到的页跳过。
 *  页码输出与 `course-terms.mjs` 一致用完整路径（界面的 `wiki.read` 只认完整路径）。 */
async function pageEntries(root, subject) {
  const map = new Map();
  for (const file of await conceptFiles(root, subject)) {
    const text = await readFile(file, "utf8").catch(() => null);
    if (text === null) continue;
    map.set(file, entriesOf(text, resolve(file)));
  }
  return map;
}

/** 课程短名：标题从第一个全角「（」或半角「(」处截断，去首尾空白后取第一个词
 * （「CTM 7 周学习计划」→「CTM」；「离散数学（Epp, 5th ed）」→「离散数学」）。
 * 截完为空时用课程 slug。 */
export function shortName(group) {
  const cut = group.courseTitle.search(/[（(]/);
  const head = (cut === -1 ? group.courseTitle : group.courseTitle.slice(0, cut)).trim();
  return head.split(/\s+/)[0] || group.course;
}

/** 课程课次的自然序：`D2` < `D10`（数字段按数值比，其余按字符串比）。 */
function naturalCompare(a, b) {
  const ax = String(a).match(/\d+|\D+/g) ?? [];
  const bx = String(b).match(/\d+|\D+/g) ?? [];
  for (let i = 0; i < Math.max(ax.length, bx.length); i += 1) {
    const left = ax[i];
    const right = bx[i];
    if (left === undefined) return -1;
    if (right === undefined) return 1;
    if (/^\d+$/.test(left) && /^\d+$/.test(right)) {
      const diff = Number(left) - Number(right);
      if (diff !== 0) return diff;
      continue;
    }
    if (left !== right) return left < right ? -1 : 1;
  }
  return 0;
}

/** 「早」的那组：有日期的按日期升序在前，没有日期的排最后；同日按课次自然序，
 *  再按课程 slug（再兜底比课次原文）。第三级之后同一门课同一天同一课次不会再有
 *  两组，所以重排记录块、挪动归档都不改变一页归哪组。 */
function compareGroupsAsc(a, b) {
  if (a.date !== b.date) {
    if (a.date === "") return 1;
    if (b.date === "") return -1;
    return a.date.localeCompare(b.date, "zh-Hans-CN");
  }
  const lesson = naturalCompare(a.lesson ?? "", b.lesson ?? "");
  if (lesson !== 0) return lesson;
  const raw = (a.lesson ?? "").localeCompare(b.lesson ?? "", "zh-Hans-CN");
  if (raw !== 0) return raw;
  return a.course.localeCompare(b.course, "zh-Hans-CN");
}

/** 输出的组序：日期倒序（近的在前），没有日期的排最后；同日按课次自然序、课程 slug。 */
function compareGroupsDesc(a, b) {
  if (a.date !== b.date) {
    if (a.date === "") return 1;
    if (b.date === "") return -1;
    return b.date.localeCompare(a.date, "zh-Hans-CN");
  }
  const lesson = naturalCompare(a.lesson ?? "", b.lesson ?? "");
  if (lesson !== 0) return lesson;
  return a.course.localeCompare(b.course, "zh-Hans-CN");
}

/** 每个概念页属于哪一组：存库记录里日期最早的那组（见 `compareGroupsAsc`）。 */
function assignGroups(groups, pages, conceptsDir) {
  const owner = new Map();
  const sorted = [...groups].sort(compareGroupsAsc);
  for (const group of sorted) {
    for (const term of group.terms) {
      const file = term.path;
      if (!file.startsWith(`${conceptsDir}${sep}`) || !pages.has(file) || owner.has(file)) continue;
      owner.set(file, group);
    }
  }
  return owner;
}

async function subjects(root) {
  const dir = join(root, "wiki", "subjects");
  const real = await vaultRealpath(root);
  const entries = existsSync(dir) ? await readdir(dir, { withFileTypes: true }) : [];
  const rows = [];
  for (const entry of entries) {
    const name = entry.name;
    if (!name.endsWith(".md") || name.startsWith(".")) continue;
    if (entry.isSymbolicLink()) continue;
    const id = basename(name, ".md");
    // 文件名不合科目 id 的一律不列：`glossary` 与界面协议都会拒绝这种 id，
    // 列出来点进去只会报「科目 id 非法」。
    if (!SUBJECT_ID_RE.test(id)) continue;
    if (await linkedEntry(real, join(dir, name))) continue;
    const text = await readFile(join(dir, name), "utf8").catch(() => "");
    // 科目页链着的课程（[[courses/<slug>]]）：侧栏据此把课归到科目，不再靠标题前缀猜。
    const courses = [];
    for (const match of text.matchAll(/\[\[courses\/([a-z0-9][a-z0-9-]*)/g)) {
      if (!courses.includes(match[1])) courses.push(match[1]);
    }
    const formerText = /^---\n([\s\S]*?)\n---/.exec(text)?.[1] ?? "";
    const formerRaw = /^former:\s*(.+)$/m.exec(formerText)?.[1]?.trim() ?? "";
    const former = formerRaw.replace(/^\[|\]$/g, "").split(",").map((item) => item.trim()).filter(Boolean);
    const page = await subjectPage(root, id);
    const entries = await pageEntries(root, id);
    const terms = [...entries.values()].reduce((sum, list) => sum + list.length, 0);
    // 最近一节课：glossary 的 groups 已按日期倒序，第一个就是；page 为 null 的
    // 科目 glossary 会 fail，不调、直接 null。
    let latest = null;
    if (page !== null) {
      const g = (await glossary(root, id)).groups[0];
      if (g) {
        latest = { label: g.label, date: g.date, pages: g.terms.filter((t) => t.kind === "page").length };
      }
    }
    rows.push({
      id,
      title: page?.title ?? id,
      pages: entries.size,
      terms,
      hasSummary: page?.summary != null,
      latest,
      courses,
      former,
    });
  }
  return rows.sort((a, b) => b.pages - a.pages || a.id.localeCompare(b.id, "zh-Hans-CN"));
}

async function glossary(root, id) {
  const page = await subjectPage(root, id);
  if (page === null) fail(`没有这个科目：${id}`);
  const pages = await pageEntries(root, id);
  const conceptsDir = join(root, "wiki", "knowledge", "concepts", id);
  const coursesDir = join(root, "wiki", "courses");
  const stored = existsSync(coursesDir) ? await collectTerms(root) : [];
  const owner = assignGroups(stored, new Set(pages.keys()), conceptsDir);
  const byGroup = new Map();
  const other = [];
  for (const [file, entries] of pages) {
    const group = owner.get(file);
    if (!group) {
      other.push(...entries);
      continue;
    }
    if (!byGroup.has(group)) byGroup.set(group, []);
    byGroup.get(group).push(...entries);
  }
  const groups = [...byGroup.entries()].map(([group, terms]) => ({
    label: group.lesson ? `${shortName(group)} ${group.lesson}` : shortName(group),
    course: group.course,
    lesson: group.lesson,
    date: group.date,
    terms,
  }));
  groups.sort(compareGroupsDesc);
  return { subject: id, title: page.title, summary: page.summary, groups, other };
}

function overlaps(a, b) {
  return a.from <= b.to && b.from <= a.to;
}

function afterColon(content) {
  const at = content.search(/[：:]/);
  if (at === -1) return null;
  const text = content.slice(at + 1).trim();
  if (text === "") return null;
  return { text, items: text.split("、").map((part) => part.trim()).filter((part) => part !== "") };
}

function mergePageRanges(ranges) {
  const sorted = [...ranges].sort((a, b) => a.from - b.from || a.to - b.to);
  const merged = [];
  for (const range of sorted) {
    const last = merged[merged.length - 1];
    if (last !== undefined && range.from <= last.to) {
      if (range.to > last.to) last.to = range.to;
    } else {
      merged.push({ from: range.from, to: range.to });
    }
  }
  return merged;
}

function pagesLabelOf(ranges) {
  const merged = mergePageRanges(ranges);
  if (merged.length === 0) return "";
  if (merged.length === 1) {
    const one = merged[0];
    return one.from === one.to ? `p.${one.from}` : `pp.${one.from}–${one.to}`;
  }
  return merged
    .map((range, index) => {
      if (range.from === range.to) return `${range.from}`;
      return index === 0 ? `pp.${range.from}–${range.to}` : `${range.from}–${range.to}`;
    })
    .join("、");
}

function byDateId(a, b) {
  if (a.date !== b.date) return a.date.localeCompare(b.date, "zh-Hans-CN");
  return naturalCompare(a.id, b.id);
}

function markState(marks, today) {
  if (marks.some((mark) => mark.date === today && !mark.done)) return "now";
  return marks.length > 0 && marks.every((mark) => mark.done) ? "done" : "todo";
}

function baseChaptersOf(overview) {
  if (overview.toc.length > 0) {
    return overview.toc.map((chapter) => ({
      label: chapter.label,
      title: chapter.title,
      from: chapter.from,
      to: chapter.to,
      sections:
        chapter.sections.length === 0
          ? [{ label: chapter.label, title: chapter.title, from: chapter.from, to: chapter.to }]
          : chapter.sections.map((section) => ({
              label: section.label,
              title: section.title,
              from: section.from,
              to: section.to,
            })),
    }));
  }
  const chapters = [];
  for (const section of overview.sections) {
    const label = section.title.trim().split(/\s+/)[0] ?? section.title;
    const base = { label, title: section.title, from: section.from, to: section.to };
    const chapter = chapters.find((item) => item.label === label);
    if (chapter === undefined) {
      chapters.push({ label, title: "", from: section.from, to: section.to, sections: [base] });
    } else {
      chapter.sections.push(base);
      chapter.from = Math.min(chapter.from, section.from);
      chapter.to = Math.max(chapter.to, section.to);
    }
  }
  return chapters;
}

function marksFor(target, sources) {
  const seen = new Set();
  const marks = [];
  for (const source of sources) {
    if (!overlaps(source, target)) continue;
    for (const lesson of source.lessons) {
      if (seen.has(lesson.id)) continue;
      seen.add(lesson.id);
      marks.push({ id: lesson.id, date: lesson.date, done: lesson.done });
    }
  }
  return marks.sort(byDateId);
}

function chapterAt(chapters, page) {
  return chapters.find((chapter) => page >= chapter.from && page <= chapter.to);
}

function attachedConcepts(target, book, concepts, chapters) {
  const out = [];
  for (const concept of concepts) {
    const ranges = concept.refs.filter((ref) => {
      if (ref.book !== book) return false;
      const from = chapterAt(chapters, ref.from);
      const to = chapterAt(chapters, ref.to);
      if (from === undefined || to === undefined || from !== to) return false;
      return overlaps(ref, target);
    });
    if (ranges.length > 0) out.push(concept);
  }
  return out;
}

function firstFrontmatter(concepts, texts, key) {
  for (const concept of concepts) {
    const value = frontmatterField(texts.get(concept.path) ?? "", key);
    if (value !== null && value.trim() !== "") return value.trim();
  }
  return null;
}

function planOf(titleZh) {
  if (titleZh === null) return [];
  return titleZh
    .split(/[与和、]/)
    .map((part) => part.trim())
    .filter((part) => part !== "");
}

function stripPendingPrefix(text) {
  return text
    .replace(/^\s*[-*]\s+/, "")
    .replace(/^(?:仍待验证|未验证)[：:]\s*/, "")
    .trim();
}

function pendingOf(recordLines, title, terms) {
  const needles = [title, ...terms.map((term) => term.term)].filter((needle) => needle !== "");
  const out = [];
  for (const line of recordLines) {
    if (!/未验证|仍待验证/.test(line)) continue;
    for (const part of line.split("；")) {
      const text = stripPendingPrefix(part);
      if (text === "" || !needles.some((needle) => text.includes(needle))) continue;
      out.push(text);
      if (out.length === 3) return out;
    }
  }
  return out;
}

function bodyOf(text) {
  const lines = text.split("\n");
  if (lines[0]?.trim() !== "---") return text;
  const end = lines.indexOf("---", 1);
  return end === -1 ? text : lines.slice(end + 1).join("\n");
}

function depsOf(text, root, subject, self) {
  const prefix = `knowledge/concepts/${subject}/`;
  const seen = new Set([self]);
  const out = [];
  for (const match of bodyOf(text).matchAll(/\[\[([^\]|#]+)/g)) {
    const target = match[1].trim();
    if (!target.startsWith(prefix)) continue;
    const file = resolve(join(root, "wiki", target.endsWith(".md") ? target : `${target}.md`));
    if (seen.has(file)) continue;
    seen.add(file);
    out.push(file);
  }
  return out;
}

async function cardsOf(root, subject, path) {
  const file = join(root, "wiki", "knowledge", "flashcards", subject, `${basename(path, ".md")}.md`);
  const text = await readFile(file, "utf8").catch(() => null);
  if (text === null) return 0;
  return text.split("\n").filter((line) => line.trim() === "START").length;
}

async function learnedGroups(root, subject, concepts) {
  const coursesDir = join(root, "wiki", "courses");
  if (!existsSync(coursesDir)) return new Map();
  const stored = await collectTerms(root);
  const dir = join(root, "wiki", "knowledge", "concepts", subject);
  return assignGroups(stored, new Set(concepts.map((concept) => concept.path)), dir);
}

async function recordLinesOf(root, slug) {
  const file = join(root, "wiki", "courses", `${slug}.md`);
  if (await linkedEntry(await vaultRealpath(root), file)) return [];
  const text = await readFile(file, "utf8").catch(() => null);
  if (text === null) return [];
  return sectionLines(text.split("\n"), "## Learning Record");
}

async function conceptNodes(concepts, texts, groups, recordLines, book, root, subject) {
  const nodes = {};
  for (const concept of concepts) {
    const text = texts.get(concept.path) ?? "";
    const entries = entriesOf(text, concept.path);
    const terms = entries
      .filter((entry) => entry.kind === "term")
      .map((entry) => ({ term: entry.term, en: entry.en }));
    const group = groups.get(concept.path);
    const ranges = concept.refs.filter((ref) => ref.book === book);
    nodes[concept.path] = {
      title: concept.title,
      definition: entries[0].definition,
      pages: ranges.length === 0 ? null : pagesLabelOf(ranges),
      learned: group === undefined ? null : { lesson: group.lesson, date: group.date },
      terms,
      cards: await cardsOf(root, subject, concept.path),
      pending: pendingOf(recordLines, concept.title, terms),
      deps: depsOf(text, root, subject, concept.path),
    };
  }
  return nodes;
}

function chapterNodes(bases, sources, concepts, texts, book, today) {
  const chapters = bases.map((chapter) => ({
    ...chapter,
    sections: chapter.sections.map((section) => ({ ...section, lessons: marksFor(section, sources) })),
  }));
  const sections = chapters.flatMap((chapter) => chapter.sections);
  return chapters.map((chapter) => {
    const chapterConcepts = chapter.sections.flatMap((section) =>
      attachedConcepts(section, book, concepts, chapters),
    );
    const built = chapter.sections.map((section) => {
      const attached = attachedConcepts(section, book, concepts, chapters);
      const state = markState(section.lessons, today);
      const titleZh = firstFrontmatter(attached, texts, "section");
      return {
        label: section.label,
        title: section.title,
        titleZh,
        state,
        lessons: section.lessons.map((mark) => ({ id: mark.id, date: mark.date, done: mark.done })),
        plan: state === "now" ? planOf(titleZh) : [],
        concepts: attached.map((concept) => concept.path),
      };
    });
    const marks = built.flatMap((section) => section.lessons);
    return {
      label: chapter.label,
      title: chapter.title,
      titleZh: firstFrontmatter(chapterConcepts, texts, "chapter"),
      state: markState(marks, today),
      sections: built,
    };
  });
}

async function structure(root, id, today) {
  const base = await outline(root, id, today);
  const course = base.courses.find((item) => item.book !== null) ?? null;
  const texts = new Map();
  for (const concept of base.concepts) {
    texts.set(concept.path, (await readFile(concept.path, "utf8").catch(() => null)) ?? "");
  }
  const recordLines = course === null ? [] : await recordLinesOf(root, course.slug);
  const groups = await learnedGroups(root, id, base.concepts);
  const concepts = await conceptNodes(base.concepts, texts, groups, recordLines, course?.book ?? null, root, id);
  const overview = course?.overview ?? null;
  const chapters =
    overview === null
      ? []
      : chapterNodes(
          baseChaptersOf(overview),
          overview.sections,
          base.concepts,
          texts,
          course.book,
          today,
        );
  let view = null;
  if (course !== null) {
    const text =
      (await readFile(join(root, "wiki", "courses", `${course.slug}.md`), "utf8").catch(() => null)) ?? "";
    let schedule = null;
    try {
      schedule = readSchedule(text);
    } catch {
      schedule = null;
    }
    const recordsDir = join(root, "wiki", "courses", course.slug, "records");
    view = lessonToday(schedule, completedIds(text, { recordsDir }), today, {
      partial: partialLessonIds(text, { recordsDir }),
    });
  }
  const current = view === null ? null : view.defaultLesson;
  return {
    subject: base.subject,
    course: course === null ? null : { slug: course.slug, title: course.title, book: course.book },
    today:
      current === null
        ? null
        : {
            lesson: current.id,
            date: current.date,
            content: current.content,
            plan: afterColon(current.content)?.items ?? [],
            done: current.done === true,
          },
    chapters,
    concepts,
  };
}

/** 主模块判定必须比真实路径，否则经符号链接调用时静默不执行（见 course-parse.mjs）。 */
function isMain() {
  try {
    return realpathSync(fileURLToPath(import.meta.url)) === realpathSync(process.argv[1] ?? "");
  } catch {
    return false;
  }
}

if (isMain()) {
  const [command, ...args] = process.argv.slice(2);
  const usage = "用法：node domain.mjs subjects <库根> [--json] | node domain.mjs glossary <库根> <科目id> [--json] | node domain.mjs outline <库根> <科目id> [--today YYYY-MM-DD] [--json] | node domain.mjs structure <库根> <科目id> [--today YYYY-MM-DD] [--json]";
  if (!command) fail(usage);
  const positional = [];
  let today = null;
  for (let i = 0; i < args.length; i += 1) {
    const arg = args[i];
    if (arg === "--json") continue;
    if (arg === "--today") {
      today = args[i + 1] ?? "";
      i += 1;
      continue;
    }
    if (arg.startsWith("--today=")) {
      today = arg.slice("--today=".length);
      continue;
    }
    if (arg.startsWith("--")) fail(`未知参数：${arg}`);
    positional.push(arg);
  }
  if (today !== null && !isValidDate(today)) fail(`--today 日期非法：${today}`);
  if (positional.length === 0) fail(`${command} 需要库根目录`);
  const root = resolve(positional[0]);
  if (!existsSync(root)) fail(`库根不存在：${root}`);
  const json = args.includes("--json");

  if (command === "subjects") {
    if (positional.length > 1) fail(`多余参数：${positional.slice(1).join(" ")}`);
    const rows = await subjects(root);
    if (json) {
      process.stdout.write(`${JSON.stringify(rows, null, 2)}\n`);
    } else {
      for (const row of rows) {
        process.stdout.write(
          `${row.title}（${row.id}）｜${row.pages} 页｜${row.terms} 词${row.hasSummary ? "｜有小结" : ""}\n`,
        );
      }
    }
  } else if (command === "glossary") {
    if (positional.length > 2) fail(`多余参数：${positional.slice(2).join(" ")}`);
    const id = positional[1] ?? "";
    if (!SUBJECT_ID_RE.test(id)) fail(`科目 id 非法：${id || "缺值"}`);
    const result = await glossary(root, id);
    if (json) {
      process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
    } else {
      process.stdout.write(`${result.title}（${id}）｜小结：${result.summary ? "有" : "无"}\n`);
      for (const group of result.groups) {
        process.stdout.write(`${group.date}｜${group.label}｜${group.terms.length} 词\n`);
      }
      process.stdout.write(`其他｜${result.other.length} 词\n`);
    }
  } else if (command === "outline") {
    if (positional.length > 2) fail(`多余参数：${positional.slice(2).join(" ")}`);
    const id = positional[1] ?? "";
    if (!SUBJECT_ID_RE.test(id)) fail(`科目 id 非法：${id || "缺值"}`);
    const result = await outline(root, id, today ?? localDate());
    if (json) {
      process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
    } else {
      process.stdout.write(`${result.subject.title}（${id}）｜${result.courses.length} 门课｜${result.concepts.length} 个概念\n`);
      for (const course of result.courses) {
        process.stdout.write(`${course.title}（${course.slug}）｜${course.lessons.length} 课\n`);
      }
    }
  } else if (command === "structure") {
    if (positional.length > 2) fail(`多余参数：${positional.slice(2).join(" ")}`);
    const id = positional[1] ?? "";
    if (!SUBJECT_ID_RE.test(id)) fail(`科目 id 非法：${id || "缺值"}`);
    const result = await structure(root, id, today ?? localDate());
    if (json) {
      process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
    } else {
      const lessons = result.chapters.reduce(
        (sum, chapter) => sum + chapter.sections.reduce((count, section) => count + section.lessons.length, 0),
        0,
      );
      process.stdout.write(
        `${result.subject.title}（${id}）｜${result.course === null ? "没有链书的课" : result.course.title}｜${result.chapters.length} 章｜${lessons} 课次｜${Object.keys(result.concepts).length} 个概念\n`,
      );
      for (const chapter of result.chapters) {
        process.stdout.write(
          `${chapter.label} ${chapter.titleZh ?? chapter.title}｜${chapter.state}｜${chapter.sections.length} 节\n`,
        );
      }
    }
  } else {
    fail(`未知命令：${command}`);
  }
}
