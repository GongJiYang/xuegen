#!/usr/bin/env node
// Xuegen 收课/计划事务：在库外暂存目录里改课程页等文件，校验通过后一次性提交进库。
// 两个入口走同一台事务机：课程会话的 course_close（kind=close，收课）与总控的
// course_plan（kind=plan，建课/改计划）。无第三方依赖。设计见 docs/platform/STAGE3-DESIGN.md
// 与 docs/platform/TIDY-1110.md §1。
//   node course-close.mjs stage   <vault> <slug> --workspace <工作区> [--kind plan] [--new --subject <科目id>] [--today YYYY-MM-DD] [--json]
//   node course-close.mjs add     <暂存目录> <库内相对路径> [--json]
//   node course-close.mjs archive <暂存目录> [--keep N] [--json]
//   node course-close.mjs check   <暂存目录> [--json]
//   node course-close.mjs commit  <暂存目录> [--label 收课|存档点|偏好|讲义|自报] [--json]
//   node course-close.mjs abort   <暂存目录>
//   node course-close.mjs after-read <暂存目录> --label <标签> --pages <页码> --date YYYY-MM-DD [--json]
//   node course-close.mjs schedule <暂存目录> --lessons <课次清单> [--start --end --rest --days --extra --reviews --elastic] [--json]
//   node course-close.mjs brief   <vault> <slug> --workspace <工作区> [--today YYYY-MM-DD] [--lesson <id>] [--json]
//   node course-close.mjs shift   <vault> <slug> --workspace <工作区> [--today YYYY-MM-DD] [--end YYYY-MM-DD] [--json]
//   node course-close.mjs compact <vault> <slug> --workspace <工作区> [--today YYYY-MM-DD] [--keep-dates] [--json]
//   node course-close.mjs undo    <vault> <slug> --workspace <工作区> [--json]
//   node course-close.mjs recover <vault> --workspace <工作区> [--json]
//   node course-close.mjs snapshot <暂存目录> <报告相对路径> <PNG相对路径> [--json]
//
// 落盘可靠性：写临时文件后 fsync 再 rename。Node 的 fsync/FileHandle.sync() 在 macOS 上
// 由 libuv uv__fs_fsync（src/unix/fs.c）实现：__APPLE__ 分支先 fcntl(F_FULLFSYNC)，
// 不支持时退回 F_BARRIERFSYNC、再退回 fsync()，因此 sync 即「刷到持久存储」。
import { execFileSync } from "node:child_process";
import {
  chmodSync,
  existsSync,
  lstatSync,
  mkdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { fail } from "./close/fail.mjs";
import { completedIds, readSchedule } from "./course-schedule.mjs";
import { archiveRecords, KEEP_RECORDS } from "./close/archive.mjs";
import { closeBrief, openBrief } from "./close/brief.mjs";
import { gatherCloseWarnings } from "./close/warnings.mjs";
import { endStaged, localTime } from "./close/end.mjs";
import { addedCompletedIds, checkSelfReport, isOwned, isSafeRelPath } from "./close/rules.mjs";
import { addAfterRead, COURSE_AFTER_FOLLOWERS } from "../reading/shelf-after.mjs";
import { BOARD_RELS, refreshBoard } from "./close/board.mjs";
import {
  diffEntries,
  guardLaterChanges,
  isJjRepo,
  jj,
  jjCommit,
} from "./close/jj.mjs";
import { restoreFiles as restoreFromRev } from "./close/restore.mjs";
import {
  cloneInto,
  localDate,
  lockCourse,
  recoverInternal,
  sha256,
  WRITABLE_FILE,
} from "./close/durable.mjs";
import {
  commitInternal,
  escapeRegExp,
  gatherCheck,
  loadManifest,
  saveManifest,
  compactStaged,
  stageInternal,
  shiftStaged,
  walkStaged,
  workspaceOf,
} from "./close/staging.mjs";

// 转出给现有测试（import 路径不变，实现已搬入 close/ 各模块）。
export {
  bookOf,
  checkAfterReadSection,
  checkAppendOnly,
  checkConceptPage,
  checkCoursePage,
  checkNoDeletedLines,
  checkNoNewAfterReadLines,
  checkSubjectPreference,
  isOwned,
  isSafeRelPath,
  ownedPrefixes,
  planCheck,
  stagingName,
  subjectOf,
} from "./close/rules.mjs";
export { withWritable } from "./close/durable.mjs";
export { parseDiffEntries } from "./close/jj.mjs";

// ---- 命令 ----

async function cmdStage(vaultArg, slug, flags, json) {
  const vault = resolve(vaultArg ?? fail("stage 需要 <vault>"));
  const workspace = resolve(flags.workspace ?? fail("stage 需要 --workspace <工作区>"));
  if (!slug) fail("stage 需要 <slug>");
  if (flags.today && !/^\d{4}-\d{2}-\d{2}$/.test(flags.today)) fail("--today 要写成 YYYY-MM-DD");
  const kind = flags.kind ?? "close";
  const staging = stageInternal(vault, slug, workspace, {
    kind,
    isNew: flags.new === true,
    subject: flags.subject ?? null,
  });
  if (kind === "close") {
    let brief = null;
    let briefError;
    try {
      brief = await closeBrief(staging, loadManifest(staging), flags.today ?? localDate());
    } catch (error) {
      briefError = error instanceof Error ? error.message : String(error);
    }
    if (brief !== null) {
      const manifest = loadManifest(staging);
      manifest.outlineCount = brief.outline?.items?.length ?? 0;
      saveManifest(staging, manifest);
    }
    if (json) {
      const out = brief === null ? { staging, brief, briefError } : { staging, brief };
      process.stdout.write(`${JSON.stringify(out)}\n`);
      return;
    }
  }
  process.stdout.write(json ? `${JSON.stringify({ staging })}\n` : `${staging}\n`);
}

/** add 的事务内核：校验路径归属与存在性、复制进暂存、记 manifest.base 并落盘。 */
function addInternal(staging, manifest, rel) {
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

function cmdAdd(stagingArg, rel, json) {
  const staging = resolve(stagingArg ?? fail("add 需要 <暂存目录>"));
  if (!rel) fail("add 需要 <库内相对路径>");
  recoverInternal(workspaceOf(staging));
  const manifest = loadManifest(staging);
  addInternal(staging, manifest, rel);
  process.stdout.write(json ? `${JSON.stringify({ added: rel })}\n` : `已暂存 ${rel}\n`);
}

/**
 * 收课归档（issue「收课提速」）：Learning Record 只留最新 keep 条，更早的整块原样
 * 挪进 records/YYYY-MM.md 并写好归档行。库里已有的归档文件经 add 同一套校验复制进
 * 暂存、记 manifest.base——不直接动正式库，随后照常 check/commit。
 */
function archiveStaging(staging, keep) {
  const manifest = loadManifest(staging);
  if ((manifest.kind ?? "close") !== "close") fail("archive 只用于收课暂存");
  const out = archiveRecords(staging, manifest, {
    keep,
    addToStaging: (rel) => addInternal(staging, manifest, rel),
  });
  saveManifest(staging, manifest);
  return out;
}

function cmdArchive(stagingArg, flags, json) {
  const staging = resolve(stagingArg ?? fail("archive 需要 <暂存目录>"));
  recoverInternal(workspaceOf(staging));
  const keep = Number(flags.keep ?? KEEP_RECORDS);
  if (!Number.isInteger(keep) || keep < 0) fail("--keep 要是非负整数");
  const out = archiveStaging(staging, keep);
  if (json) {
    process.stdout.write(`${JSON.stringify(out)}\n`);
  } else if (out.moved.length === 0) {
    process.stdout.write("不用归档\n");
  } else {
    process.stdout.write(`已归档 ${out.moved.length} 条：${out.moved.join("、")}\n`);
  }
}

async function cmdCheck(stagingArg, json) {
  const staging = resolve(stagingArg ?? fail("check 需要 <暂存目录>"));
  recoverInternal(workspaceOf(staging));
  const { manifest, result } = gatherCheck(staging);
  // warnings 是提醒不是校验（收课暂存才有）：不挡提交、不影响 ok。
  const warnings =
    (manifest.kind ?? "close") === "close" ? await gatherCloseWarnings(staging, manifest) : [];
  if (json) {
    process.stdout.write(`${JSON.stringify({ ...result, warnings }, null, 2)}\n`);
  } else {
    for (const problem of result.problems) {
      process.stdout.write(`${problem.path}: [${problem.kind}] ${problem.detail}\n`);
    }
    for (const change of result.changes) {
      process.stdout.write(`${change.action === "create" ? "新增" : "修改"} ${change.path}\n`);
    }
    for (const warning of warnings) {
      process.stdout.write(`提醒：${warning}\n`);
    }
    process.stdout.write(result.ok ? `check: 通过，${result.changes.length} 个文件待提交\n` : "check: 未通过\n");
  }
  if (!result.ok) process.exit(1);
}

function cmdCommit(stagingArg, rawLabel, json) {
  const staging = resolve(stagingArg ?? fail("commit 需要 <暂存目录>"));
  recoverInternal(workspaceOf(staging));
  const manifest = loadManifest(staging);
  const kind = manifest.kind ?? "close";
  const label = kind === "plan" ? planCommitLabel(staging, manifest, rawLabel) : commitLabel(rawLabel);
  const out = commitInternal(staging, label);
  if (json) {
    process.stdout.write(`${JSON.stringify(out, null, 2)}\n`);
  } else {
    for (const change of out.changes) {
      process.stdout.write(`${change.action === "create" ? "新增" : "修改"} ${change.path}\n`);
    }
    process.stdout.write(`已提交（jj: ${out.jj}）\n`);
    if (out.board !== "ok") process.stdout.write(`看板未刷新：${out.board}\n`);
  }
}

const COMMIT_LABELS = ["收课", "下课", "存档点", "偏好", "讲义"];

function commitLabel(raw) {
  if (raw === undefined) return "收课";
  if (!COMMIT_LABELS.includes(raw)) fail("--label 只能是 收课、下课、存档点、偏好 或 讲义");
  return raw;
}

/** 暂存里本科目 `wiki/courses/<slug>/records/*.md` 的全文（自报时用来核对「原样挪走」）。 */
function stagedArchiveTexts(staging, slug) {
  const prefix = `wiki/courses/${slug}/records/`;
  return walkStaged(staging)
    .filter((entry) => !entry.symlink && entry.path.startsWith(prefix) && entry.path.endsWith(".md"))
    .sort((a, b) => a.path.localeCompare(b.path, "zh-Hans-CN"))
    .map((entry) => readFileSync(join(staging, entry.path), "utf8"));
}

/**
 * 计划暂存的提交名与「自报」校验：不带 --label 记「计划」，但那时课程页不许新加
 * 完成 id——勾掉课次只能走自报（jj 记「自报 <slug> <日期>」，plan-undo 能撤）。
 * --label 自报 由 checkSelfReport 保证既勾了新课次、又新加了一条标题含「自报」的
 * Learning Record 记录，且旧记录原样没动（按归档规则整块挪进 records 的除外）；暂存里
 * 没有课程页时无法证明这些，直接拒（不许记一个空的自报提交）。
 * 只改科目页/index/log 的计划照旧记「计划」。
 * 所有 fail 都在 commitInternal 之前：库不动、暂存留着。
 */
function planCommitLabel(staging, manifest, rawLabel) {
  if (rawLabel !== undefined && rawLabel !== "自报") {
    fail("计划暂存的提交只能不带 --label（记「计划」）或 --label 自报");
  }
  const rel = `wiki/courses/${manifest.slug}.md`;
  const stagedFile = join(staging, rel);
  if (!existsSync(stagedFile) || !statSync(stagedFile).isFile()) {
    // 没有课程页就没有「新勾的课次」可证明，自报在这里一定不成立。
    if (rawLabel === "自报") fail("自报要改课程页：暂存里没有课程页");
    return "计划";
  }
  const stagedText = readFileSync(stagedFile, "utf8");
  const vaultFile = join(manifest.vault, rel);
  const baseText =
    existsSync(vaultFile) && statSync(vaultFile).isFile() ? readFileSync(vaultFile, "utf8") : null;
  if (rawLabel === "自报") {
    // 技能规定：学习记录超过 2 条时，自报要把最早那条原样挪进当月 records。那些块会从
    // 课程页消失，所以把暂存里本科目 records 文件的全文一并交给 checkSelfReport 比对。
    const archivedTexts = stagedArchiveTexts(staging, manifest.slug);
    const problems = checkSelfReport(baseText, stagedText, archivedTexts);
    if (problems.length > 0) fail(problems.join("；"));
    return "自报";
  }
  const added = addedCompletedIds(baseText, stagedText);
  if (added.length > 0) {
    fail(`这次改动勾掉了课次 ${added.join("、")}：按用户自报勾选要用 --label 自报，并写一条自报记录`);
  }
  return "计划";
}

function cmdAbort(stagingArg) {
  const staging = resolve(stagingArg ?? fail("abort 需要 <暂存目录>"));
  recoverInternal(workspaceOf(staging));
  if (!existsSync(staging)) fail(`暂存目录不存在：${staging}`);
  if (existsSync(join(staging, "committed"))) fail(`这次收课已提交，不能 abort（要回退用 undo）`);
  rmSync(staging, { recursive: true });
  process.stdout.write(`已删除暂存目录：${staging}\n`);
}

function cmdUndo(vaultArg, slug, workspaceArg, json) {
  const vault = resolve(vaultArg ?? fail("undo 需要 <vault>"));
  const workspace = resolve(workspaceArg ?? fail("undo 需要 --workspace <工作区>"));
  recoverInternal(workspace);
  if (!isJjRepo(vault)) fail("撤销需要库在 jj 下");
  if (!slug) fail("undo 需要 <slug>");
  // 只用 glob 会把 slug 前缀相同的另一门课（epp 与 epp-advanced）当成自己。
  let listed;
  try {
    listed = jj(
      [
        "log",
        "-r",
        '(description(glob:"收课 *") | description(glob:"下课 *")) & ::@',
        "--no-graph",
        "-T",
        'json(description) ++ "\\t" ++ commit_id ++ "\\n"',
      ],
      vault,
    );
  } catch (error) {
    fail(`jj log 失败：${error instanceof Error ? error.message : error}`);
  }
  const own = new RegExp(`^(收课|下课) ${escapeRegExp(slug)} (\\d{4}-\\d{2}-\\d{2})\\s*$`);
  let id = null;
  let originalDate = null;
  for (const line of listed.split("\n")) {
    if (line.trim() === "") continue;
    const [descriptionJson, commitId] = line.split("\t");
    if (commitId === undefined) continue;
    let description;
    try {
      description = JSON.parse(descriptionJson);
    } catch {
      continue;
    }
    const match = own.exec(description);
    if (!match) continue;
    id = commitId.trim();
    originalDate = match[2];
    break;
  }
  if (!id) fail(`没有找到这门课的收课提交：${slug}`);
  let entries;
  try {
    entries = diffEntries(vault, id);
  } catch (error) {
    fail(`jj diff 失败：${error instanceof Error ? error.message : error}`);
  }
  // 那次收课新建的页面（状态 A）留着不动：Anki 里的卡不删，库与 Anki 要对得上，
  // 删不删由用户决定。其余（修改、删除、改名涉及的路径）恢复到提交前。
  // 看板文件不算「改过的文件」（BOARD_RELS，见上方注释）。
  const contentEntries = entries
    .map((entry) => ({ status: entry.status, paths: entry.paths.filter((path) => !BOARD_RELS.has(path)) }))
    .filter((entry) => entry.paths.length > 0);
  const addedPaths = [
    ...new Set(contentEntries.filter((entry) => entry.status === "A").flatMap((entry) => entry.paths)),
  ];
  const isNewArchive = (path) => path.startsWith(`wiki/courses/${slug}/records/`) && path.endsWith(".md");
  const keptNew = addedPaths.filter((path) => !isNewArchive(path));
  const restoreFiles = [
    ...new Set([
      ...contentEntries.filter((entry) => entry.status !== "A").flatMap((entry) => entry.paths),
      ...addedPaths.filter(isNewArchive),
    ]),
  ];
  const newCards = keptNew.filter((path) => path.split("/").includes("flashcards"));
  // 收课之后同一批文件又被改过（提交或工作副本）就不能直接撤回，否则会盖掉那次改动。
  // 新建的页也要查：它们之后被改过同样拦下来（保持原行为）。
  guardLaterChanges(vault, slug, id, [...new Set([...keptNew, ...restoreFiles])]);
  // 只新建过文件时没有可恢复的东西：不调 jj restore、不提交，直接输出。
  let jjResult = "skipped";
  let board = null;
  if (restoreFiles.length > 0) {
    restoreFromRev(vault, `${id}-`, restoreFiles);
    lockCourse(vault, slug, restoreFiles);
    board = refreshBoard(vault);
    jjResult = jjCommit(vault, `撤销收课 ${slug} ${originalDate}`, [...restoreFiles, ...board.paths]);
  }
  const out = {
    undone: id,
    restoreFiles,
    keptNew,
    newCards,
    jj: jjResult,
    board: board === null ? "skipped" : board.ok ? "ok" : board.error,
  };
  if (json) {
    process.stdout.write(`${JSON.stringify(out, null, 2)}\n`);
  } else {
    process.stdout.write(`已撤销收课提交 ${id}，恢复 ${restoreFiles.length} 个文件\n`);
    for (const path of keptNew) {
      process.stdout.write(`这次收课新建的页面（保留，可询问后删除）：${path}\n`);
    }
    if (out.board !== "ok" && out.board !== "skipped") process.stdout.write(`看板未刷新：${out.board}\n`);
  }
}

/** 截图渲染（render-snapshot.mjs）。在沙盒外跑：bash 里起不了 Chrome。 */
const SNAPSHOT_SCRIPT = join(dirname(fileURLToPath(import.meta.url)), "render-snapshot.mjs");

/** 逐日排期（course-schedule.mjs）。schedule 命令在暂存副本上跑它的 plan --write。 */
const SCHEDULE_SCRIPT = join(dirname(fileURLToPath(import.meta.url)), "course-schedule.mjs");

/** 从 course-schedule 的 stderr 取一行可读原因（去掉 `course-schedule:` 前缀）。 */
function scheduleReason(error) {
  const stderr = error && error.stderr ? String(error.stderr) : "";
  const lines = stderr
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line !== "");
  const line = lines.find((text) => /course-schedule:/.test(text)) ?? lines[0];
  if (line) return line.replace(/^course-schedule:\s*/, "");
  return error instanceof Error ? error.message : String(error);
}

/**
 * 计划暂存的排期：只允许 kind: plan 的暂存；在暂存里的课程页副本上跑
 * `course-schedule.mjs plan … --write`（沙盒外 Node 子进程）。--lessons 给相对
 * 路径时按暂存目录解析；脚本报错（课次多于上课日等）原样返回，暂存不动。
 */
function cmdSchedule(stagingArg, flags, json) {
  const staging = resolve(stagingArg ?? fail("schedule 需要 <暂存目录>"));
  recoverInternal(workspaceOf(staging));
  const manifest = loadManifest(staging);
  if ((manifest.kind ?? "close") !== "plan") fail("schedule 只能用在计划暂存（stage --kind plan）；收课顺延用 shift");
  if (existsSync(join(staging, "committed"))) fail("这次计划已提交，不能再排期（要改请重新 stage）");
  if (flags.lessons === undefined) fail("schedule 需要 --lessons <课次清单 JSON 文件>");
  const courseRel = `wiki/courses/${manifest.slug}.md`;
  const courseAbs = join(staging, courseRel);
  if (!existsSync(courseAbs) || !lstatSync(courseAbs).isFile()) fail(`暂存里没有课程页（先写好再排期）：${courseRel}`);
  const args = [SCHEDULE_SCRIPT, "plan", courseAbs, "--lessons", resolve(staging, flags.lessons)];
  for (const [flag, value] of [
    ["--start", flags.start],
    ["--end", flags.end],
    ["--rest", flags.rest],
    ["--days", flags.days],
    ["--extra", flags.extra],
    ["--reviews", flags.reviews],
  ]) {
    if (value !== undefined) args.push(flag, value);
  }
  if (flags.elastic === true) args.push("--elastic");
  args.push("--write");
  try {
    execFileSync(process.execPath, args, {
      env: { ...process.env, ELECTRON_RUN_AS_NODE: "1" },
      stdio: ["pipe", "pipe", "pipe"],
      timeout: 60000,
    });
  } catch (error) {
    fail(`排期失败：${scheduleReason(error)}`);
  }
  process.stdout.write(json ? `${JSON.stringify({ scheduled: courseRel })}\n` : `已把排期写进暂存课程页：${courseRel}\n`);
}

function cmdAfterRead(stagingArg, flags, json) {
  const staging = resolve(stagingArg ?? fail("after-read 需要 <暂存目录>"));
  recoverInternal(workspaceOf(staging));
  const manifest = loadManifest(staging);
  if (existsSync(join(staging, "committed"))) fail("这次收课已提交，不能再写课后读（要改请重新 stage）");
  const rel = `wiki/courses/${manifest.slug}.md`;
  const file = join(staging, rel);
  if (!existsSync(file) || !lstatSync(file).isFile()) fail("暂存里没有课程页：先 stage");
  if (flags.label === undefined) fail("after-read 需要 --label <标签>（课后读的范围，如 §1.1–1.4）");
  if (flags.pages === undefined) fail("after-read 需要 --pages <页码>（如 1–5、7–12）");
  if (flags.date === undefined) fail("after-read 需要 --date YYYY-MM-DD（排在哪天读）");
  let result;
  try {
    result = addAfterRead(
      readFileSync(file, "utf8").split("\n"),
      {
        label: flags.label,
        pages: flags.pages,
        course: manifest.slug,
        date: flags.date,
      },
      { followers: COURSE_AFTER_FOLLOWERS },
    );
  } catch (error) {
    fail(error instanceof Error ? error.message : String(error));
  }
  writeFileSync(file, result.body.join("\n"));
  const out = { course: manifest.slug, index: result.index, updated: result.updated };
  process.stdout.write(
    json ? `${JSON.stringify(out)}\n` : `课后读已写进暂存课程页 ${rel}（第 ${out.index} 条）\n`,
  );
}

/** 从 render-snapshot 的 stderr 取一行可读原因（去掉它自己的 `Snapshot failed:` 前缀）。 */
function snapshotReason(error) {
  const stderr = error && error.stderr ? String(error.stderr) : "";
  const lines = stderr.split("\n").map((line) => line.trim()).filter((line) => line !== "");
  const line = lines.find((text) => /Snapshot failed:/.test(text)) ?? lines[0];
  if (line) return line.replace(/^Snapshot failed:\s*/, "");
  return error instanceof Error ? error.message : String(error);
}

/**
 * 在暂存目录里生成收课截图：report 与 png 都是暂存内相对路径。png 必须是本课
 * snapshots/ 下的 .png；渲染失败时撤掉本次新建的目录，暂存里不留半张图。
 * 输出 { snapshot: png 相对路径 }。截图随后照常 check/commit。
 */
function cmdSnapshot(stagingArg, reportRel, pngRel, json) {
  const staging = resolve(stagingArg ?? fail("snapshot 需要 <暂存目录>"));
  recoverInternal(workspaceOf(staging));
  const manifest = loadManifest(staging);
  if (existsSync(join(staging, "committed"))) fail("这次收课已提交，不能再生成截图（要改请重新 stage）");
  if (!isSafeRelPath(reportRel)) fail(`报告路径不安全（只能是暂存目录内的相对路径）：${reportRel}`);
  if (!isSafeRelPath(pngRel)) fail(`截图路径不安全（只能是暂存目录内的相对路径）：${pngRel}`);
  if (!pngRel.endsWith(".png")) fail(`截图必须以 .png 结尾：${pngRel}`);
  const snapshotsPrefix = `wiki/courses/${manifest.slug}/snapshots/`;
  if (!isOwned(pngRel, manifest.slug, manifest.subject, manifest.kind ?? "close", manifest.book ?? null)) {
    fail(`截图不属于本课：${pngRel}`);
  }
  if (!pngRel.startsWith(snapshotsPrefix)) fail(`截图必须放在 ${snapshotsPrefix} 下：${pngRel}`);
  const reportAbs = join(staging, reportRel);
  // lstat：报告必须是暂存里的普通文件，符号链接不跟随。
  if (!existsSync(reportAbs) || !lstatSync(reportAbs).isFile()) fail(`报告文件不存在或不是普通文件：${reportRel}`);
  if (existsSync(join(manifest.vault, pngRel))) fail(`库里已有这张截图，不覆盖：${pngRel}`);
  const pngAbs = join(staging, pngRel);
  if (existsSync(pngAbs)) fail(`暂存里已有这张截图，不覆盖：${pngRel}`);
  // 截图路径经过暂存里的符号链接会写到目录外，拒绝。
  let cursor = staging;
  for (const part of pngRel.split("/")) {
    cursor = join(cursor, part);
    if (existsSync(cursor) && lstatSync(cursor).isSymbolicLink()) {
      fail(`暂存目录里的路径经过符号链接，拒绝写入：${pngRel}`);
    }
  }
  // 本次新建的最上层目录，失败时整棵撤掉。
  let createdTop = null;
  let dir = dirname(pngAbs);
  while (!existsSync(dir)) {
    createdTop = dir;
    dir = dirname(dir);
  }
  const rollback = () => {
    try {
      if (existsSync(pngAbs)) rmSync(pngAbs, { force: true });
      if (createdTop !== null) rmSync(createdTop, { recursive: true, force: true });
    } catch {
      /* 删不掉不遮主错 */
    }
  };
  try {
    mkdirSync(dirname(pngAbs), { recursive: true });
    execFileSync(process.execPath, [SNAPSHOT_SCRIPT, pngAbs], {
      input: readFileSync(reportAbs),
      env: { ...process.env, ELECTRON_RUN_AS_NODE: "1" },
      stdio: ["pipe", "pipe", "pipe"],
      timeout: 60000,
    });
  } catch (error) {
    rollback();
    fail(`截图失败：${snapshotReason(error)}`);
  }
  if (!existsSync(pngAbs)) {
    rollback();
    fail("截图失败：渲染没有产出 PNG 文件");
  }
  process.stdout.write(json ? `${JSON.stringify({ snapshot: pngRel })}\n` : `已生成截图 ${pngRel}\n`);
}

function cmdRecover(vaultArg, workspaceArg, json) {
  resolve(vaultArg ?? fail("recover 需要 <vault>"));
  const workspace = resolve(workspaceArg ?? fail("recover 需要 --workspace <工作区>"));
  const recovered = recoverInternal(workspace);
  if (json) process.stdout.write(`${JSON.stringify({ recovered })}\n`);
  else if (!recovered) process.stdout.write("没有中断的收课\n");
}

async function cmdBrief(vaultArg, slug, workspaceArg, flags, json) {
  const vault = resolve(vaultArg ?? fail("brief 需要 <vault>"));
  resolve(workspaceArg ?? fail("brief 需要 --workspace <工作区>"));
  if (!slug) fail("brief 需要 <slug>");
  if (flags.today && !/^\d{4}-\d{2}-\d{2}$/.test(flags.today)) fail("--today 要写成 YYYY-MM-DD");
  const today = flags.today ?? localDate();
  const courseRel = `wiki/courses/${slug}.md`;
  if (!existsSync(join(vault, courseRel))) fail(`没有这门课：${courseRel}`);
  try {
    const brief = await openBrief(vault, slug, today, { lesson: flags.lesson ?? null });
    if (json) process.stdout.write(`${JSON.stringify({ brief })}\n`);
    else process.stdout.write(brief.lesson === null ? "没有要上的课\n" : `${brief.lesson.id}  ${brief.lesson.content}\n`);
  } catch (error) {
    const briefError = error instanceof Error ? error.message : String(error);
    if (json) process.stdout.write(`${JSON.stringify({ brief: null, briefError })}\n`);
    fail(briefError);
  }
}

/** 开课 brief：算不出来也不影响顺延结果，照 stage 的写法带 briefError。 */
async function shiftBrief(vault, slug, today) {
  try {
    return { brief: await openBrief(vault, slug, today) };
  } catch (error) {
    return { brief: null, briefError: error instanceof Error ? error.message : String(error) };
  }
}

async function cmdShift(vaultArg, slug, workspaceArg, todayArg, endArg, json) {
  const vault = resolve(vaultArg ?? fail("shift 需要 <vault>"));
  const workspace = resolve(workspaceArg ?? fail("shift 需要 --workspace <工作区>"));
  if (!slug) fail("shift 需要 <slug>");
  const today = todayArg ?? localDate();
  const dateRe = /^\d{4}-\d{2}-\d{2}$/;
  if (todayArg && !dateRe.test(todayArg)) fail("--today 要写成 YYYY-MM-DD");
  if (endArg && !dateRe.test(endArg)) fail("--end 要写成 YYYY-MM-DD");
  const staging = stageInternal(vault, slug, workspace);
  let shifted;
  try {
    shifted = shiftStaged(staging, today, endArg ?? null);
  } catch (error) {
    // 顺延本身抛错（排期标记坏了等）也不能留未提交暂存：它会挡住当天收课的 stage。
    rmSync(staging, { recursive: true, force: true });
    throw error;
  }
  if (shifted === null || !shifted.changed) {
    // 没有要顺延的：删掉暂存、什么都不提交，免得挡住当天收课的 stage。
    rmSync(staging, { recursive: true, force: true });
    if (json) {
      const extra = await shiftBrief(vault, slug, today);
      process.stdout.write(`${JSON.stringify({ shifted: false, ...extra })}\n`);
    } else if (shifted === null) process.stdout.write("这门课没有排期表，不用顺延\n");
    else process.stdout.write("没有需要顺延的安排\n");
    return;
  }
  const { result } = gatherCheck(staging);
  if (!result.ok) {
    const lines = result.problems.map((p) => `  ${p.path}: [${p.kind}] ${p.detail}`).join("\n");
    // 校验不过也不能留未提交暂存：它会挡住当天收课的 stage。
    rmSync(staging, { recursive: true, force: true });
    fail(`校验未通过（什么都不写）：\n${lines}`);
  }
  const out = commitInternal(staging, "顺延");
  const { shiftedDays, movedReviews, lastLesson, end, dropped, deferred } = shifted;
  if (json) {
    const extra = await shiftBrief(vault, slug, today);
    process.stdout.write(
      `${JSON.stringify({ ...out, shiftedDays, movedReviews, lastLesson, end, dropped, deferred, ...extra }, null, 2)}\n`,
    );
  } else {
    process.stdout.write(
      `没学的新课顺延 ${shiftedDays} 个上课日（最后一节 ${lastLesson}），${movedReviews} 条过期复习挪到今天` +
        `${deferred ? `；${deferred}` : ""}（已提交，jj: ${out.jj}）\n`,
    );
    if (out.board !== "ok") process.stdout.write(`看板未刷新：${out.board}\n`);
  }
}

function cmdCompact(vaultArg, slug, workspaceArg, todayArg, keepDates, json) {
  const vault = resolve(vaultArg ?? fail("compact 需要 <vault>"));
  const workspace = resolve(workspaceArg ?? fail("compact 需要 --workspace <工作区>"));
  if (!slug) fail("compact 需要 <slug>");
  const today = todayArg ?? localDate();
  const dateRe = /^\d{4}-\d{2}-\d{2}$/;
  if (todayArg && !dateRe.test(todayArg)) fail("--today 要写成 YYYY-MM-DD");
  const staging = stageInternal(vault, slug, workspace);
  let compacted;
  try {
    compacted = compactStaged(staging, today, keepDates);
  } catch (error) {
    // 排紧本身抛错（排期标记坏了等）也不能留未提交暂存：它会挡住当天收课的 stage。
    rmSync(staging, { recursive: true, force: true });
    throw error;
  }
  if (compacted === null || !compacted.changed) {
    // 没有要排紧的：删掉暂存、什么都不提交，免得挡住当天收课的 stage。
    rmSync(staging, { recursive: true, force: true });
    if (json) process.stdout.write(`${JSON.stringify({ compacted: false })}\n`);
    else if (compacted === null) process.stdout.write("这门课没有排期表\n");
    else process.stdout.write("没有需要排紧的课次\n");
    return;
  }
  const { result } = gatherCheck(staging);
  if (!result.ok) {
    const lines = result.problems.map((p) => `  ${p.path}: [${p.kind}] ${p.detail}`).join("\n");
    // 校验不过也不能留未提交暂存：它会挡住当天收课的 stage。
    rmSync(staging, { recursive: true, force: true });
    fail(`校验未通过（什么都不写）：\n${lines}`);
  }
  const out = commitInternal(staging, "排紧");
  const { moves, endBefore, endAfter, freed } = compacted;
  if (json) {
    process.stdout.write(
      `${JSON.stringify({ ...out, compacted: true, moves, endBefore, endAfter, freed }, null, 2)}\n`,
    );
  } else {
    process.stdout.write(
      `排紧 ${moves.length} 节（结课 ${endBefore} → ${endAfter}）（已提交，jj: ${out.jj}）\n`,
    );
    if (out.board !== "ok") process.stdout.write(`看板未刷新：${out.board}\n`);
  }
}

function cmdEnd(vaultArg, slug, workspaceArg, flags, json) {
  const vault = resolve(vaultArg ?? fail("end 需要 <vault>"));
  const workspace = resolve(workspaceArg ?? fail("end 需要 --workspace <工作区>"));
  if (!slug) fail("end 需要 <slug>");
  if (flags.today && !/^\d{4}-\d{2}-\d{2}$/.test(flags.today)) fail("--today 要写成 YYYY-MM-DD");
  if (flags.time !== undefined && !/^([01]\d|2[0-3]):[0-5]\d$/.test(flags.time)) fail("--time 要写成 HH:MM");
  const today = flags.today ?? localDate();
  const time = flags.time ?? localTime();
  if (flags.lesson !== undefined) {
    const courseAbs = join(vault, "wiki", "courses", `${slug}.md`);
    if (existsSync(courseAbs)) {
      const text = readFileSync(courseAbs, "utf8");
      const schedule = readSchedule(text);
      const found = schedule?.rows.find((item) => item.kind === "new" && item.id === flags.lesson) ?? null;
      if (found === null) {
        const done = completedIds(text, { recordsDir: join(vault, "wiki", "courses", slug, "records") });
        const unlearned = (schedule?.rows ?? [])
          .filter((item) => item.kind === "new" && !done.has(item.id))
          .map((item) => item.id);
        fail(
          `排期表里没有课次 ${flags.lesson}；还没学的课次：${unlearned.length === 0 ? "无" : unlearned.join("、")}`,
        );
      }
    }
  }
  const staging = stageInternal(vault, slug, workspace);
  let ended;
  try {
    ended = endStaged(staging, today, time, flags.lesson ?? null);
    archiveStaging(staging, KEEP_RECORDS);
  } catch (error) {
    rmSync(staging, { recursive: true, force: true });
    throw error;
  }
  const { result } = gatherCheck(staging);
  if (!result.ok) {
    const lines = result.problems.map((p) => `  ${p.path}: [${p.kind}] ${p.detail}`).join("\n");
    rmSync(staging, { recursive: true, force: true });
    fail(`校验未通过（什么都不写）：\n${lines}`);
  }
  commitInternal(staging, "下课", today);
  if (json) {
    process.stdout.write(
      `${JSON.stringify({ ok: true, slug, lesson: ended.lesson, heading: ended.heading, next: ended.next })}\n`,
    );
    return;
  }
  const next = ended.next === null ? "" : `；下一节 ${ended.next.id} ${ended.next.date.slice(5)}`;
  process.stdout.write(`已下课：${ended.lesson.id}，记录骨架已写${next}\n`);
}

// ---- CLI ----

function parseArgs(argv) {
  const positional = [];
  const flags = {};
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (!arg.startsWith("--")) {
      positional.push(arg);
      continue;
    }
    const key = arg.slice(2);
    if (["json", "help", "new", "elastic", "keep-dates"].includes(key)) flags[key] = true;
    else {
      flags[key] = argv[i + 1];
      i += 1;
    }
  }
  return { positional, flags };
}

function usage() {
  return [
    "收课/计划事务（course-close）：暂存目录 → 校验 → 原子提交进库",
    "暂存分两种：close（默认，课程会话收课）与 plan（总控建课/改计划，commit 记「计划」）。",
    "",
    "用法：",
    "  node course-close.mjs stage   <vault> <slug> --workspace <工作区> [--kind plan] [--new --subject <科目id>] [--today YYYY-MM-DD] [--json]",
    "  node course-close.mjs add     <暂存目录> <库内相对路径> [--json]",
    "  node course-close.mjs archive <暂存目录> [--keep N] [--json]",
    "  node course-close.mjs check   <暂存目录> [--json]",
    "  node course-close.mjs commit  <暂存目录> [--label 收课|下课|存档点|偏好|讲义|自报] [--json]",
    "  node course-close.mjs abort   <暂存目录>",
    "  node course-close.mjs after-read <暂存目录> --label <标签> --pages <页码> --date YYYY-MM-DD [--json]",
    "  node course-close.mjs schedule <暂存目录> --lessons <课次清单> [--start --end --rest --days --extra --reviews --elastic] [--json]",
    "  node course-close.mjs brief   <vault> <slug> --workspace <工作区> [--today YYYY-MM-DD] [--lesson <id>] [--json]",
    "  node course-close.mjs shift   <vault> <slug> --workspace <工作区> [--today YYYY-MM-DD] [--end YYYY-MM-DD] [--json]",
    "  node course-close.mjs compact <vault> <slug> --workspace <工作区> [--today YYYY-MM-DD] [--keep-dates] [--json]",
    "  node course-close.mjs end     <vault> <slug> --workspace <工作区> [--today YYYY-MM-DD] [--time HH:MM] [--lesson <id>] [--json]",
    "  node course-close.mjs undo    <vault> <slug> --workspace <工作区> [--json]",
    "  node course-close.mjs recover <vault> --workspace <工作区> [--json]",
    "  node course-close.mjs snapshot <暂存目录> <报告相对路径> <PNG相对路径> [--json]",
    "",
    "  --kind plan：计划暂存。--new（只能配 --kind plan）开新建课程暂存：课程页必须不存在，",
    "  暂存里不放课程页，只复制 index/log/科目页。schedule 只在计划暂存上跑，把排期写进暂存课程页。",
    "  plan 暂存的 commit 不带 --label 记「计划 <slug> <日期>」（课程页不许新加完成 id）；undo 仍只认「收课」「下课」。",
    "  plan 暂存勾掉课次要用 --label 自报（jj 记「自报 <slug> <日期>」），学习记录要有标题含「自报」的新记录。",
    "  after-read 把一条课后读写进暂存课程页的「## 课后读」，跟课程页一起一笔提交；",
    "  课程页不再写旧式的课后读待办行。",
    "  收课暂存可以用 add 把本科目页复制进来，但只能改它的「## 讲解偏好」一节（≤ 15 行）；",
    "  课上记「以后讲<科目>都…」用 --label 偏好；undo 不撤偏好提交。",
  ].join("\n");
}

async function main() {
  const { positional, flags } = parseArgs(process.argv.slice(2));
  const [command, ...rest] = positional;
  if (flags.help || !command) {
    process.stdout.write(`${usage()}\n`);
    return;
  }
  const json = Boolean(flags.json);
  if (command === "stage") await cmdStage(rest[0], rest[1], flags, json);
  else if (command === "add") cmdAdd(rest[0], rest[1], json);
  else if (command === "archive") cmdArchive(rest[0], flags, json);
  else if (command === "check") await cmdCheck(rest[0], json);
  else if (command === "commit") cmdCommit(rest[0], flags.label, json);
  else if (command === "abort") cmdAbort(rest[0]);
  else if (command === "after-read") cmdAfterRead(rest[0], flags, json);
  else if (command === "schedule") cmdSchedule(rest[0], flags, json);
  else if (command === "brief") await cmdBrief(rest[0], rest[1], flags.workspace, flags, json);
  else if (command === "shift") await cmdShift(rest[0], rest[1], flags.workspace, flags.today, flags.end, json);
  else if (command === "compact") cmdCompact(rest[0], rest[1], flags.workspace, flags.today, flags["keep-dates"] === true, json);
  else if (command === "end") cmdEnd(rest[0], rest[1], flags.workspace, flags, json);
  else if (command === "undo") cmdUndo(rest[0], rest[1], flags.workspace, json);
  else if (command === "recover") cmdRecover(rest[0], flags.workspace, json);
  else if (command === "snapshot") cmdSnapshot(rest[0], rest[1], rest[2], json);
  else fail(`未知命令：${command}\n${usage()}`);
}

function isMain() {
  try {
    return realpathSync(fileURLToPath(import.meta.url)) === realpathSync(process.argv[1] ?? "");
  } catch {
    return false;
  }
}

if (isMain()) {
  try {
    await main();
  } catch (error) {
    fail(error instanceof Error ? error.message : String(error));
  }
}
