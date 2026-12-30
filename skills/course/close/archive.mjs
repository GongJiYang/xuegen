// 收课归档（issue「收课提速」）：Learning Record 只留最新 keep 条，更早的整条原样挪进
// wiki/courses/<slug>/records/YYYY-MM.md，并在节首写「- 归档：…· 完成：…」行（脚本靠它判断完成）。
// 只改暂存目录；库里已有的 records 文件由调用方给的 addToStaging 复制进暂存（记 manifest.base）。
import { chmodSync, existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { blockText, isOwned, recordBlocks, RECORD_HEADING_RE } from "./rules.mjs";
import { doneValue, parseDoneIds } from "../done-ids.mjs";
import { scheduledLessonIds } from "../course-schedule.mjs";
import { fail } from "./fail.mjs";
import { cloneInto, sha256, WRITABLE_FILE } from "./durable.mjs";
import { loadManifest, saveManifest } from "./staging.mjs";

export const KEEP_RECORDS = 2;

const SECTION_RE = /^##\s+Learning Record\s*$/;
const HEADING_KEY_RE = /^###\s+(\d{4}-\d{2}-\d{2}-\d{2})/;

function doneIds(text, knownIds) {
  const ids = [];
  for (const block of recordBlocks(text, { whole: true })) {
    for (const line of block.body) {
      const value = doneValue(line);
      if (value === null) continue;
      for (const id of parseDoneIds(value, knownIds)) {
        if (!ids.includes(id)) ids.push(id);
      }
    }
  }
  return ids;
}

/** records 文件全文：暂存里有读暂存，否则读正式库，都没有当空。 */
function recordsText(staging, vault, rel) {
  const staged = join(staging, rel);
  if (existsSync(staged)) return readFileSync(staged, "utf8");
  const abs = join(vault, rel);
  return existsSync(abs) ? readFileSync(abs, "utf8") : "";
}

/**
 * 把早于最新 keep 条的记录块挪进按月归档并写好归档行。返回 { moved, months }：
 * moved 是挪走的块标题（去掉 ### ），months 是挪进过的 YYYY-MM（升序）。
 */
export function archiveRecords(staging, manifest, { keep = KEEP_RECORDS, addToStaging } = {}) {
  const slug = manifest.slug;
  const courseRel = `wiki/courses/${slug}.md`;
  const courseAbs = join(staging, courseRel);
  const text = readFileSync(courseAbs, "utf8");
  const knownIds = scheduledLessonIds(text);
  const allBlocks = recordBlocks(text);
  const records = allBlocks.filter((block) => RECORD_HEADING_RE.test(block.heading));
  const keyOf = (block) => HEADING_KEY_RE.exec(block.heading)[1];
  const newestFirst = [...records].sort((a, b) => (keyOf(a) < keyOf(b) ? 1 : keyOf(a) > keyOf(b) ? -1 : 0));
  const victims = new Set(newestFirst.slice(keep));
  if (victims.size === 0) return { moved: [], months: [] };
  const moving = records.filter((block) => victims.has(block)); // 页面原顺序

  // 要挪的块按页面原顺序、按标题日期的 YYYY-MM 分组，逐月写进 records 文件。
  const groups = new Map();
  for (const block of moving) {
    const month = keyOf(block).slice(0, 7);
    if (!groups.has(month)) groups.set(month, []);
    groups.get(month).push(block);
  }
  const title = /^#\s+(.+?)\s*$/m.exec(text)?.[1] ?? slug;
  for (const [month, blocks] of groups) {
    const rel = `wiki/courses/${slug}/records/${month}.md`;
    const abs = join(staging, rel);
    let out;
    if (existsSync(abs)) {
      out = readFileSync(abs, "utf8");
    } else if (existsSync(join(manifest.vault, rel))) {
      addToStaging(rel);
      out = readFileSync(abs, "utf8");
    } else {
      const [year, monthNum] = month.split("-");
      out = `# ${title} · ${year} 年 ${Number(monthNum)} 月收课记录\n\n> 由课程页 [[courses/${slug}]] 归档，原文不改。\n`;
    }
    if (!out.endsWith("\n")) out += "\n";
    if (!out.endsWith("\n\n")) out += "\n";
    for (const block of blocks) out += `${blockText(block)}\n\n`;
    mkdirSync(dirname(abs), { recursive: true });
    writeFileSync(abs, out);
  }

  // 课程页：Learning Record 一节切成「节首 + 逐块」，删掉挪走的块（含块尾空行）。
  const lines = text.split("\n");
  const secStart = lines.findIndex((line) => SECTION_RE.test(line.trim()));
  let secEnd = lines.length;
  for (let i = secStart + 1; i < lines.length; i += 1) {
    if (/^##\s/.test(lines[i])) {
      secEnd = i;
      break;
    }
  }
  const chunks = [{ heading: null, lines: [] }];
  for (let i = secStart + 1; i < secEnd; i += 1) {
    if (/^###\s/.test(lines[i])) chunks.push({ heading: lines[i].trim(), lines: [lines[i]] });
    else chunks[chunks.length - 1].lines.push(lines[i]);
  }
  const kept = [chunks[0]];
  for (let i = 1; i < chunks.length; i += 1) {
    if (!victims.has(allBlocks[i - 1])) kept.push(chunks[i]);
  }

  // 归档行：挪进过的月份 + 节首已有归档行的月份，每行收该月 records 全文的完成 id。
  // slug 只有小写字母/数字/连字符（stageInternal 校验），进正则安全。
  const linkSource = `\\[\\[courses/${slug}/records/(\\d{4}-\\d{2})\\]\\]`;
  const linkedMonths = (line) => {
    const trimmed = line.trim();
    if (!trimmed.startsWith("- 归档：")) return [];
    return [...trimmed.matchAll(new RegExp(linkSource, "g"))].map((match) => match[1]);
  };
  const months = new Set(groups.keys());
  const oldLines = [];
  for (const line of chunks[0].lines) {
    const linked = linkedMonths(line);
    if (linked.length === 0) continue;
    for (const month of linked) months.add(month);
    oldLines.push({ line: line.trim(), months: linked });
  }
  const monthIds = new Map();
  for (const month of [...months].sort()) {
    const rel = `wiki/courses/${slug}/records/${month}.md`;
    monthIds.set(month, doneIds(recordsText(staging, manifest.vault, rel), knownIds));
  }
  const idsInFiles = new Set([...monthIds.values()].flat());
  for (const old of oldLines) {
    const done = /^\s*-\s*归档：.*·\s*完成[:：]\s*(.+)$/.exec(old.line);
    if (!done) continue;
    const target = monthIds.get(old.months[old.months.length - 1]);
    for (const id of parseDoneIds(done[1], knownIds)) {
      if (idsInFiles.has(id) || target.includes(id)) continue;
      target.push(id);
    }
  }
  const archiveLines = [...months].sort().map((month) => {
    const ids = monthIds.get(month);
    const [year, monthNum] = month.split("-");
    return `- 归档：${year} 年 ${Number(monthNum)} 月的收课记录见 [[courses/${slug}/records/${month}]] · 完成：${ids.join("、")}`;
  });
  const others = chunks[0].lines.filter((line) => linkedMonths(line).length === 0);
  let start = 0;
  while (start < others.length && others[start].trim() === "") start += 1;
  let end = others.length;
  while (end > start && others[end - 1].trim() === "") end -= 1;
  const preamble = ["", ...archiveLines, "", ...others.slice(start, end)];
  if (end > start) preamble.push("");
  const body = [...preamble, ...kept.slice(1).flatMap((chunk) => chunk.lines)];
  writeFileSync(courseAbs, [...lines.slice(0, secStart + 1), ...body, ...lines.slice(secEnd)].join("\n"));
  return { moved: moving.map((block) => block.heading.replace(/^###\s+/, "")), months: [...groups.keys()].sort() };
}

export function addInternal(staging, manifest, rel) {
  if (!isOwned(rel, manifest.slug, manifest.subject, manifest.kind ?? "close", manifest.book ?? null)) {
    fail(`这个路径不属于本课：${rel}`);
  }
  const src = join(manifest.vault, rel);
  if (!existsSync(src) || !statSync(src).isFile()) fail(`库里没有这个文件：${rel}`);
  if (Object.prototype.hasOwnProperty.call(manifest.base, rel)) fail(`已在暂存清单里：${rel}`);
  cloneInto(src, join(staging, rel));
  chmodSync(join(staging, rel), WRITABLE_FILE);
  manifest.base[rel] = sha256(src);
  saveManifest(staging, manifest);
}

export function archiveStaging(staging, keep) {
  const manifest = loadManifest(staging);
  if ((manifest.kind ?? "close") !== "close") fail("archive 只用于收课暂存");
  const out = archiveRecords(staging, manifest, {
    keep,
    addToStaging: (rel) => addInternal(staging, manifest, rel),
  });
  saveManifest(staging, manifest);
  return out;
}
