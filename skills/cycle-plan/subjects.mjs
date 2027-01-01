#!/usr/bin/env node
import { readFile, readdir, writeFile, mkdir, lstat, realpath } from "node:fs/promises";
import { existsSync, realpathSync } from "node:fs";
import { basename, join, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { isValidDate } from "../course/course-schedule.mjs";
import { cycleWeeks, findCycle, parseCycle, weekOf } from "./cycle.mjs";
import { jjCommit } from "../course/close/jj.mjs";
import { deriveSubjectShort, renameSubject, subjectRenameShort } from "./subject-rename.mjs";

export { deriveSubjectShort, renameSubject, subjectRenameShort };

const MARKS = { "●": "now", "!": "warn", "✓": "done", "○": "plan", "◌": "none" };

/** `[[target|alias]]` → alias，`[[target]]` → target 的最后一段。 */
export function stripLinks(text) {
  return text.replace(/\[\[([^\]|\\]+)(?:\\?\|([^\]]+))?\]\]/g, (_, target, alias) => (alias ?? target.split("/").pop()).trim());
}

/** 一行资料 `- ● 学习中 · 主线 · [[来源|标题]] → [[courses/slug]]`；不是资料行返回 null。 */
export function parseMaterial(line, type) {
  const match = /^-\s+([●!✓○◌])\s+(.+)$/.exec(line.trim());
  if (!match) return null;
  const parts = match[2].split(" · ");
  if (parts.length < 3) return null;
  const [status, role, ...rest] = parts;
  let body = rest.join(" · ");
  const courseMatch = /→\s*\[\[courses\/([^\]|\\]+)/.exec(body);
  if (courseMatch) body = body.slice(0, courseMatch.index);
  return {
    type,
    mark: MARKS[match[1]],
    status: status.trim(),
    role: role.trim(),
    title: stripLinks(body).trim(),
    course: courseMatch ? courseMatch[1].trim() : null,
  };
}

const DEFAULT_STYLES = { 大白话: "plain", 细讲: "detailed", 深度: "deep" };

/** 「## 讲解偏好」里 `- 默认风格：X` 的风格 id；没有这一节或这一行返回 null。 */
export function parseDefaultStyle(text) {
  let inSection = false;
  for (const line of text.split("\n")) {
    const h2 = /^##\s+(.+?)\s*$/.exec(line);
    if (h2) {
      inSection = h2[1] === "讲解偏好";
      continue;
    }
    if (!inSection) continue;
    const match = /^-\s*默认风格：\s*(大白话|细讲|深度)/.exec(line);
    if (match) return DEFAULT_STYLES[match[1]];
  }
  return null;
}

/** frontmatter 的 `[a, b]` 或 `a, b` → ["a", "b"]；空 → []。 */
export function parseList(raw) {
  return raw.replace(/^\[|\]$/g, "").split(",").map((item) => item.trim()).filter(Boolean);
}

/** 解析一个科目页：{ slug, title, layer, route, related, courses, materials, defaultStyle }。 */
export function parseSubject(text, slug) {
  const fm = /^---\n([\s\S]*?)\n---/.exec(text);
  const field = (key) => {
    if (!fm) return "";
    const match = new RegExp(`^${key}:\\s*(.+)$`, "m").exec(fm[1]);
    return match ? match[1].trim() : "";
  };
  const lines = text.split("\n");
  const titleLine = lines.find((line) => /^#\s+/.test(line));
  const materials = [];
  const courses = [];
  let section = "";
  let type = "";
  for (const line of lines) {
    const h2 = /^##\s+(.+?)\s*$/.exec(line);
    if (h2) {
      section = h2[1];
      type = "";
      continue;
    }
    const h3 = /^###\s+(.+?)\s*$/.exec(line);
    if (h3) {
      type = h3[1];
      continue;
    }
    if (section === "Materials" && type) {
      const item = parseMaterial(line, type);
      if (item) materials.push(item);
    }
    if (section === "Courses") {
      for (const match of line.matchAll(/\[\[courses\/([^\]|\\]+)/g)) courses.push(match[1].trim());
    }
  }
  return {
    slug,
    title: titleLine ? titleLine.replace(/^#\s+/, "").trim() : slug,
    layer: field("layer"),
    route: field("route"),
    related: parseList(field("related")),
    courses: [...new Set(courses)],
    materials,
    defaultStyle: parseDefaultStyle(text),
  };
}

/** 是否为当前周期的主项：route 以「C1 主项」这样的文字开头。 */
export function isMain(subject, cycle) {
  return cycle !== null && subject.route.startsWith(`${cycle.cycle} 主项`);
}

export async function loadSubjects(vault) {
  const dir = join(vault, "wiki", "subjects");
  let names;
  try {
    names = await readdir(dir);
  } catch {
    return [];
  }
  const subjects = [];
  for (const name of names.filter((item) => item.endsWith(".md")).sort()) {
    subjects.push(parseSubject(await readFile(join(dir, name), "utf8"), basename(name, ".md")));
  }
  return subjects;
}

/** date 所在的周期：{ cycle, week, weeks, aux } 或 null；aux 是周期页「- 辅助：」那一行冒号后的文字。 */
export async function currentCycle(vault, date) {
  const dir = join(vault, "wiki", "cycles");
  let names;
  try {
    names = await readdir(dir);
  } catch {
    return null;
  }
  for (const name of names.filter((item) => /^[A-Za-z0-9_-]+\.md$/.test(item) && item !== "route.md").sort()) {
    const text = await readFile(join(dir, name), "utf8");
    const cycle = parseCycle(text, `cycles/${name}`);
    if (!findCycle([cycle], date)) continue;
    const aux = /^-\s*辅助：\s*(.+)$/m.exec(text);
    return { cycle: cycle.cycle, week: weekOf(cycle, date), weeks: cycleWeeks(cycle), aux: aux ? aux[1].trim() : null };
  }
  return null;
}

/** 总进度要的全部：{ date, cycle, subjects: [... , main] }。 */
export async function listSubjects(vault, date) {
  const cycle = await currentCycle(vault, date);
  const subjects = (await loadSubjects(vault)).map((subject) => ({ ...subject, main: isMain(subject, cycle) }));
  return { date, cycle, subjects };
}

const SUBJECT_ID_RE = /^[a-z0-9][a-z0-9-]*$/;
const BAD_TITLE_RE = /[\[\]|]/;

function normalizeTitle(raw) {
  return String(raw ?? "").replace(/\s+/g, " ").trim();
}

function titleKey(title) {
  return title.replace(/\s+/g, "").toLowerCase();
}

function withinDir(child, parent) {
  return child === parent || child.startsWith(`${parent}${sep}`);
}

async function vaultReal(vault) {
  return realpath(vault).catch(() => resolve(vault));
}

async function checkDir(vaultRoot, dir, label) {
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
  if (!withinDir(real, vaultRoot)) throw new Error(`${label}指向库外，拒绝写入：${dir}`);
  return true;
}

async function checkTarget(vaultRoot, file, label) {
  let info;
  try {
    info = await lstat(file);
  } catch (error) {
    if (error && error.code === "ENOENT") return false;
    throw error;
  }
  if (info.isSymbolicLink()) throw new Error(`${label}是符号链接，拒绝写入：${file}`);
  const real = await realpath(file);
  if (!withinDir(real, vaultRoot)) throw new Error(`${label}指向库外，拒绝写入：${file}`);
  return true;
}

async function prepareSubjectsDir(vault) {
  const vaultAbs = resolve(vault);
  if (!existsSync(vaultAbs)) throw new Error(`库根目录不存在：${vaultAbs}`);
  const rootReal = await vaultReal(vaultAbs);
  const wiki = join(vaultAbs, "wiki");
  const subjects = join(wiki, "subjects");
  await checkDir(rootReal, wiki, "wiki 目录");
  await checkDir(rootReal, subjects, "科目目录");
  const indexFile = join(wiki, "index.md");
  if (existsSync(wiki)) await checkTarget(rootReal, indexFile, "wiki/index.md");
  if (!existsSync(subjects)) await mkdir(subjects, { recursive: true });
  await checkDir(rootReal, wiki, "wiki 目录");
  await checkDir(rootReal, subjects, "科目目录");
  return { vaultAbs, rootReal, subjects, indexFile };
}

async function availableId(subjectsDir, id) {
  const file = join(subjectsDir, `${id}.md`);
  let info;
  try {
    info = await lstat(file);
  } catch (error) {
    if (error && error.code === "ENOENT") return true;
    throw error;
  }
  if (info.isSymbolicLink()) throw new Error(`科目页是符号链接，拒绝写入：${file}`);
  return false;
}

async function chooseId(subjectsDir, title, today) {
  let base = null;
  if (/^[A-Za-z0-9 -]+$/.test(title)) {
    const slug = title.toLowerCase().replace(/ /g, "-");
    if (SUBJECT_ID_RE.test(slug)) base = slug;
  }
  if (base !== null) {
    for (let n = 1; ; n += 1) {
      const candidate = n === 1 ? base : `${base}-${n}`;
      if (await availableId(subjectsDir, candidate)) return candidate;
    }
  }
  const date = today.replace(/-/g, "");
  for (let n = 1; ; n += 1) {
    const candidate = `subject-${date}-${n}`;
    if (await availableId(subjectsDir, candidate)) return candidate;
  }
}

function renderSubjectPage(title) {
  return `---\nroute: 路线外\nrelated: []\n---\n\n# ${title}\n\n## Materials\n\n## Courses\n`;
}

function addIndexLine(text, id, title) {
  const line = `- [[subjects/${id}]] - ${title}`;
  const lines = text.split("\n");
  if (lines.includes(line)) return null;
  let lastSubject = -1;
  for (let index = 0; index < lines.length; index += 1) {
    if (lines[index].trimStart().startsWith("- [[subjects/")) lastSubject = index;
  }
  let at;
  if (lastSubject !== -1) {
    at = lastSubject + 1;
  } else {
    const heading = lines.findIndex((item) => /^##\s+科目\s*$/.test(item.trim()));
    if (heading === -1) return null;
    at = heading + 1;
    while (at < lines.length - 1 && lines[at].trim() === "") at += 1;
  }
  lines.splice(at, 0, line, ...(/^#/.test(lines[at] ?? "") ? [""] : []));
  return lines.join("\n");
}

export async function createSubject(vault, rawTitle, today = localToday()) {
  const title = normalizeTitle(rawTitle);
  if (title === "") throw new Error("科目名不能为空");
  if (title.length > 60) throw new Error(`科目名最多 60 个字（现在 ${title.length} 个）`);
  if (BAD_TITLE_RE.test(title)) throw new Error("科目名里不能有 [、] 或 |");
  if (!isValidDate(today)) throw new Error(`--today 必须是 YYYY-MM-DD，收到 ${today}`);
  const vaultAbs = resolve(vault);
  if (!existsSync(vaultAbs)) throw new Error(`库根目录不存在：${vaultAbs}`);
  const existing = await loadSubjects(vaultAbs);
  const key = titleKey(title);
  const same = existing.find((item) => titleKey(item.title) === key);
  if (same) return { ok: true, id: same.slug, title: same.title, created: false };
  const dir = await prepareSubjectsDir(vaultAbs);
  const id = await chooseId(dir.subjects, title, today);
  const rel = `wiki/subjects/${id}.md`;
  const file = join(vaultAbs, rel);
  await checkTarget(dir.rootReal, file, `科目页 ${rel}`);
  await writeFile(file, renderSubjectPage(title), { encoding: "utf8", flag: "wx" });
  let indexRel = null;
  if (existsSync(dir.indexFile)) {
    const before = await readFile(dir.indexFile, "utf8");
    const after = addIndexLine(before, id, title);
    if (after !== null) {
      await writeFile(dir.indexFile, after, "utf8");
      indexRel = "wiki/index.md";
    }
  }
  const paths = [rel, ...(indexRel === null ? [] : [indexRel])];
  const jj = jjCommit(vaultAbs, `新建科目 ${title}`, paths);
  return { ok: true, id, title, created: true, jj };
}

// ---- CLI ----

function localToday() {
  const now = new Date();
  const pad = (n) => String(n).padStart(2, "0");
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

function fail(message) {
  process.stderr.write(`subjects: ${message}\n`);
  process.exit(1);
}

function usage() {
  return [
    "用法：",
    "  node subjects.mjs list <vault> [--date YYYY-MM-DD] [--json]",
    "  node subjects.mjs create <vault> --title <科目名> [--today YYYY-MM-DD] [--json]",
    "  node subjects.mjs rename <vault> --id <id> --title <新名> [--short <短名>] --backup <目录> [--json]",
  ].join("\n");
}

function parseCli(argv) {
  const positional = [];
  const flags = {};
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (!arg.startsWith("--")) {
      positional.push(arg);
      continue;
    }
    const key = arg.slice(2);
    if (key === "json" || key === "help") {
      flags[key] = true;
      continue;
    }
    if (key === "date" || key === "today" || key === "title" || key === "id" || key === "short" || key === "backup" || key === "restore") {
      const value = argv[i + 1];
      if (value === undefined) throw new Error(`--${key} 缺少值`);
      flags[key] = value;
      i += 1;
      continue;
    }
    throw new Error(`未知参数：${arg}`);
  }
  return { positional, flags };
}

async function main() {
  let parsed;
  try {
    parsed = parseCli(process.argv.slice(2));
  } catch (error) {
    fail(error instanceof Error ? error.message : String(error));
  }
  const { positional, flags } = parsed;
  const [command, vault] = positional;
  if (flags.help || !command) {
    process.stdout.write(`${usage()}\n`);
    return;
  }
  if (command !== "list" && command !== "create" && command !== "rename") fail(`未知命令：${command}\n${usage()}`);
  if (!vault) fail(`缺少库根目录\n${usage()}`);
  let result;
  if (command === "list") {
    const date = flags.date ?? localToday();
    if (!isValidDate(date)) fail(`--date 必须是 YYYY-MM-DD，收到 ${date ?? "（空）"}`);
    try {
      result = await listSubjects(vault, date);
    } catch (error) {
      fail(error instanceof Error ? error.message : String(error));
    }
    if (flags.json) {
      process.stdout.write(`${JSON.stringify(result)}\n`);
      return;
    }
    const lines = [result.cycle ? `${result.cycle.cycle} · 第 ${result.cycle.week} / ${result.cycle.weeks} 周` : `${date} 不在任何周期内`];
    for (const subject of result.subjects) {
      lines.push(`${subject.main ? "主项" : "    "} ${subject.title}  课程 ${subject.courses.length} · 资料 ${subject.materials.length}`);
    }
    process.stdout.write(`${lines.join("\n")}\n`);
    return;
  }
  if (command === "rename") {
    if (flags.id === undefined) fail(`rename 需要 --id <id>\n${usage()}`);
    if (flags.title === undefined && flags.restore === undefined) fail(`rename 需要 --title <新名>\n${usage()}`);
    if (flags.backup === undefined) fail(`rename 需要 --backup <目录>\n${usage()}`);
    let restore = null;
    if (flags.restore !== undefined) {
      try {
        restore = JSON.parse(flags.restore);
      } catch {
        fail("--restore 不是合法 JSON");
      }
    }
    try {
      result = await renameSubject(vault, {
        id: flags.id,
        title: flags.title,
        short: flags.short,
        backup: flags.backup,
        restore,
      });
    } catch (error) {
      fail(error instanceof Error ? error.message : String(error));
    }
    if (flags.json) {
      process.stdout.write(`${JSON.stringify(result)}\n`);
      return;
    }
    process.stdout.write(result.changed ? `已改名 ${result.before.title} → ${result.after.title}（${result.id}）\n` : "名字没有变化\n");
    return;
  }
  if (flags.title === undefined) fail(`create 需要 --title <科目名>\n${usage()}`);
  const today = flags.today ?? localToday();
  if (!isValidDate(today)) fail(`--today 必须是 YYYY-MM-DD，收到 ${today ?? "（空）"}`);
  try {
    result = await createSubject(vault, flags.title, today);
  } catch (error) {
    fail(error instanceof Error ? error.message : String(error));
  }
  if (flags.json) {
    process.stdout.write(`${JSON.stringify(result)}\n`);
    return;
  }
  process.stdout.write(
    result.created ? `已新建科目 ${result.title}（${result.id}）\n` : `已有科目 ${result.title}（${result.id}）\n`,
  );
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
