#!/usr/bin/env node
// Xuegen 课程状态文件维护：只读锁、完整性校验、看板生成。
// 无第三方依赖。解析逻辑在共享的 course-parse.mjs，本脚本只管锁、校验与看板。
// 用法：
//   node course-state.mjs lock <file...>            设为只读 0444
//   node course-state.mjs unlock <file...>          临时放开为 0644（写入前）
//   node course-state.mjs verify <coursesDir> [看板文件] [--json]   校验锁、标记与必要段落；看板是否过期
//   node course-state.mjs dashboard <coursesDir> <outFile> 生成只读看板
//   node course-state.mjs list <coursesDir> [--json]       列出课程结构化状态
import { readFile, readdir, writeFile, stat, chmod, mkdir } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { listCourses, progressOf, toListEntry, STATE_MARKER, weekProgressOf } from "./course-parse.mjs";
import { doneValue, parseDoneIds } from "./done-ids.mjs";
import { scheduledLessonIds } from "./course-schedule.mjs";

const READONLY_MODE = 0o444;
const WRITABLE_MODE = 0o644;
const DASHBOARD_MARKER = "xuegen:courses-dashboard";

function fail(message) {
  process.stderr.write(`course-state: ${message}\n`);
  process.exit(1);
}

function localDate() {
  const now = new Date();
  const pad = (n) => String(n).padStart(2, "0");
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

/** 任务完成数展示为 `已核实/总数`。 */
function progress(tasks) {
  const { done, total } = progressOf(tasks);
  return `${done}/${total}`;
}

function weekProgress(course) {
  const { done, total } = weekProgressOf(course);
  return `${done}/${total}`;
}

function currentWeekOf(course) {
  return course.currentWeek;
}

/** 上次记录的展示文本：只用日期（保持看板与 dashboard 既有输出）。 */
function lastRecordLabel(record) {
  return record ? record.date : null;
}

function cell(text) {
  return (text ?? "—").replace(/\|/g, "\\|").replace(/\n/g, " ").trim() || "—";
}

function flagValue(args, name) {
  const index = args.indexOf(name);
  return index === -1 ? null : (args[index + 1] ?? null);
}

function renderDashboard(courses, date) {
  const body = [];
  body.push(`共 ${courses.length} 门课程。状态源：\`wiki/courses/<slug>.md\`（只读锁）。`);
  body.push("");
  body.push("| 课程 | 当前周 | 本周 | 总目标 | 上次记录 | 下次起点 |");
  body.push("|---|---|---|---|---|---|");
  for (const course of courses) {
    body.push(
      `| [[courses/${course.slug}\\|${cell(course.title)}]] | ${cell(currentWeekOf(course))} | ${weekProgress(course)} | ${progress(course.overall)} | ${cell(lastRecordLabel(course.lastRecord) ?? "未记录")} | ${cell(course.nextSession)} |`,
    );
  }
  body.push("");
  body.push("> 数字是「已核实的计划项」，不是掌握率。勾选只由收课流程按证据写入。");
  body.push("");
  for (const course of courses) {
    body.push(`## ${course.title}`, "");
    body.push(`- 状态源：[[courses/${course.slug}]]`);
    body.push(`- 当前周：${cell(currentWeekOf(course))}`);
    body.push(`- 本周安排：${cell(course.weekLabel)}`);
    body.push("");
    body.push(`### 本周活动（${weekProgress(course)}）`, "");
    if (course.week.length === 0) body.push("- （本周未安排活动）");
    for (const task of course.week) body.push(`- [${task.done ? "x" : " "}] ${task.label}`);
    body.push("");
    body.push(`### 总目标（${progress(course.overall)}）`, "");
    if (course.overall.length === 0) body.push("- （总目标未设定）");
    for (const task of course.overall) body.push(`- [${task.done ? "x" : " "}] ${task.label}`);
    body.push("");
  }
  return [
    `<!-- ${DASHBOARD_MARKER} — 由 course-state.mjs 从 wiki/courses/*.md 生成（只读锁 0444）。勿手工编辑；请改状态源后重新生成。-->`,
    "",
    `# 课程看板`,
    ``,
    `Last updated: ${date}`,
    ...body,
  ].join("\n");
}

function stripDate(text) {
  return text
    .split("\n")
    .filter((line) => !line.startsWith("Last updated:"))
    .join("\n");
}

/**
 * 读取课程目录；没有状态文件时报错退出。
 * `requireMarker` 为 false 时连缺标记的页也读进来（verify 用：缺标记要报出来，而不是静默跳过）。
 */
async function loadCourses(dir, options = {}) {
  const courses = await listCourses(dir, options);
  if (courses.length === 0) fail(`no course state files in ${dir}`);
  return courses;
}

async function mode(file) {
  return (await stat(file)).mode & 0o777;
}

async function setMode(files, wanted) {
  for (const file of files) {
    const target = resolve(file);
    const directory = (await stat(target)).isDirectory();
    // 目录用 555/755：目录可写时，只读文件仍能被删除。
    const mode = directory ? (wanted === READONLY_MODE ? 0o555 : 0o755) : wanted;
    await chmod(target, mode);
    process.stdout.write(`${file} → ${mode.toString(8)}\n`);
  }
}

/**
 * 结构化问题：{ slug, kind, detail }。kind 是枚举词（dir-writable / not-readonly /
 * no-marker / missing-section / no-week / board-missing / board-stale / board-not-readonly），
 * slug 是课程 slug（目录与看板问题为 null），detail 是给界面看的说明、不含路径。
 * 人类可读输出由 legacyLine 按 kind 拼回原来的句子（stderr 文案不变，机器消费走 --json）。
 */
function legacyLine(problem, ctx) {
  const file = problem.slug === null ? null : join(ctx.coursesDir, `${problem.slug}.md`);
  switch (problem.kind) {
    case "dir-writable":
      return `${ctx.coursesDir} 目录可写（${ctx.dirMode.toString(8)}），状态文件可被删除；应为 555`;
    case "not-readonly":
      return `${file} 权限为 ${ctx.fileModes.get(problem.slug).toString(8)}，应为 444（人为可写）`;
    case "no-marker":
      return `${file} 缺少 ${STATE_MARKER} 标记`;
    case "missing-section":
      return `${file} 缺少段落：${ctx.missingSections.get(problem.slug).join(", ")}`;
    case "no-week":
      return `${file} Key Facts 缺少「- 当前周：」`;
    case "board-missing":
      return `${ctx.dashboardFile} 不存在`;
    case "board-stale":
      return `${ctx.dashboardFile} 与状态源不一致（看板过期）`;
    case "board-not-readonly":
      return `${ctx.dashboardFile} 权限为 ${ctx.dashMode.toString(8)}，应为 444`;
    default:
      return problem.detail;
  }
}

function learningRecordLines(text) {
  const lines = text.split("\n");
  const start = lines.findIndex((line) => /^##\s+Learning Record\s*$/.test(line.trim()));
  if (start === -1) return [];
  const end = lines.findIndex((line, index) => index > start && /^##\s/.test(line));
  return lines.slice(start + 1, end === -1 ? lines.length : end);
}
async function archiveProblems(course, coursesDir, file) {
  const problems = [];
  const text = await readFile(file, "utf8");
  const knownIds = scheduledLessonIds(text);
  const formatRe = new RegExp(`^- 归档：(\\d{4}) 年 (\\d{1,2}) 月的收课记录见 \\[\\[courses/${course.slug}/records/(\\d{4}-\\d{2})\\]\\] · 完成：.*$`);
  const archiveIds = new Set();
  for (const raw of learningRecordLines(text)) {
    const line = raw.trim();
    if (!line.startsWith("- 归档：")) continue;
    const match = formatRe.exec(line);
    if (!match || match[1] !== match[3].slice(0, 4) || Number(match[2]) !== Number(match[3].slice(5, 7))) {
      problems.push({ slug: course.slug, kind: "archive-format", detail: `归档行格式不对：${line}` });
    }
    const done = /完成[:：]\s*(.+)$/.exec(line);
    if (done) for (const id of parseDoneIds(done[1], knownIds)) archiveIds.add(id);
  }
  const recordsDir = join(coursesDir, course.slug, "records");
  const names = await readdir(recordsDir).catch(() => []);
  for (const name of names.filter((item) => /^\d{4}-\d{2}\.md$/.test(item)).sort()) {
    const recordText = await readFile(join(recordsDir, name), "utf8").catch(() => "");
    const monthIds = new Set();
    for (const raw of recordText.split("\n")) {
      const value = doneValue(raw);
      if (value === null) continue;
      for (const id of parseDoneIds(value, knownIds)) monthIds.add(id);
    }
    for (const id of monthIds) {
      if (!archiveIds.has(id)) {
        problems.push({ slug: course.slug, kind: "archive-missing", detail: `归档行漏了 ${id}（见 records/${name}）` });
      }
    }
  }
  return problems;
}

async function verify(coursesDir, dashboardFile, json = false, today = localDate()) {
  const problems = [];
  // legacyLine 重组原句用的上下文（权限位、缺哪些段落）。
  const ctx = { coursesDir, dashboardFile, fileModes: new Map(), missingSections: new Map(), dirMode: 0, dashMode: 0 };
  // 缺标记的页也要读进来：否则删掉标记的课会被 listCourses 静默过滤，verify 报不出「缺少标记」。
  const courses = await loadCourses(coursesDir, { requireMarker: false, today });
  ctx.dirMode = await mode(coursesDir);
  if (ctx.dirMode & 0o222) {
    problems.push({ slug: null, kind: "dir-writable", detail: "课程目录可写，应为只读" });
  }
  for (const course of courses) {
    const file = join(coursesDir, `${course.slug}.md`);
    const fileMode = await mode(file);
    ctx.fileModes.set(course.slug, fileMode);
    ctx.missingSections.set(course.slug, course.missingSections);
    if (fileMode !== READONLY_MODE) {
      problems.push({ slug: course.slug, kind: "not-readonly", detail: "课程页不是只读（应为只读）" });
    }
    if (!course.marked) {
      problems.push({ slug: course.slug, kind: "no-marker", detail: "缺少课程状态标记" });
    }
    if (course.missingSections.length) {
      problems.push({ slug: course.slug, kind: "missing-section", detail: `缺少段落：${course.missingSections.join("、")}` });
    }
    if (!course.currentWeek && !course.derivedWeek) {
      problems.push({ slug: course.slug, kind: "no-week", detail: "Key Facts 缺少「当前周」" });
    }
    problems.push(...(await archiveProblems(course, coursesDir, file)));
  }
  if (dashboardFile) {
    const expected = renderDashboard(courses, today);
    const actual = await readFile(dashboardFile, "utf8").catch(() => null);
    if (actual === null) {
      problems.push({ slug: null, kind: "board-missing", detail: "看板不存在" });
    } else {
      if (stripDate(actual) !== stripDate(expected)) {
        problems.push({ slug: null, kind: "board-stale", detail: "看板和课程页对不上（过期）" });
      }
      ctx.dashMode = await mode(dashboardFile);
      if (ctx.dashMode !== READONLY_MODE) {
        problems.push({ slug: null, kind: "board-not-readonly", detail: "看板不是只读" });
      }
    }
  }
  // --json：stdout 只写 {"problems":[…]}，有问题也退出 0（问题在 payload 里）；
  // 脚本自身出错（目录不存在等）照旧由 loadCourses fail 非零退出。
  if (json) {
    process.stdout.write(`${JSON.stringify({ problems }, null, 2)}\n`);
    return;
  }
  for (const course of courses) {
    process.stdout.write(
      `${course.slug}: ${course.title}｜${currentWeekOf(course) ?? "当前周？"}｜本周 ${weekProgress(course)}｜总目标 ${progress(course.overall)}｜上次记录 ${lastRecordLabel(course.lastRecord) ?? "—"}\n`,
    );
  }
  if (problems.length) {
    for (const problem of problems) process.stderr.write(`course-state: ${legacyLine(problem, ctx)}\n`);
    process.exit(1);
  }
  process.stdout.write("verify: OK（只读锁、标记、段落一致性均通过）\n");
}

async function listCommand(coursesDir, json, today = localDate()) {
  const courses = await listCourses(coursesDir, { today });
  const entries = [];
  for (const course of courses) {
    const file = join(coursesDir, `${course.slug}.md`);
    const changedAt = (await stat(file)).mtimeMs;
    entries.push({ ...toListEntry(course), changedAt: Math.floor(changedAt), file });
  }
  if (json) {
    process.stdout.write(`${JSON.stringify(entries, null, 2)}\n`);
    return;
  }
  if (entries.length === 0) {
    process.stdout.write("（无课程状态文件）\n");
    return;
  }
  for (const entry of entries) {
    process.stdout.write(
      `${entry.slug}｜${entry.title}｜${entry.weekLabel ?? "本周未设定"}｜本周 ${entry.week.done}/${entry.week.total}｜总目标 ${entry.overall.done}/${entry.overall.total}｜上次记录 ${entry.lastRecord ? `${entry.lastRecord.date}-${entry.lastRecord.seq}` : "—"}\n`,
    );
  }
}

const [command, ...args] = process.argv.slice(2);
if (!command) fail("用法：lock|unlock|verify|dashboard|list");

if (command === "lock" || command === "unlock") {
  if (args.length === 0) fail(`${command} 需要文件参数`);
  await setMode(args, command === "lock" ? READONLY_MODE : WRITABLE_MODE);
} else if (command === "list") {
  if (args.length === 0) fail("list 需要 courses 目录");
  await listCommand(resolve(args[0]), args.includes("--json"), flagValue(args, "--today") ?? localDate());
} else if (command === "verify") {
  const positional = args.filter((arg, index) => !arg.startsWith("--") && !(args[index - 1] ?? "").startsWith("--"));
  if (positional.length === 0) fail("verify 需要 courses 目录");
  await verify(
    resolve(positional[0]),
    positional[1] ? resolve(positional[1]) : null,
    args.includes("--json"),
    flagValue(args, "--today") ?? localDate(),
  );
} else if (command === "dashboard") {
  if (args.length < 2) fail("dashboard 需要 courses 目录与输出文件");
  const today = flagValue(args, "--today") ?? localDate();
  const courses = await loadCourses(resolve(args[0]), { today });
  const outFile = resolve(args[1]);
  const text = renderDashboard(courses, today);
  await mkdir(dirname(outFile), { recursive: true });
  await chmod(outFile, WRITABLE_MODE).catch(() => {});
  await writeFile(outFile, text, "utf8");
  await chmod(outFile, READONLY_MODE);
  process.stdout.write(
    `${outFile}（${courses.length} 门课程：${courses.map((course) => `${course.slug} 本周 ${weekProgress(course)}`).join("，")}）\n`,
  );
} else {
  fail(`未知命令：${command}`);
}
