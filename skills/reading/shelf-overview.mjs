#!/usr/bin/env node
// 书房弹框的整本书进度表：一本书按页码的横轴（主课讲 / 课后读核心页 / 自读）
// 与逐节一行的明细（自读按「分段」出节、跟课读按「目录」出节）。只读，不写任何文件。
// 无第三方依赖。
//   node shelf-overview.mjs overview <vault> <slug> [--today YYYY-MM-DD] [--json]
// <vault> 为 Wiki 库根目录；书页在 <vault>/wiki/shelf/<slug>.md。
// 课次来自 wiki/courses/*.md 里链着 [[shelf/<slug>]] 的课程页排期表，日期按
// 「今天开课」用 shiftSchedule 投影；plannedDate 是课程页排期表上的原排日。
// 不带 --json 时输出人读文字：每节一行（标题 · 页码 · 课次 · 自读块数）。
import { readdir, readFile } from "node:fs/promises";
import { existsSync, realpathSync } from "node:fs";
import { basename, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  bookMode,
  bookPosition,
  bookShort,
  bookSlot,
  bookStatus,
  bookTarget,
  bookTitle,
  chunksOf,
  field,
  guidedRows,
  isPaced,
  loadBook,
  loadBooks,
  parseCoreRead,
  parseSegments,
  planRows,
  queueEnds,
  recordDate,
} from "./bookshelf.mjs";
import { parsePageList } from "./shelf-after.mjs";
import { bookAfterReads } from "./course-after-reads.mjs";
import { parseToc } from "./book-toc.mjs";
import { isArchived } from "../course/course-parse.mjs";
import {
  addDays,
  completedIds,
  isValidDate,
  readSchedule,
  shiftSchedule,
} from "../course/course-schedule.mjs";

function fail(message) {
  process.stderr.write(`shelf-overview: ${message}\n`);
  process.exit(1);
}

function localDate() {
  const now = new Date();
  const pad = (n) => String(n).padStart(2, "0");
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

function sectionRange(body, heading) {
  const start = body.findIndex((line) => line.trim() === heading);
  if (start === -1) return null;
  const rest = body.slice(start + 1);
  const end = rest.findIndex((line) => /^##\s/.test(line));
  return { start: start + 1, end: end === -1 ? body.length : start + 1 + end };
}

// 升序页码数组 → 连续段合并的 [{from, to}]；空数组 → []。
function pagesToRanges(pages) {
  const ranges = [];
  for (const page of [...new Set(pages)].sort((a, b) => a - b)) {
    const last = ranges[ranges.length - 1];
    if (last !== undefined && page === last.to + 1) last.to = page;
    else ranges.push({ from: page, to: page });
  }
  return ranges;
}

// ---- `## 不读` ----

const SKIP_RE = /^(.*?)\s*pp\.(\d+)(?:\s*[–-]\s*(\d+))?\s*(起)?\s*[（(](.*)[）)]\s*$/;

// `## 不读` 一节 → [{title, from, to, dest}]：每行按 ` · ` 拆，dest 去掉开头
// 「后续周期」；「pp.829 起」的 to 为 null，裸 `pp.<n>` 的 to = from。不匹配的项忽略。
function parseSkips(body) {
  const range = sectionRange(body, "## 不读");
  if (range === null) return [];
  const skips = [];
  for (const line of body.slice(range.start, range.end)) {
    for (const item of line.split("·")) {
      const match = item.trim().match(SKIP_RE);
      if (match === null) continue;
      skips.push({
        title: match[1].trim(),
        from: Number(match[2]),
        to: match[4] !== undefined ? null : Number(match[3] ?? match[2]),
        dest: match[5].replace(/^后续周期\s*/, ""),
      });
    }
  }
  return skips;
}

// ---- 节 / 课次的章节引用 ----

const SECTION_RE = /§(\d+)\.(\d+)(?:\s*[–-]\s*(?:(\d+)\.)?(\d+))?/g;
const CHAPTER_RE = /Ch(\d+)/g;

// 一段文本里的章节引用 → { chapters: Set<章号>, sections: Set<"章.节"> }：
// `§1.1–1.4` 展开成 1.1…1.4；只写 `ChN`（后面不跟 §）的是章标记，挂上整章。
function refsOf(text) {
  const refs = { chapters: new Set(), sections: new Set() };
  for (const match of text.matchAll(SECTION_RE)) {
    const chap = Number(match[1]);
    const from = Number(match[2]);
    const endChap = match[3] === undefined ? chap : Number(match[3]);
    const to = match[4] === undefined ? from : Number(match[4]);
    if (endChap === chap) {
      for (let s = from; s <= to; s += 1) refs.sections.add(`${chap}.${s}`);
      if (to < from) refs.sections.add(`${chap}.${from}`);
    } else {
      // 跨章的 § 范围没法展开（不知道各章几节）：挂上起止两节。
      refs.sections.add(`${chap}.${from}`);
      refs.sections.add(`${endChap}.${to}`);
    }
  }
  for (const match of text.matchAll(CHAPTER_RE)) {
    if (text.slice(match.index + match[0].length).trimStart().startsWith("§")) continue;
    refs.chapters.add(Number(match[1]));
  }
  return refs;
}

// 两个 refs 是否有交集：同一「章.节」，或一边的章标记覆盖另一边同章的引用。
function refsOverlap(a, b) {
  for (const section of a.sections) if (b.sections.has(section)) return true;
  for (const chap of a.chapters) {
    if (b.chapters.has(chap)) return true;
    for (const section of b.sections) if (section.startsWith(`${chap}.`)) return true;
  }
  for (const chap of b.chapters) {
    for (const section of a.sections) if (section.startsWith(`${chap}.`)) return true;
  }
  return false;
}

// 材料文本 → 正读 / 略读两组 refs：整列都看（「；」只是普通分隔）；
// 「（…略读…）」括号里的引用算略读，其余（含不带「略读」的括号里的）算正读。
function materialRefs(material) {
  const text = material;
  const skimParts = [];
  const main = text.replace(/[（(][^（）()]*[）)]/g, (paren) => {
    if (!paren.includes("略读")) return paren;
    skimParts.push(paren);
    return " ";
  });
  return { main: refsOf(main), skim: refsOf(skimParts.join(" ")) };
}

function escapeRe(text) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

// 一门课程页的 kind:"new" 排期行：date 是「今天开课」的投影日（shiftSchedule），
// plannedDate 是课程页上的原排日，content 是排期表「内容」列。没有排期标记或标记
// 不完整返回 null（调用方跳过这门课）。
export function lessonsOfCourse(text, today, { recordsDir } = {}) {
  let schedule;
  try {
    schedule = readSchedule(text);
  } catch {
    return null;
  }
  if (schedule === null) return null;
  const done = completedIds(text, { recordsDir });
  const projected = shiftSchedule(
    schedule.rows,
    done,
    today,
    schedule.rest,
    schedule.days,
    schedule.end ?? null,
  ).rows;
  const plannedById = new Map(schedule.rows.map((row) => [row.id, row.date]));
  const lessons = [];
  for (const row of projected) {
    if (row.kind !== "new") continue;
    const material = (row.material === "—" ? row.content : row.material) ?? "";
    lessons.push({
      id: row.id,
      date: row.date,
      plannedDate: plannedById.get(row.id) ?? row.date,
      done: done.has(row.id),
      content: row.content ?? "",
      material,
    });
  }
  return lessons;
}

// 扫 wiki/courses/*.md 里链着 [[shelf/<slug>]] 的课程页 → 课次列表。
// 停用的课（`## Key Facts` 里有「- 状态：停用」）不算主课，正文里还链着书页也不列。
export async function courseLessons(vault, slug, today) {
  const dir = join(vault, "wiki", "courses");
  if (!existsSync(dir)) return [];
  const link = new RegExp(`\\[\\[shelf/${escapeRe(slug)}(?:\\||\\]\\])`);
  const lessons = [];
  for (const name of (await readdir(dir)).sort()) {
    if (!name.endsWith(".md") || name.startsWith(".")) continue;
    const text = await readFile(join(dir, name), "utf8");
    if (!link.test(text)) continue;
    if (isArchived(text)) continue;
    const rows = lessonsOfCourse(text, today, { recordsDir: join(dir, basename(name, ".md"), "records") });
    if (rows === null) continue;
    for (const row of rows) {
      lessons.push({
        course: basename(name, ".md"),
        id: row.id,
        date: row.date,
        plannedDate: row.plannedDate,
        done: row.done,
        refs: materialRefs(row.material),
      });
    }
  }
  return lessons;
}

// ---- 自读块 ----

// 分段 → 自读块，每块记下它来自第几段（section，从 1 起）。导读书一段一块；
// `pace: segments` 的自读书也一段一块（与 `bookshelf.mjs selfChunks` 一致）；
// 其余自读书按 chunksOf 逐段切（chunksOf 本来就是按分段顺序逐段切，这里按段单独调一次
// 只为记下段号）。相邻两节共用边界页时按段号归节，不按页码找。
function sectionChunks(segments, page) {
  const chunks = [];
  const oneEach = bookSlot(page) === "guided" || isPaced(page);
  segments.forEach((segment, i) => {
    const section = i + 1;
    const own = oneEach
      ? [{ from: segment.from, to: segment.to }]
      : chunksOf([segment]).map((chunk) => ({ from: chunk.from, to: chunk.to }));
    for (const chunk of own) {
      chunks.push({
        index: chunks.length + 1,
        title: segment.title,
        from: chunk.from,
        to: chunk.to,
        section,
      });
    }
  });
  return chunks;
}

// 一本书的全部自读块 → [{index, from, to, date, done}]；date 为 null 是没排上日期的
// （排队书没串出日期、暂停书的未读块）。已读块的日期取读书记录，没记录用排期给的。
async function selfReadBlocks(vault, slug, page, today) {
  const slot = bookSlot(page);
  const status = bookStatus(page);
  const position = bookPosition(page);
  const segments = parseSegments(page.body);
  // 导读的一段 = `## 分段` 里的一行，不按 10 页切。
  const chunks = sectionChunks(segments, page);
  if (slot === "guided" && status !== "paused") {
    return guidedRows(page, today).map((row, i) => ({
      index: row.index,
      from: row.from,
      to: row.to,
      section: i + 1,
      date: row.date,
      done: row.done,
    }));
  }
  const started = field(page, "started");
  const base = isValidDate(started) ? started : today;
  const nominal = (index) => addDays(base, index - 1);
  const readDate = (index, fallback) => recordDate(page.body, index) ?? fallback;
  if (status === "reading") {
    const rows = new Map(planRows(page, today).rows.map((row) => [row.index, row.date]));
    return chunks.map((chunk) => {
      const done = chunk.index <= position;
      const scheduled = rows.get(chunk.index) ?? null;
      return { ...chunk, date: done ? readDate(chunk.index, scheduled) : scheduled, done };
    });
  }
  if (status === "queued") {
    // 排队书没开始读：日期按 queueEnds 串接（end 往回倒块数 − 1 天），串不出来全 null。
    const end = queueEnds(await loadBooks(vault), today).get(slug);
    const start = end ? addDays(end, 1 - chunks.length) : null;
    return chunks.map((chunk) => {
      const done = chunk.index <= position;
      const chained = start === null ? null : addDays(start, chunk.index - 1);
      return { ...chunk, date: done ? readDate(chunk.index, chained) : chained, done };
    });
  }
  if (status === "done") {
    return chunks.map((chunk) => ({ ...chunk, date: readDate(chunk.index, nominal(chunk.index)), done: true }));
  }
  // paused：停在当前进度不再往后排——只有已读块有日期。
  return chunks.map((chunk) => {
    const done = chunk.index <= position;
    return { ...chunk, date: done ? readDate(chunk.index, nominal(chunk.index)) : null, done };
  });
}

// ---- 汇总 ----

// `## 目录` → 节：逐章逐节，节标题 = 章标签 + 节标签 + 节标题（空的段不带）；
// 章下没有节就把整章当一节。
function tocSections(toc) {
  const sections = [];
  const add = (title, row) => {
    sections.push({
      index: sections.length + 1,
      title,
      from: row.from,
      to: row.to,
      lessons: [],
      afterReads: [],
      blocks: { total: 0, read: 0, first: null, last: null, today: null },
    });
  };
  for (const chapter of toc) {
    if (chapter.sections.length === 0) {
      add([chapter.label, chapter.title].filter((part) => part !== "").join(" "), chapter);
      continue;
    }
    for (const section of chapter.sections) {
      const title = [chapter.label, section.label, section.title]
        .filter((part) => part !== "")
        .join(" ");
      add(title, section);
    }
  }
  return sections;
}

export async function overview(vault, slug, today) {
  const { page } = await loadBook(vault, slug);
  const toc = parseToc(page.body);
  const mode = bookMode(page);
  const byToc = mode === "course" && toc.length > 0;
  const status = bookStatus(page);
  const sections = byToc
    ? tocSections(toc)
    : parseSegments(page.body).map((segment, i) => ({
        index: i + 1,
        title: segment.title,
        from: segment.from,
        to: segment.to,
        lessons: [],
        afterReads: [],
        blocks: { total: 0, read: 0, first: null, last: null, today: null },
      }));
  const refsBySection = sections.map((section) => refsOf(section.title));
  const blockLists = sections.map(() => []);

  const blocks = mode === "course" ? [] : await selfReadBlocks(vault, slug, page, today);
  for (const block of blocks) {
    // 块跟着它来自的那一段走（共用边界页时不会落进前一节）；段号缺失才按页码找。
    const bySection = block.section === undefined ? -1 : block.section - 1;
    const at =
      bySection >= 0 && bySection < sections.length
        ? bySection
        : sections.findIndex((item) => block.from >= item.from && block.from <= item.to);
    if (at !== -1) blockLists[at].push(block);
  }
  // 未读且排在今天的块只在「在读」时出现（排队书还没开始读，不算今天在读）。
  const todayBlock =
    status === "reading" ? blocks.find((block) => !block.done && block.date === today) : undefined;
  sections.forEach((section, i) => {
    const list = blockLists[i];
    const here = list.find((block) => block === todayBlock);
    section.blocks = {
      total: list.length,
      read: list.filter((block) => block.done).length,
      first: list.length === 0 ? null : list[0].date,
      last: list.length === 0 ? null : list[list.length - 1].date,
      today: here === undefined ? null : { index: here.index, from: here.from, to: here.to },
    };
  });

  for (const lesson of await courseLessons(vault, slug, today)) {
    const entry = {
      course: lesson.course,
      id: lesson.id,
      date: lesson.date,
      plannedDate: lesson.plannedDate,
      done: lesson.done,
    };
    sections.forEach((section, i) => {
      if (refsOverlap(lesson.refs.main, refsBySection[i])) section.lessons.push({ ...entry, skim: false });
      else if (refsOverlap(lesson.refs.skim, refsBySection[i])) section.lessons.push({ ...entry, skim: true });
    });
  }
  for (const section of sections) {
    section.lessons.sort((a, b) =>
      a.date === b.date ? (a.id < b.id ? -1 : a.id > b.id ? 1 : 0) : a.date < b.date ? -1 : 1,
    );
  }

  const afterReads = await bookAfterReads(vault, slug);
  for (const entry of afterReads) {
    const ranges = pagesToRanges(parsePageList(entry.pages));
    const section =
      ranges.length === 0
        ? undefined
        : sections.find((item) => ranges[0].from >= item.from && ranges[0].from <= item.to);
    if (section === undefined) continue;
    section.afterReads.push({ ...entry, ranges });
  }
  for (const section of sections) section.afterReads.sort((a, b) => a.index - b.index);

  const coreRead = pagesToRanges([
    ...afterReads.filter((row) => row.done).flatMap((row) => parsePageList(row.pages)),
    ...parseCoreRead(page.body).flatMap((row) => parsePageList(row.pages)),
  ]);

  const axis = {
    from: sections.length === 0 ? 0 : sections[0].from,
    to: sections.length === 0 ? 0 : sections[sections.length - 1].to,
  };
  const chapters = [];
  if (byToc) {
    for (const chapter of toc) chapters.push({ label: chapter.label, page: chapter.from });
  } else {
    for (const section of sections) {
      const match = section.title.match(/^Ch(\d+)/);
      if (match === null) continue;
      const label = `Ch${match[1]}`;
      if (!chapters.some((chapter) => chapter.label === label)) {
        chapters.push({ label, page: section.from });
      }
    }
  }
  const unread = blocks.find((block) => !block.done);
  const target = bookTarget(page);
  const dated = target === null ? [] : blocks.filter((block) => block.date !== null && block.date <= target);
  return {
    slug,
    title: bookTitle(page, slug),
    short: bookShort(page, slug),
    slot: bookSlot(page),
    status,
    today,
    axis,
    chapters,
    nowPage: unread === undefined ? null : unread.from,
    target,
    targetPage: target === null ? null : dated.length === 0 ? axis.from : dated[dated.length - 1].to,
    coreRead,
    sections,
    skips: parseSkips(page.body),
    toc,
  };
}

// ---- CLI ----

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

function usage() {
  return [
    "书房：一本书的整本进度表（只读）",
    "",
    "用法：",
    "  node shelf-overview.mjs overview <vault> <slug> [--today YYYY-MM-DD] [--json]",
    "",
    "不带 --json 时每节一行：标题 · 页码 · 课次 · 自读块数。",
  ].join("\n");
}

function renderText(result) {
  const lines = [
    `${result.title}（${result.slug}，${result.status}）`,
    ...result.sections.map((section) => {
      const lessons =
        section.lessons
          .map((lesson) => `${lesson.id}${lesson.done ? "✓" : ""}${lesson.skim ? "（略读）" : ""}`)
          .join("、") || "—";
      return `${section.index}. ${section.title} · pp.${section.from}–${section.to} · ${lessons} · 自读 ${section.blocks.read}/${section.blocks.total} 段`;
    }),
  ];
  return lines.join("\n");
}

async function main() {
  const raw = process.argv.slice(2);
  if (raw.length === 0 || raw[0] === "--help" || raw[0] === "-h") {
    process.stdout.write(`${usage()}\n`);
    return;
  }
  const command = raw[0];
  if (command !== "overview") fail(`未知命令：${command}`);
  const { positional, options } = parseArgs(raw.slice(1));
  const vault = resolve(positional[0] ?? fail("overview 需要 vault 路径"));
  const slug = positional[1] ?? fail("overview 需要 slug");
  if (options.today !== undefined && !isValidDate(String(options.today))) {
    fail(`--today 日期非法：${options.today}`);
  }
  const today = options.today === undefined ? localDate() : String(options.today);
  const result = await overview(vault, slug, today);
  process.stdout.write(options.json ? `${JSON.stringify(result)}\n` : `${renderText(result)}\n`);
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
