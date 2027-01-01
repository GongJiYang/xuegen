import { createHash, randomBytes } from "node:crypto";
import { chmod, lstat, mkdir, readFile, readdir, realpath, rename, stat, unlink, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { basename, dirname, join, resolve, sep } from "node:path";
import { jjCommit } from "../course/close/jj.mjs";

const SUBJECT_ID_RE = /^[a-z0-9][a-z0-9-]*$/;
const BAD_TITLE_RE = /[\[\]|]/;
const ANY_SUBJECT_LINK_SOURCE = String.raw`\[\[subjects\/([^\]|\\]+)(?:\\?\|([^\]]+))?\]\]`;
const COURSE_LINK_SOURCE = String.raw`\[\[courses\/([^\]|\\]+)(?:\\?\|([^\]]+))?\]\]`;
const CYCLE_LINK_SOURCE = String.raw`\[\[cycles\/([^\]|\\]+)(?:\\?\|([^\]]+))?\]\]`;

function escapeRegExp(text) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function normalizeTitle(raw) {
  return String(raw ?? "").replace(/\s+/g, " ").trim();
}

function titleKey(title) {
  return title.replace(/\s+/g, "").toLowerCase();
}

function withinDir(child, parent) {
  return child === parent || child.startsWith(`${parent}${sep}`);
}

function sha256Of(buffer) {
  return createHash("sha256").update(buffer).digest("hex");
}

function visibleChars(text) {
  if (typeof Intl.Segmenter === "function") {
    return [...new Intl.Segmenter("zh", { granularity: "grapheme" }).segment(text)].map((item) => item.segment);
  }
  return [...text];
}

function firstDelimiterIndex(text) {
  let best = -1;
  for (const token of [" ", "与", "和", "及", "（", "(", "："]) {
    const at = text.indexOf(token);
    if (at >= 0 && (best < 0 || at < best)) best = at;
  }
  return best;
}

function shortHeadAllowed(head) {
  const chars = visibleChars(head);
  if (chars.length < 1) return false;
  if (/[\u3400-\u9fff]/u.test(head)) return chars.length <= 12;
  return head.split(/\s+/).filter(Boolean).length <= 12;
}

export function deriveSubjectShort(oldTitle, oldShort, newTitle, explicitShort = null) {
  if (explicitShort !== null && explicitShort !== undefined) return normalizeTitle(explicitShort);
  if (oldShort === oldTitle) return newTitle;
  if (newTitle.includes(oldShort)) return oldShort;
  const compact = newTitle.replace(/\s+/g, "");
  if (visibleChars(compact).length <= 6) return newTitle;
  const cut = firstDelimiterIndex(newTitle);
  if (cut > 0) {
    const head = newTitle.slice(0, cut).trim();
    if (shortHeadAllowed(head)) return head;
  }
  return visibleChars(compact).slice(0, 4).join("");
}

function lineParts(text) {
  const parts = text.split(/(?<=\n)/);
  const out = [];
  for (const part of parts) {
    if (part === "") continue;
    const match = /^(.*?)(\r?\n)?$/.exec(part);
    out.push({ content: match[1] ?? part, eol: match[2] ?? "" });
  }
  return out;
}

function mapLines(text, fn) {
  let changed = false;
  const lines = lineParts(text).map((line) => {
    const next = fn(line.content);
    if (next !== line.content) changed = true;
    return `${next}${line.eol}`;
  });
  return changed ? lines.join("") : text;
}

function setLinkAlias(whole, newAlias) {
  const pipeAt = whole.indexOf("|");
  if (pipeAt < 0) return `[[${whole.slice(2, -2)}|${newAlias}]]`;
  const aliasPart = whole.slice(pipeAt + 1, -2);
  const ws = /^(\s*)(.*?)(\s*)$/s.exec(aliasPart);
  if (!ws) return whole;
  return `${whole.slice(0, pipeAt + 1)}${ws[1]}${newAlias}${ws[3]}]]`;
}

function subjectLinkSourceOf(id) {
  return String.raw`\[\[subjects\/(${escapeRegExp(id)})(?:\\?\|([^\]]+))?\]\]`;
}

function transformLinkAlias(line, source, replacer) {
  const re = new RegExp(source, "g");
  return line.replace(re, (whole, target, aliasRaw) => {
    if (aliasRaw === undefined) return whole;
    const ws = /^(\s*)(.*?)(\s*)$/s.exec(aliasRaw);
    const alias = ws ? ws[2] : aliasRaw.trim();
    const nextAlias = replacer(target.trim(), alias);
    if (nextAlias === null || nextAlias === undefined || nextAlias === alias) return whole;
    return setLinkAlias(whole, nextAlias);
  });
}

function splitTrailingParen(trimmed) {
  const match = /^(.*?)(\s*(?:（[^（）]*）|\([^()]*\)))?$/s.exec(trimmed);
  return { base: (match[1] ?? trimmed).trim(), suffix: match[2] ?? "" };
}

function replaceItem(item, oldTitle, newTitle) {
  const ws = /^(\s*)(.*?)(\s*)$/s.exec(item);
  if (!ws) return item;
  const inner = ws[2];
  if (inner === oldTitle) return `${ws[1]}${newTitle}${ws[3]}`;
  const { base, suffix } = splitTrailingParen(inner);
  if (base !== oldTitle) return item;
  return `${ws[1]}${newTitle}${suffix}${ws[3]}`;
}

function replaceItems(text, separator, oldTitle, newTitle) {
  const pieces = text.split(new RegExp(`(${escapeRegExp(separator)})`));
  let changed = false;
  const next = pieces.map((piece, index) => {
    if (index % 2 === 1) return piece;
    const replaced = replaceItem(piece, oldTitle, newTitle);
    if (replaced !== piece) changed = true;
    return replaced;
  });
  return changed ? next.join("") : text;
}

function transformTitleChunk(chunk, oldTitle, newTitle) {
  const pieces = chunk.split(/(\+)/);
  let changed = false;
  const next = pieces.map((piece, index) => {
    if (index % 2 === 1) return piece;
    if (/^\s*C\d+\s*$/.test(piece)) return piece;
    const replaced = replaceItem(piece, oldTitle, newTitle);
    if (replaced !== piece) changed = true;
    return replaced;
  });
  return changed ? next.join("") : chunk;
}

function transformTitleByDot(text, oldTitle, newTitle) {
  const pieces = text.split(/( · )/);
  let changed = false;
  const next = pieces.map((piece, index) => {
    if (index % 2 === 1) return piece;
    const replaced = transformTitleChunk(piece, oldTitle, newTitle);
    if (replaced !== piece) changed = true;
    return replaced;
  });
  return changed ? next.join("") : text;
}

function transformOutsideLinks(line, transform) {
  const pieces = line.split(/(\[\[[^\]]*\]\])/);
  let changed = false;
  const next = pieces.map((piece, index) => {
    if (index % 2 === 1) return piece;
    const replaced = transform(piece);
    if (replaced !== piece) changed = true;
    return replaced;
  });
  return changed ? next.join("") : line;
}

function transformIndexSegments(text, oldTitle, newTitle, splitPlus) {
  const pieces = text.split(/( · | - )/);
  let changed = false;
  const next = pieces.map((piece, index) => {
    if (index % 2 === 1) return piece;
    const replaced = splitPlus ? transformTitleChunk(piece, oldTitle, newTitle) : replaceItem(piece, oldTitle, newTitle);
    if (replaced !== piece) changed = true;
    return replaced;
  });
  return changed ? next.join("") : text;
}

function transformCycleHeading(line, oldTitle, newTitle) {
  const match = /^(\s*#\s+)(.*?)(\s*)$/s.exec(line);
  if (!match) return line;
  const next = transformTitleByDot(match[2], oldTitle, newTitle);
  return next === match[2] ? line : `${match[1]}${next}${match[3]}`;
}

function transformTableCells(line, indexes, transform) {
  const first = line.indexOf("|");
  const last = line.lastIndexOf("|");
  if (first < 0 || last <= first) return line;
  const prefix = line.slice(0, first);
  const core = line.slice(first, last + 1);
  const suffix = line.slice(last + 1);
  const parts = core.split(/(?<!\\)\|/);
  let changed = false;
  for (const cellIndex of indexes) {
    const partAt = cellIndex + 1;
    if (partAt <= 0 || partAt >= parts.length - 1) continue;
    const next = transform(parts[partAt]);
    if (next !== parts[partAt]) {
      parts[partAt] = next;
      changed = true;
    }
  }
  return changed ? `${prefix}${parts.join("|")}${suffix}` : line;
}

function parseTableLineCells(line) {
  const first = line.indexOf("|");
  const last = line.lastIndexOf("|");
  if (first < 0 || last <= first) return null;
  const core = line.slice(first, last + 1);
  const parts = core.split(/(?<!\\)\|/);
  return { prefix: line.slice(0, first), suffix: line.slice(last + 1), parts };
}

function transformSubjectPageTitle(text, newTitle) {
  let done = false;
  return mapLines(text, (line) => {
    if (done || !/^\s*#\s+/.test(line)) return line;
    done = true;
    const match = /^(\s*#\s+)(.*?)(\s*)$/s.exec(line);
    if (!match) return line;
    return `${match[1]}${newTitle}${match[3]}`;
  });
}

function transformSubjectBoard(text, rel, id, oldTitle, newTitle) {
  const isSubjectsBoard = rel === "wiki/subjects.md";
  const subjectLinkSource = subjectLinkSourceOf(id);
  const hasSubjectLink = (line) => new RegExp(subjectLinkSource).test(line);
  const hasCycleLink = (line) => new RegExp(CYCLE_LINK_SOURCE).test(line);
  let inCurrent = false;
  let tableCols = null;
  return mapLines(text, (line) => {
    if (/^\s*##\s+当前周期\s*$/.test(line)) {
      inCurrent = true;
      tableCols = null;
      return line;
    }
    if (/^\s*##\s+/.test(line)) {
      inCurrent = false;
      tableCols = null;
      return line;
    }
    if (isSubjectsBoard && /^\s*\|/.test(line)) {
      const parsed = parseTableLineCells(line);
      if (parsed !== null) {
        const texts = parsed.parts.slice(1, -1).map((part) => part.trim());
        if (texts.includes("主项")) {
          tableCols = {
            main: texts.indexOf("主项"),
            aux: texts.findIndex((text) => text.startsWith("\u8f85\u52a9")),
          };
          return line;
        }
        if (texts.every((text) => text === "" || /^-+$/.test(text))) return line;
        if (texts[0] !== undefined && /\[\[cycles\//.test(texts[0])) {
          const cols = tableCols ?? (texts.length === 3 ? { main: 1, aux: 2 } : texts.length >= 6 ? { main: 3, aux: 4 } : null);
          if (cols !== null) {
            const indexes = [cols.main, cols.aux].filter((col) => col >= 0);
            return transformTableCells(line, indexes, (cell) => replaceItems(cell, "、", oldTitle, newTitle));
          }
        }
      }
    }
    const isCurrentCycle = isSubjectsBoard && inCurrent && /^\s*-\s*C\d+\s*·\s*/.test(line);
    if (!hasSubjectLink(line) && !hasCycleLink(line) && !isCurrentCycle) return line;
    let next = line;
    if (hasSubjectLink(line)) {
      next = transformLinkAlias(next, subjectLinkSource, (_target, alias) => (alias === oldTitle ? newTitle : null));
    }
    if (hasCycleLink(line)) {
      next = transformLinkAlias(next, CYCLE_LINK_SOURCE, (_target, alias) => transformTitleByDot(alias, oldTitle, newTitle));
    }
    if (hasSubjectLink(line) || hasCycleLink(line)) {
      const splitPlus = hasCycleLink(line);
      next = transformOutsideLinks(next, (piece) => transformIndexSegments(piece, oldTitle, newTitle, splitPlus));
    } else if (isCurrentCycle) {
      const prefix = /^(\s*-\s*)(.*)$/s.exec(next);
      if (prefix) {
        const body = transformTitleByDot(prefix[2], oldTitle, newTitle);
        if (body !== prefix[2]) next = `${prefix[1]}${body}`;
      }
    }
    return next;
  });
}

function transformRoute(text, oldTitle, newTitle) {
  let section = "";
  return mapLines(text, (line) => {
    const h2 = /^\s*##\s+(.+?)\s*$/.exec(line);
    if (h2) {
      section = h2[1];
      return line;
    }
    if (section === "Log" || section === "日志") return line;
    if (section === "Cycles") {
      const parsed = parseTableLineCells(line);
      if (parsed === null) return line;
      const indexes = [3, 4].filter((cellIndex) => cellIndex + 1 > 0 && cellIndex + 1 < parsed.parts.length - 1);
      return transformTableCells(line, indexes, (cell) => replaceItems(cell, "、", oldTitle, newTitle));
    }
    if (section === "分层") {
      const colon = line.indexOf("：");
      if (colon < 0 || !/^\s*-\s*/.test(line)) return line;
      const right = line.slice(colon + 1);
      const next = replaceItems(right, "、", oldTitle, newTitle);
      return next === right ? line : `${line.slice(0, colon + 1)}${next}`;
    }
    if (section === "资料") {
      return transformTableCells(line, [0], (cell) => replaceItem(cell, oldTitle, newTitle));
    }
    return line;
  });
}

function cycleTemplateRange(lines) {
  const start = lines.findIndex((line) => /^##\s+Weekly Template\s*$/.test(line.content));
  if (start === -1) return null;
  let end = lines.length;
  for (let index = start + 1; index < lines.length; index += 1) {
    if (/^##\s/.test(lines[index].content)) {
      end = index;
      break;
    }
  }
  return { start, end };
}

function parseCycleId(text) {
  const match = /^cycle:\s*(\S+)\s*$/m.exec(text);
  return match ? match[1] : null;
}

function otherTemplateShorts(text, id) {
  const lines = lineParts(text);
  const range = cycleTemplateRange(lines);
  if (range === null) return new Set();
  const set = new Set();
  for (const line of lines.slice(range.start + 1, range.end)) {
    for (const match of line.content.matchAll(new RegExp(ANY_SUBJECT_LINK_SOURCE, "g"))) {
      const target = match[1].trim();
      if (target === id) continue;
      set.add((match[2] ?? match[1]).trim());
    }
  }
  return set;
}

function cycleOldShort(text, id) {
  const lines = lineParts(text);
  const range = cycleTemplateRange(lines);
  if (range === null) return null;
  for (const line of lines.slice(range.start + 1, range.end)) {
    for (const match of line.content.matchAll(new RegExp(ANY_SUBJECT_LINK_SOURCE, "g"))) {
      if (match[1].trim() !== id) continue;
      if (match[2] === undefined) continue;
      return match[2].trim();
    }
  }
  return null;
}

function cycleShortPair(text, id, newTitle, shortForCycle, collide = true) {
  const oldShort = cycleOldShort(text, id);
  if (oldShort === null) return { oldShort: null, afterShort: null };
  const others = otherTemplateShorts(text, id);
  let computed = shortForCycle(oldShort);
  if (collide && others.has(computed)) computed = newTitle;
  return { oldShort, afterShort: computed };
}

function transformCycle(text, id, oldTitle, newTitle, shortForCycle, collide = true) {
  const lines = lineParts(text);
  const range = cycleTemplateRange(lines);
  const pair = cycleShortPair(text, id, newTitle, shortForCycle, collide);
  const h1At = lines.findIndex((item) => /^\s*#\s+/.test(item.content));
  const replaced = lines.map((line, index) => {
    let content = line.content;
    if (index === h1At) content = transformCycleHeading(content, oldTitle, newTitle);
    if (range !== null && index > range.start && index < range.end && pair.afterShort !== null) {
      content = transformLinkAlias(content, subjectLinkSourceOf(id), () => pair.afterShort);
    }
    return `${content}${line.eol}`;
  });
  return { text: replaced.join(""), oldShort: pair.oldShort, afterShort: pair.afterShort };
}

function transformCourseAliases(text, file, courseSlugs, mode) {
  const lines = lineParts(text);
  const occurrence = new Map();
  const changedEntries = [];
  let changed = false;
  const out = lines.map((line) => {
    let last = 0;
    let rebuilt = "";
    let touchedLine = false;
    for (const match of line.content.matchAll(new RegExp(COURSE_LINK_SOURCE, "g"))) {
      const whole = match[0];
      const start = match.index ?? 0;
      const target = match[1].trim();
      const aliasRaw = match[2];
      let replacement = whole;
      if (courseSlugs.has(target)) {
        const count = (occurrence.get(target) ?? 0) + 1;
        occurrence.set(target, count);
        if (aliasRaw !== undefined) {
          const ws = /^(\s*)(.*?)(\s*)$/s.exec(aliasRaw);
          const alias = ws ? ws[2] : aliasRaw.trim();
          if (mode.restore) {
            const entry = mode.entries.find((item) => item.course === target && item.occurrence === count);
            if (entry !== undefined && alias === entry.to) {
              replacement = setLinkAlias(whole, entry.from);
              if (replacement !== whole) {
                changed = true;
                touchedLine = true;
                changedEntries.push({ file, course: target, from: entry.to, to: entry.from, occurrence: count });
              }
            }
          } else {
            const nextAlias = mode.aliasMap.get(alias);
            if (nextAlias !== undefined && nextAlias !== alias) {
              replacement = setLinkAlias(whole, nextAlias);
              changed = true;
              touchedLine = true;
              changedEntries.push({ file, course: target, from: alias, to: nextAlias, occurrence: count });
            }
          }
        }
      }
      rebuilt += line.content.slice(last, start) + replacement;
      last = start + whole.length;
    }
    if (!touchedLine) return line.content;
    rebuilt += line.content.slice(last);
    return rebuilt;
  });
  return {
    text: changed ? out.map((content, index) => `${content}${lines[index].eol}`).join("") : text,
    entries: changedEntries,
  };
}

function courseSlugsOf(text) {
  const slugs = new Set();
  for (const match of text.matchAll(new RegExp(COURSE_LINK_SOURCE, "g"))) {
    const slug = match[1].trim();
    if (slug !== "") slugs.add(slug);
  }
  return slugs;
}

async function vaultReal(root) {
  return realpath(root).catch(() => resolve(root));
}

async function checkDir(rootReal, dir, label) {
  let info;
  try {
    info = await lstat(dir);
  } catch (error) {
    if (error && error.code === "ENOENT") return false;
    throw error;
  }
  if (info.isSymbolicLink()) throw new Error(`${label}是符号链接，拒绝写入：${dir}`);
  if (!info.isDirectory()) throw new Error(`${label}不是目录：${dir}`);
  const real = await realpath(dir);
  if (!withinDir(real, rootReal)) throw new Error(`${label}指向库外，拒绝写入：${dir}`);
  return true;
}

async function checkFileTarget(rootReal, file, label) {
  let info;
  try {
    info = await lstat(file);
  } catch (error) {
    if (error && error.code === "ENOENT") return false;
    throw error;
  }
  if (info.isSymbolicLink()) throw new Error(`${label}是符号链接，拒绝写入：${file}`);
  if (!info.isFile()) throw new Error(`${label}不是文件：${file}`);
  const real = await realpath(file);
  if (!withinDir(real, rootReal)) throw new Error(`${label}指向库外，拒绝写入：${file}`);
  return true;
}

async function readIfExists(file) {
  try {
    return await readFile(file);
  } catch (error) {
    if (error && error.code === "ENOENT") return null;
    throw error;
  }
}

function extractSubjectTitle(text, id) {
  for (const line of text.split("\n")) {
    const match = /^\s*#\s+(.+?)\s*\r?$/.exec(line);
    if (match) return match[1].trim();
  }
  return id;
}

function routeNamesOf(text) {
  const names = [];
  let section = "";
  for (const line of text.split(/\r?\n/)) {
    const h2 = /^##\s+(.+?)\s*$/.exec(line);
    if (h2) {
      section = h2[1];
      continue;
    }
    if (section === "Cycles") {
      const parsed = parseTableLineCells(line);
      if (parsed === null) continue;
      for (const cellIndex of [3, 4]) {
        const at = cellIndex + 1;
        if (at <= 0 || at >= parsed.parts.length - 1) continue;
        const cell = parsed.parts[at].trim();
        if (cell === "" || cell === "—") continue;
        for (const item of cell.split("、")) {
          const name = splitTrailingParen(item.trim()).base;
          if (name !== "" && name !== "—") names.push(name);
        }
      }
    } else if (section === "分层") {
      const colon = line.indexOf("：");
      if (colon < 0 || !/^\s*-\s*/.test(line)) continue;
      for (const item of line.slice(colon + 1).split("、")) {
        const name = splitTrailingParen(item.trim()).base;
        if (name !== "") names.push(name);
      }
    } else if (section === "资料") {
      const parsed = parseTableLineCells(line);
      if (parsed === null) continue;
      const cell = (parsed.parts[1] ?? "").trim();
      if (cell === "" || cell === "科目") continue;
      names.push(cell);
    }
  }
  return names;
}

async function loadSubjectFiles(subjectsDir) {
  let names;
  try {
    names = await readdir(subjectsDir);
  } catch {
    return [];
  }
  const out = [];
  for (const name of names.filter((item) => item.endsWith(".md")).sort()) {
    const file = join(subjectsDir, name);
    let info;
    try {
      info = await lstat(file);
    } catch {
      continue;
    }
    if (!info.isFile() || info.isSymbolicLink()) continue;
    const buffer = await readFile(file);
    const text = buffer.toString("utf8");
    const id = basename(name, ".md");
    out.push({ id, rel: `wiki/subjects/${name}`, abs: file, buffer, text, title: extractSubjectTitle(text, id) });
  }
  return out;
}


function splitLinesWithEol(text) {
  const out = [];
  let start = 0;
  for (let i = 0; i < text.length; i += 1) {
    if (text[i] !== "\n") continue;
    const raw = text.slice(start, i);
    const hasCr = raw.endsWith("\r");
    out.push({ content: hasCr ? raw.slice(0, -1) : raw, eol: hasCr ? "\r\n" : "\n" });
    start = i + 1;
  }
  if (start < text.length) out.push({ content: text.slice(start), eol: "" });
  return out;
}

function joinLinesWithEol(lines) {
  return lines.map((line) => `${line.content}${line.eol}`).join("");
}

function parseInlineList(raw) {
  return raw.replace(/^\[|\]$/g, "").split(",").map((item) => item.trim()).filter(Boolean);
}

function readFormerState(text) {
  const lines = splitLinesWithEol(text);
  if (lines.length === 0 || lines[0].content.trim() !== "---") {
    return { lines, hadFrontmatter: false, closeIndex: -1, formerIndex: -1, line: null, list: [] };
  }
  let closeIndex = -1;
  for (let i = 1; i < lines.length; i += 1) {
    if (lines[i].content.trim() === "---") {
      closeIndex = i;
      break;
    }
  }
  if (closeIndex === -1) {
    return { lines, hadFrontmatter: false, closeIndex: -1, formerIndex: -1, line: null, list: [] };
  }
  let formerIndex = -1;
  let line = null;
  let list = [];
  for (let i = 1; i < closeIndex; i += 1) {
    const match = /^\s*former:\s*(.*)$/.exec(lines[i].content);
    if (match === null) continue;
    formerIndex = i;
    line = lines[i].content;
    list = parseInlineList(match[1].trim());
    break;
  }
  return { lines, hadFrontmatter: true, closeIndex, formerIndex, line, list };
}

function applyFormerRename(text, next) {
  const state = readFormerState(text);
  const lineText = `former: [${next.join(", ")}]`;
  if (!state.hadFrontmatter) {
    if (next.length === 0) return { text, meta: null };
    return {
      text: `---\n${lineText}\n---\n\n${text}`,
      meta: { hadFrontmatter: false, line: null, prior: state.list },
    };
  }
  if (state.formerIndex >= 0) {
    state.lines[state.formerIndex].content = lineText;
    return {
      text: joinLinesWithEol(state.lines),
      meta: { hadFrontmatter: true, line: state.line, prior: state.list },
    };
  }
  if (next.length === 0) return { text, meta: null };
  const eol = state.lines[0].eol || "\n";
  state.lines.splice(state.closeIndex, 0, { content: lineText, eol });
  return {
    text: joinLinesWithEol(state.lines),
    meta: { hadFrontmatter: true, line: null, prior: state.list },
  };
}

function applyFormerRestore(text, former) {
  if (former === null || former === undefined || typeof former !== "object") return text;
  const state = readFormerState(text);
  const added = Array.isArray(former.added) ? former.added : [];
  const prior = Array.isArray(former.prior) ? former.prior : [];
  const removed = Array.isArray(former.removed) ? former.removed : [];
  const addedSet = new Set(added);
  const base = state.list.filter((name) => !addedSet.has(name));
  const baseSet = new Set(base);
  const restored = [];
  for (let i = 0; i < prior.length; i += 1) {
    const name = prior[i];
    const dropped = removed.some((item) => item.name === name && item.index === i);
    if (baseSet.has(name) || dropped) {
      if (!restored.includes(name)) restored.push(name);
    }
  }
  for (const name of base) {
    if (!restored.includes(name)) restored.push(name);
  }
  const next = restored;
  if (!state.hadFrontmatter) return text;
  const originalLine = typeof former.line === "string" ? former.line : null;
  const sameAsPrior = originalLine !== null && next.length === prior.length && next.every((name, index) => name === prior[index]);
  const lineText = sameAsPrior ? originalLine : `former: [${next.join(", ")}]`;
  if (state.formerIndex >= 0) {
    if (next.length === 0) {
      state.lines.splice(state.formerIndex, 1);
      const remainingFrontmatter = state.lines.slice(1, state.closeIndex - 1).every((line) => line.content.trim() === "");
      if (!former.hadFrontmatter && remainingFrontmatter) {
        const afterClose = state.closeIndex;
        state.lines.splice(0, afterClose + 1);
        if (state.lines.length > 0 && state.lines[0].content.trim() === "" && state.lines[0].eol !== "") {
          state.lines.shift();
        }
      }
      return joinLinesWithEol(state.lines);
    }
    state.lines[state.formerIndex].content = lineText;
    return joinLinesWithEol(state.lines);
  }
  if (next.length === 0) return text;
  const eol = state.lines[0].eol || "\n";
  state.lines.splice(state.closeIndex, 0, { content: lineText, eol });
  return joinLinesWithEol(state.lines);
}

function restoreShortValue(restore, rel, cycleId) {
  if (restore === null || restore === undefined) return null;
  const shorts = restore.shorts;
  if (shorts !== undefined && shorts !== null) {
    const keys = [rel, `wiki/${rel}`, basename(rel), basename(rel, ".md"), cycleId].filter(Boolean);
    for (const key of keys) {
      if (typeof shorts[key] === "string") return shorts[key];
    }
  }
  if (typeof restore.short === "string" && restore.short !== "") return restore.short;
  return null;
}

function restoreAliasesOf(restore) {
  if (restore === null || restore === undefined || !Array.isArray(restore.courseAliases)) return [];
  return restore.courseAliases.filter(
    (item) =>
      item !== null &&
      typeof item === "object" &&
      typeof item.file === "string" &&
      typeof item.course === "string" &&
      typeof item.from === "string" &&
      typeof item.to === "string" &&
      typeof item.occurrence === "number",
  );
}

export async function renameSubject(vaultArg, options) {
  const vaultAbs = resolve(vaultArg);
  if (!existsSync(vaultAbs)) throw new Error(`库根目录不存在：${vaultAbs}`);
  const id = String(options.id ?? "");
  if (!SUBJECT_ID_RE.test(id)) throw new Error(`科目编号不合法：${id || "（空）"}`);
  const restore = options.restore ?? null;
  const rawTitle = restore && typeof restore.title === "string" ? restore.title : options.title;
  const title = normalizeTitle(rawTitle);
  if (title === "") throw new Error("科目名不能为空");
  if (title.length > 60) throw new Error(`科目名最多 60 个字（现在 ${title.length} 个）`);
  if (BAD_TITLE_RE.test(title)) throw new Error("科目名里不能有 [、] 或 |");
  if (/[、+]/.test(title)) throw new Error("科目名里不能有「、」或「+」");
  const shortOption = options.short === undefined || options.short === null ? null : normalizeTitle(options.short);
  if (options.short !== undefined && options.short !== null && shortOption === "") throw new Error("短名不能为空");
  const rootReal = await vaultReal(vaultAbs);
  const wiki = join(vaultAbs, "wiki");
  const subjectsDir = join(wiki, "subjects");
  if (!(await checkDir(rootReal, wiki, "wiki 目录"))) throw new Error(`找不到 wiki 目录：${wiki}`);
  if (!(await checkDir(rootReal, subjectsDir, "科目目录"))) throw new Error(`科目目录不存在：${subjectsDir}`);
  const subjectRel = `wiki/subjects/${id}.md`;
  const subjectFile = join(vaultAbs, subjectRel);
  if (!(await checkFileTarget(rootReal, subjectFile, `科目页 ${subjectRel}`))) throw new Error(`找不到这一科：${id}`);

  const allSubjects = await loadSubjectFiles(subjectsDir);
  if (!allSubjects.some((item) => item.id === id)) throw new Error(`找不到这一科：${id}`);
  const subjectBefore = await readFile(subjectFile);
  const subjectText = subjectBefore.toString("utf8");
  const oldTitle = extractSubjectTitle(subjectText, id);

  for (const item of allSubjects) {
    if (item.id === id) continue;
    if (titleKey(item.title) === titleKey(title)) throw new Error(`已经有一个科目叫「${title}」了`);
  }

  const optionalFiles = [
    { rel: "wiki/subjects.md", label: "科目表" },
    { rel: "wiki/index.md", label: "索引页" },
  ];
  const boardFiles = new Map();
  for (const item of optionalFiles) {
    const abs = join(vaultAbs, item.rel);
    await checkFileTarget(rootReal, abs, item.label);
    const before = await readIfExists(abs);
    if (before !== null) boardFiles.set(item.rel, { abs, before, text: before.toString("utf8") });
  }
  const cyclesDir = join(vaultAbs, "wiki", "cycles");
  const hasCycles = await checkDir(rootReal, cyclesDir, "周期目录");
  const cycleFiles = [];
  if (hasCycles) {
    const names = (await readdir(cyclesDir)).filter((name) => name.endsWith(".md")).sort();
    for (const name of names) {
      const abs = join(cyclesDir, name);
      await checkFileTarget(rootReal, abs, `周期页 ${name}`);
      const before = await readIfExists(abs);
      if (before === null) continue;
      const text = before.toString("utf8");
      cycleFiles.push({ name, rel: `wiki/cycles/${name}`, abs, before, text });
    }
  }
  const routeFile = cycleFiles.find((item) => item.name === "route.md") ?? null;
  if (routeFile !== null) {
    const builtKeys = new Set(allSubjects.map((item) => titleKey(item.title)));
    builtKeys.add(titleKey(oldTitle));
    for (const name of routeNamesOf(routeFile.text)) {
      const key = titleKey(name);
      if (builtKeys.has(key)) continue;
      if (key === titleKey(title)) throw new Error(`路线里有一科叫「${name}」，还没建页，换个名字`);
    }
  }

  const cycleMetas = cycleFiles.map((file) => {
    if (file.name === "route.md") return { ...file, route: true };
    const cycleId = parseCycleId(file.text);
    const restoredShort = restoreShortValue(restore, file.rel, cycleId);
    const shortForCycle = (fallbackOldShort) =>
      restoredShort ?? shortOption ?? deriveSubjectShort(oldTitle, fallbackOldShort, title);
    const collide = restoredShort === null;
    const sameTitleNoShort =
      oldTitle === title && shortOption === null && restoredShort === null && (restore === null || restore.shorts === undefined);
    const oldCycleShort = cycleOldShort(file.text, id);
    const pair = sameTitleNoShort
      ? { oldShort: oldCycleShort, afterShort: oldCycleShort }
      : cycleShortPair(file.text, id, title, shortForCycle, collide);
    return { ...file, route: false, cycleId, shortForCycle, collide, sameTitleNoShort, pair };
  });

  const aliasMap = new Map();
  for (const meta of cycleMetas) {
    if (meta.route || meta.pair.oldShort === null || meta.pair.afterShort === null) continue;
    if (!aliasMap.has(meta.pair.oldShort)) aliasMap.set(meta.pair.oldShort, meta.pair.afterShort);
  }
  aliasMap.set(oldTitle, title);
  const courseSlugs = courseSlugsOf(subjectText);
  const restoreAliases = restoreAliasesOf(restore);
  const isRestore = restore !== null && restore !== undefined;
  const pendingAliases = [];
  const applyCourseAliases = (text, rel) => {
    if (isRestore) {
      const entries = restoreAliases.filter((item) => item.file === rel);
      if (entries.length === 0) return text;
      const result = transformCourseAliases(text, rel, courseSlugs, { restore: true, entries });
      pendingAliases.push(...result.entries);
      return result.text;
    }
    if (courseSlugs.size === 0) return text;
    const result = transformCourseAliases(text, rel, courseSlugs, { aliasMap });
    pendingAliases.push(...result.entries);
    return result.text;
  };

  const updates = [];
  const addUpdate = (rel, abs, beforeBuffer, afterText) => {
    const afterBuffer = Buffer.from(afterText, "utf8");
    if (afterBuffer.equals(beforeBuffer)) return;
    updates.push({ rel, abs, beforeBuffer, afterBuffer });
  };

  const allOldShorts = cycleMetas.filter((meta) => !meta.route && meta.pair.oldShort !== null).map((meta) => meta.pair.oldShort);
  const allAfterShorts = cycleMetas.filter((meta) => !meta.route && meta.pair.afterShort !== null).map((meta) => meta.pair.afterShort);
  let subjectAfter = transformSubjectPageTitle(subjectText, title);
  let formerBefore = null;
  if (isRestore) {
    if (restore.former !== undefined) subjectAfter = applyFormerRestore(subjectAfter, restore.former);
  } else {
    const state = readFormerState(subjectText);
    const namesToAdd = [...new Set([...allOldShorts, oldTitle])].filter((name) => name && !name.includes(","));
    const currentNames = new Set([title, ...allAfterShorts].filter(Boolean));
    const kept = state.list.filter((name) => !currentNames.has(name) && !namesToAdd.includes(name));
    const pushed = namesToAdd.filter((name) => !currentNames.has(name) && !kept.includes(name));
    const next = [...new Set([...kept, ...pushed])];
    const removed = [];
    for (const [index, name] of state.list.entries()) {
      if (next.includes(name) === false || pushed.includes(name)) removed.push({ name, index });
    }
    const applied = applyFormerRename(subjectAfter, next);
    subjectAfter = applied.text;
    formerBefore = applied.meta === null ? null : { ...applied.meta, added: pushed, removed };
  }
  subjectAfter = applyCourseAliases(subjectAfter, subjectRel);
  addUpdate(subjectRel, subjectFile, subjectBefore, subjectAfter);

  for (const name of ["wiki/subjects.md", "wiki/index.md"]) {
    const item = boardFiles.get(name);
    if (item === undefined) continue;
    addUpdate(name, item.abs, item.before, transformSubjectBoard(item.text, name, id, oldTitle, title));
  }

  for (const item of allSubjects) {
    if (item.id === id) continue;
    const after = applyCourseAliases(item.text, item.rel);
    addUpdate(item.rel, item.abs, item.buffer, after);
  }

  const subjectShortBefore = [];
  const subjectShortAfter = [];
  const cycleShortBefore = {};
  const cycleShortAfter = {};
  for (const meta of cycleMetas) {
    let after = meta.text;
    if (meta.route) {
      after = transformRoute(after, oldTitle, title);
    } else {
      const result = meta.sameTitleNoShort
        ? { text: meta.text, oldShort: meta.pair.oldShort, afterShort: meta.pair.afterShort }
        : transformCycle(meta.text, id, oldTitle, title, meta.shortForCycle, meta.collide);
      after = result.text;
      if (result.oldShort !== null) {
        subjectShortBefore.push(result.oldShort);
        subjectShortAfter.push(result.afterShort);
        cycleShortBefore[meta.rel] = result.oldShort;
        cycleShortAfter[meta.rel] = result.afterShort;
      }
    }
    after = applyCourseAliases(after, meta.rel);
    addUpdate(meta.rel, meta.abs, meta.before, after);
  }

  const uniqueShort = (values) => {
    const unique = [...new Set(values)];
    if (unique.length === 0) return null;
    return unique[0];
  };
  const beforeShort = uniqueShort(subjectShortBefore);
  const afterShort = uniqueShort(subjectShortAfter);
  const multiShorts = new Set(subjectShortBefore).size > 1 || new Set(subjectShortAfter).size > 1;
  const before = { title: oldTitle, short: beforeShort };
  const after = { title, short: afterShort };
  if (multiShorts) {
    before.shorts = { ...cycleShortBefore };
    after.shorts = { ...cycleShortAfter };
  }
  if (pendingAliases.length > 0) before.courseAliases = pendingAliases;
  if (formerBefore !== null) before.former = formerBefore;

  if (updates.length === 0) {
    return { ok: true, id, changed: false, before, after, files: [], backup: null, jj: "skipped" };
  }

  const backupArg = options.backup === undefined || options.backup === null || options.backup === "" ? null : resolve(options.backup);
  if (backupArg !== null) {
    let existing = null;
    try {
      existing = await lstat(backupArg);
    } catch (error) {
      if (!error || error.code !== "ENOENT") throw error;
    }
    if (existing !== null) {
      if (existing.isSymbolicLink()) throw new Error(`备份目录是符号链接，拒绝写入：${backupArg}`);
      if (!existing.isDirectory()) throw new Error(`备份路径不是目录：${backupArg}`);
    }
    await mkdir(backupArg, { recursive: true });
    for (const item of updates) {
      const dest = join(backupArg, item.rel);
      await mkdir(dirname(dest), { recursive: true });
      await writeFile(dest, item.beforeBuffer);
    }
    const manifest = {
      version: 1,
      kind: "subject-rename",
      time: new Date().toISOString(),
      id,
      oldTitle,
      newTitle: title,
      oldShort: beforeShort,
      newShort: afterShort,
      before,
      after,
      files: updates.map((item) => item.rel),
      checksums: Object.fromEntries(updates.map((item) => [item.rel, sha256Of(item.beforeBuffer)])),
    };
    await writeFile(join(backupArg, "manifest.json"), `${JSON.stringify(manifest, null, 2)}\n`, "utf8");
  }

  for (const item of updates) {
    const now = await readIfExists(item.abs);
    if (now === null || !now.equals(item.beforeBuffer)) {
      throw new Error(`写入前发现文件被改过，已停下：${item.rel}`);
    }
  }

  const written = [];
  try {
    for (const item of updates) {
      const beforeStat = await stat(item.abs);
      const latest = await readIfExists(item.abs);
      if (latest === null || !latest.equals(item.beforeBuffer)) {
        throw new Error(`写入前发现文件被改过，已停下：${item.rel}`);
      }
      const tmp = join(dirname(item.abs), `.${basename(item.abs)}.${process.pid}.${randomBytes(6).toString("hex")}.tmp`);
      try {
        await writeFile(tmp, item.afterBuffer);
        await chmod(tmp, beforeStat.mode & 0o777);
        await rename(tmp, item.abs);
      } catch (error) {
        try {
          await unlink(tmp);
        } catch {
          void 0;
        }
        throw error;
      }
      written.push(item);
    }
  } catch (error) {
    let rollbackError = null;
    for (const item of written.reverse()) {
      const tmp = join(dirname(item.abs), `.${basename(item.abs)}.${process.pid}.${randomBytes(6).toString("hex")}.rollback`);
      try {
        await writeFile(tmp, item.beforeBuffer);
        await rename(tmp, item.abs);
      } catch (inner) {
        rollbackError = inner;
      }
    }
    const detail = error instanceof Error ? error.message : String(error);
    if (rollbackError !== null) {
      const rollbackDetail = rollbackError instanceof Error ? rollbackError.message : String(rollbackError);
      throw new Error(`写入失败，而且放回原样也失败了：${detail}；${rollbackDetail}`);
    }
    throw new Error(`写入失败，已经把改过的文件放回原样：${detail}`);
  }

  const files = updates.map((item) => item.rel);
  const jj = jjCommit(vaultAbs, `科目改名 ${oldTitle} → ${title}`, files);
  return { ok: true, id, changed: true, before, after, files, backup: backupArg, jj };
}
