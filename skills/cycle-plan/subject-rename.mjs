import { createHash, randomBytes } from "node:crypto";
import { lstat, mkdir, readFile, readdir, realpath, rename, stat, unlink, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { basename, dirname, join, resolve, sep } from "node:path";
import { jjCommit } from "../course/close/jj.mjs";

const SUBJECT_ID_RE = /^[a-z0-9][a-z0-9-]*$/;
const BAD_TITLE_RE = /[\[\]|]/;
const LINK_TO_SUBJECT_RE = (id) => new RegExp(`\\[\\[subjects\\/${escapeRegExp(id)}(?:\\\\?\\|([^\\]]+))?\\]\\]`, "g");
const ANY_SUBJECT_LINK_RE = /\[\[subjects\/([^\]|\\]+)(?:\\?\|([^\]]+))?\]\]/g;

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

export function deriveSubjectShort(oldTitle, oldShort, newTitle, explicitShort = null) {
  if (explicitShort !== null && explicitShort !== undefined) return normalizeTitle(explicitShort);
  if (newTitle.includes(oldShort)) return oldShort;
  if (oldShort === oldTitle) return newTitle;
  const compact = newTitle.replace(/\s+/g, "");
  if (visibleChars(compact).length <= 4) return newTitle;
  return visibleChars(compact).slice(0, 4).join("");
}

export function subjectRenameShort(oldTitle, oldShort, newTitle, explicitShort = null) {
  return deriveSubjectShort(oldTitle, oldShort, newTitle, explicitShort);
}

function lineParts(text) {
  const parts = text.split(/(?<=\n)/);
  const out = [];
  for (const part of parts) {
    if (part === "") continue;
    const match = /^(.*?)(\r?\n)?$/.exec(part);
    const content = match[1] ?? part;
    const eol = match[2] ?? "";
    out.push({ content, eol });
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

function replaceAliasInLink(match, oldTitle, newTitle) {
  const raw = match[0];
  const pipeAt = raw.indexOf("|");
  if (pipeAt < 0) return raw;
  const escaped = raw[pipeAt - 1] === "\\";
  const pipeIndex = pipeAt;
  const prefix = raw.slice(0, pipeIndex + 1);
  const aliasPart = raw.slice(pipeIndex + 1, -2);
  const ws = /^(\s*)(.*?)(\s*)$/s.exec(aliasPart);
  if (!ws) return raw;
  if (ws[2] !== oldTitle) return raw;
  const sep = escaped ? "" : "";
  void sep;
  const nextAlias = `${ws[1]}${newTitle}${ws[3]}`;
  return `${prefix}${nextAlias}]]`;
}

function transformLinksInLine(line, id, oldTitle, newTitle, aliasFor) {
  const linkRe = LINK_TO_SUBJECT_RE(id);
  let changed = false;
  const next = line.replace(linkRe, (whole, aliasRaw) => {
    if (aliasRaw === undefined) return whole;
    if (aliasFor === null) {
      const piped = replaceAliasInLink([whole], oldTitle, newTitle);
      if (piped !== whole) changed = true;
      return piped;
    }
    const pipeAt = whole.indexOf("|");
    const prefix = whole.slice(0, pipeAt + 1);
    const aliasPart = whole.slice(pipeAt + 1, -2);
    const ws = /^(\s*)(.*?)(\s*)$/s.exec(aliasPart);
    if (!ws) return whole;
    const nextAlias = aliasFor(ws[2]);
    if (nextAlias === ws[2]) return whole;
    changed = true;
    return `${prefix}${ws[1]}${nextAlias}${ws[3]}]]`;
  });
  return changed ? next : line;
}

function isNameDelimiter(char) {
  return char === undefined || /[\s、+·：:｜|\-/，,;；\[\]（）()【】]/.test(char);
}

function boundaryBefore(text, start) {
  if (start === 0) return true;
  let index = start - 1;
  while (index >= 0 && /\s/.test(text[index])) index -= 1;
  return index < 0 || isNameDelimiter(text[index]);
}

function boundaryAfter(text, end) {
  if (end >= text.length) return true;
  let index = end;
  while (index < text.length && /\s/.test(text[index])) index += 1;
  return index >= text.length || isNameDelimiter(text[index]);
}

function replaceWholeName(text, oldTitle, newTitle) {
  if (oldTitle === "" || oldTitle === newTitle || !text.includes(oldTitle)) return text;
  let out = "";
  let at = 0;
  let changed = false;
  while (at < text.length) {
    const found = text.indexOf(oldTitle, at);
    if (found === -1) {
      out += text.slice(at);
      break;
    }
    const end = found + oldTitle.length;
    if (boundaryBefore(text, found) && boundaryAfter(text, end)) {
      out += text.slice(at, found) + newTitle;
      changed = true;
      at = end;
    } else {
      out += text.slice(at, end);
      at = end;
    }
  }
  return changed ? out : text;
}

function replaceExactOutsideLinks(text, oldTitle, newTitle) {
  const pieces = text.split(/(\[\[[^\]]*\]\])/g);
  let changed = false;
  const next = pieces.map((piece, index) => {
    if (index % 2 === 1) return piece;
    const replaced = replaceWholeName(piece, oldTitle, newTitle);
    if (replaced !== piece) changed = true;
    return replaced;
  });
  return changed ? next.join("") : text;
}

function transformDelimitedLine(line, oldTitle, newTitle, splitRe) {
  const pieces = line.split(new RegExp(`(${splitRe.source})`, splitRe.flags.includes("g") ? splitRe.flags : `${splitRe.flags}g`));
  let changed = false;
  const next = pieces.map((piece, index) => {
    if (index % 2 === 1) return piece;
    const ws = /^(\s*)(.*?)(\s*)$/s.exec(piece);
    if (!ws || ws[2] !== oldTitle) return piece;
    changed = true;
    return `${ws[1]}${newTitle}${ws[3]}`;
  });
  return changed ? next.join("") : line;
}

function transformHeading(line, oldTitle, newTitle) {
  const match = /^(\s*#\s+)(.*?)(\s*)$/s.exec(line);
  if (!match) return line;
  const next = replaceWholeName(match[2], oldTitle, newTitle);
  return next === match[2] ? line : `${match[1]}${next}${match[3]}`;
}

function transformCellItems(cell, oldTitle, newTitle) {
  const ws = /^(\s*)(.*?)(\s*)$/s.exec(cell);
  if (!ws) return cell;
  const next = replaceWholeName(ws[2], oldTitle, newTitle);
  return next === ws[2] ? cell : `${ws[1]}${next}${ws[3]}`;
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

function transformSubjectPage(text, newTitle) {
  let done = false;
  return mapLines(text, (line) => {
    if (done || !/^\s*#\s+/.test(line)) return line;
    done = true;
    const match = /^(\s*#\s+)(.*?)(\s*)$/s.exec(line);
    if (!match) return line;
    return `${match[1]}${newTitle}${match[3]}`;
  });
}

function transformSubjectBoardLine(line, id, oldTitle, newTitle, inCurrent) {
  let next = transformLinksInLine(line, id, oldTitle, newTitle, null);
  next = replaceExactOutsideLinks(next, oldTitle, newTitle);
  if (inCurrent) next = replaceExactOutsideLinks(next, oldTitle, newTitle);
  return next;
}

function transformSubjectBoard(text, id, oldTitle, newTitle) {
  let inCurrent = false;
  return mapLines(text, (line) => {
    if (/^\s*##\s+当前周期\s*$/.test(line)) {
      inCurrent = true;
      return line;
    }
    if (/^\s*##\s+/.test(line)) {
      inCurrent = false;
      return line;
    }
    return transformSubjectBoardLine(line, id, oldTitle, newTitle, inCurrent);
  });
}

function parseTableLineCells(line) {
  const first = line.indexOf("|");
  const last = line.lastIndexOf("|");
  if (first < 0 || last <= first) return null;
  const core = line.slice(first, last + 1);
  const parts = core.split(/(?<!\\)\|/);
  return { prefix: line.slice(0, first), suffix: line.slice(last + 1), parts };
}

function transformRoute(text, oldTitle, newTitle) {
  let section = "";
  let h1Done = false;
  return mapLines(text, (line) => {
    if (!h1Done && /^\s*#\s+/.test(line)) {
      h1Done = true;
      return transformHeading(line, oldTitle, newTitle);
    }
    const h2 = /^\s*##\s+(.+?)\s*$/.exec(line);
    if (h2) {
      section = h2[1];
      return line;
    }
    if (section === "Log" || section === "日志") return line;
    if (section === "Cycles") {
      const parsed = parseTableLineCells(line);
      if (parsed === null) return line;
      let changed = false;
      for (const cellIndex of [3, 4]) {
        const at = cellIndex + 1;
        if (at <= 0 || at >= parsed.parts.length - 1) continue;
        const next = transformCellItems(parsed.parts[at], oldTitle, newTitle);
        if (next !== parsed.parts[at]) {
          parsed.parts[at] = next;
          changed = true;
        }
      }
      return changed ? `${parsed.prefix}${parsed.parts.join("|")}${parsed.suffix}` : line;
    }
    if (section === "分层") {
      const colon = line.indexOf("：");
      if (colon < 0 || !/^\s*-\s*/.test(line)) return line;
      const right = line.slice(colon + 1);
      const next = transformCellItems(right, oldTitle, newTitle);
      return next === right ? line : `${line.slice(0, colon + 1)}${next}`;
    }
    if (section === "资料") {
      return transformTableCells(line, [0], (cell) => {
        const ws = /^(\s*)(.*?)(\s*)$/s.exec(cell);
        if (!ws || ws[2] !== oldTitle) return cell;
        return `${ws[1]}${newTitle}${ws[3]}`;
      });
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
    for (const match of line.content.matchAll(ANY_SUBJECT_LINK_RE)) {
      const target = match[1].trim();
      if (target === id) continue;
      const alias = (match[2] ?? match[1]).trim();
      set.add(alias);
    }
  }
  return set;
}

function cycleOldShort(text, id) {
  const lines = lineParts(text);
  const range = cycleTemplateRange(lines);
  if (range === null) return null;
  for (const line of lines.slice(range.start + 1, range.end)) {
    for (const match of line.content.matchAll(ANY_SUBJECT_LINK_RE)) {
      if (match[1].trim() !== id) continue;
      if (match[2] === undefined) continue;
      return match[2].trim();
    }
  }
  return null;
}

function transformCycle(text, id, oldTitle, newTitle, shortForCycle) {
  const lines = lineParts(text);
  const range = cycleTemplateRange(lines);
  const oldShort = cycleOldShort(text, id);
  let afterShort = null;
  if (oldShort !== null) {
    const others = otherTemplateShorts(text, id);
    let computed = shortForCycle(oldShort);
    if (others.has(computed)) computed = newTitle;
    afterShort = computed;
  }
  const replaced = lines.map((line, index) => {
    let content = line.content;
    if (index === lines.findIndex((item) => /^\s*#\s+/.test(item.content))) {
      content = transformHeading(content, oldTitle, newTitle);
    }
    if (range !== null && index > range.start && index < range.end && afterShort !== null) {
      content = transformLinksInLine(content, id, oldTitle, newTitle, () => afterShort);
    }
    return `${content}${line.eol}`;
  });
  const next = replaced.join("");
  return { text: next, oldShort, afterShort };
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
          const name = item.trim();
          if (name !== "" && name !== "—") names.push(name);
        }
      }
    } else if (section === "分层") {
      const colon = line.indexOf("：");
      if (colon < 0 || !/^\s*-\s*/.test(line)) continue;
      for (const item of line.slice(colon + 1).split("、")) {
        const name = item.trim();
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

async function loadSubjectTitles(subjectsDir) {
  let names;
  try {
    names = await readdir(subjectsDir);
  } catch {
    return [];
  }
  const out = [];
  for (const name of names.filter((item) => item.endsWith(".md")).sort()) {
    const file = join(subjectsDir, name);
    const info = await lstat(file);
    if (!info.isFile() || info.isSymbolicLink()) continue;
    const text = await readFile(file, "utf8");
    out.push({ id: basename(name, ".md"), title: extractSubjectTitle(text, basename(name, ".md")) });
  }
  return out;
}

function restoreShortFor(restore, rel, cycleId, fallback) {
  if (restore === null || restore === undefined) return fallback();
  const shorts = restore.shorts;
  if (shorts !== undefined && shorts !== null) {
    const keys = [rel, `wiki/${rel}`, basename(rel), basename(rel, ".md"), cycleId].filter(Boolean);
    for (const key of keys) {
      if (typeof shorts[key] === "string") return shorts[key];
    }
  }
  if (typeof restore.short === "string" && restore.short !== "") return restore.short;
  return fallback();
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

  const allTitles = await loadSubjectTitles(subjectsDir);
  const currentTitles = allTitles.filter((item) => item.id === id);
  if (currentTitles.length === 0) throw new Error(`找不到这一科：${id}`);
  const subjectBefore = await readFile(subjectFile);
  const subjectText = subjectBefore.toString("utf8");
  const oldTitle = extractSubjectTitle(subjectText, id);

  for (const item of allTitles) {
    if (item.id === id) continue;
    if (titleKey(item.title) === titleKey(title)) throw new Error(`已经有一个科目叫「${title}」了`);
  }

  const optionalFiles = [
    { rel: "wiki/subjects.md", label: "科目表" },
    { rel: "wiki/index.md", label: "索引页" },
  ];
  for (const item of optionalFiles) {
    const abs = join(vaultAbs, item.rel);
    await checkFileTarget(rootReal, abs, item.label);
  }
  const cyclesDir = join(vaultAbs, "wiki", "cycles");
  const hasCycles = await checkDir(rootReal, cyclesDir, "周期目录");
  const cycleFiles = [];
  if (hasCycles) {
    const names = (await readdir(cyclesDir)).filter((name) => name.endsWith(".md")).sort();
    for (const name of names) {
      const abs = join(cyclesDir, name);
      await checkFileTarget(rootReal, abs, `周期页 ${name}`);
      cycleFiles.push({ name, rel: `wiki/cycles/${name}`, abs });
    }
  }
  const routeFile = cycleFiles.find((item) => item.name === "route.md") ?? null;
  const routeText = routeFile === null ? null : (await readFile(routeFile.abs)).toString("utf8");
  if (routeText !== null) {
    const builtKeys = new Set(allTitles.map((item) => titleKey(item.title)));
    builtKeys.add(titleKey(oldTitle));
    for (const name of routeNamesOf(routeText)) {
      const key = titleKey(name);
      if (builtKeys.has(key)) continue;
      if (key === titleKey(title)) throw new Error(`路线里有一科叫「${name}」，还没建页，换个名字`);
    }
  }

  const updates = [];
  const updatesByRel = new Map();
  const addUpdate = (rel, abs, beforeBuffer, afterText) => {
    const afterBuffer = Buffer.from(afterText, "utf8");
    if (afterBuffer.equals(beforeBuffer)) return;
    const entry = { rel, abs, beforeBuffer, afterBuffer, beforeText: beforeBuffer.toString("utf8") };
    updates.push(entry);
    updatesByRel.set(rel, entry);
  };

  addUpdate(subjectRel, subjectFile, subjectBefore, transformSubjectPage(subjectText, title));

  const subjectShortBefore = [];
  const subjectShortAfter = [];
  const cycleShortBefore = {};
  const cycleShortAfter = {};
  for (const name of ["wiki/subjects.md", "wiki/index.md"]) {
    const abs = join(vaultAbs, name);
    const before = await readIfExists(abs);
    if (before === null) continue;
    const after = transformSubjectBoard(before.toString("utf8"), id, oldTitle, title);
    addUpdate(name, abs, before, after);
  }

  for (const file of cycleFiles) {
    const before = await readIfExists(file.abs);
    if (before === null) continue;
    const beforeText = before.toString("utf8");
    if (file.name === "route.md") {
      addUpdate(file.rel, file.abs, before, transformRoute(beforeText, oldTitle, title));
      continue;
    }
    const cycleId = parseCycleId(beforeText);
    const oldShort = cycleOldShort(beforeText, id);
    const shortForCycle = (fallbackOldShort) =>
      restoreShortFor(
        restore,
        file.rel,
        cycleId,
        () =>
          shortOption ??
          deriveSubjectShort(oldTitle, fallbackOldShort, title),
      );
    const sameTitleNoShort = oldTitle === title && shortOption === null && (restore === null || restore.shorts === undefined);
    const oldCycleShort = cycleOldShort(beforeText, id);
    const result = sameTitleNoShort
      ? { text: beforeText, oldShort: oldCycleShort, afterShort: oldCycleShort }
      : transformCycle(beforeText, id, oldTitle, title, shortForCycle);
    addUpdate(file.rel, file.abs, before, result.text);
    if (result.oldShort !== null) {
      subjectShortBefore.push(result.oldShort);
      subjectShortAfter.push(result.afterShort);
      cycleShortBefore[file.rel] = result.oldShort;
      cycleShortAfter[file.rel] = result.afterShort;
    }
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
      at: new Date().toISOString(),
      id,
      oldTitle,
      newTitle: title,
      oldShort: beforeShort,
      newShort: afterShort,
      before,
      after,
      files: updates.map((item) => item.rel),
      checksums: Object.fromEntries(updates.map((item) => [item.rel, sha256Of(item.beforeBuffer)])),
      entries: updates.map((item) => ({ path: item.rel, sha256: sha256Of(item.beforeBuffer) })),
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
        try {
          const { chmod } = await import("node:fs/promises");
          await chmod(tmp, beforeStat.mode & 0o777);
        } catch {
          void 0;
        }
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
