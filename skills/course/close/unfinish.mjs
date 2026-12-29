import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join, resolve } from "node:path";
import { isValidDate } from "../course-schedule.mjs";
import { recordIdOf } from "../record-summary.mjs";
import { hasFinishRecordLine } from "../record-lines.mjs";
import { BOARD_RELS, refreshBoard } from "./board.mjs";
import { lockCourse, recoverInternal } from "./durable.mjs";
import { fail } from "./fail.mjs";
import {
  courseCloseCommits,
  diffEntries,
  filesetLiteral,
  isJjRepo,
  jj,
  jjCommit,
} from "./jj.mjs";
import { restoreFiles as restoreFromRev } from "./restore.mjs";
import { blockText, recordBlocks } from "./rules.mjs";

function blocksIn(path, courseRel, text) {
  return path === courseRel ? recordBlocks(text) : recordBlocks(text, { whole: true });
}

function findOnDisk(vault, slug, record) {
  const courseRel = `wiki/courses/${slug}.md`;
  const scan = (path, text) => {
    for (const block of blocksIn(path, courseRel, text)) {
      if (recordIdOf(block.heading) === record) return block;
    }
    return null;
  };
  const page = join(vault, courseRel);
  if (existsSync(page)) {
    const block = scan(courseRel, readFileSync(page, "utf8"));
    if (block !== null) return block;
  }
  const recordsDir = join(vault, "wiki", "courses", slug, "records");
  if (!existsSync(recordsDir)) return null;
  for (const name of readdirSync(recordsDir).sort()) {
    if (!name.endsWith(".md")) continue;
    const abs = join(recordsDir, name);
    if (!statSync(abs).isFile()) continue;
    const rel = `wiki/courses/${slug}/records/${name}`;
    const block = scan(rel, readFileSync(abs, "utf8"));
    if (block !== null) return block;
  }
  return null;
}

function fileAt(vault, rev, path) {
  try {
    return jj(["file", "show", "-r", rev, "--", filesetLiteral(path)], vault);
  } catch {
    return null;
  }
}

function filesAt(vault, rev) {
  try {
    return jj(["file", "list", "-r", rev], vault)
      .split("\n")
      .filter((line) => line !== "");
  } catch {
    return [];
  }
}

function recordAt(vault, rev, slug, record, files) {
  const courseRel = `wiki/courses/${slug}.md`;
  const prefix = `wiki/courses/${slug}/records/`;
  const paths = [courseRel];
  for (const path of files) if (path.startsWith(prefix) && path.endsWith(".md")) paths.push(path);
  for (const path of paths) {
    const text = fileAt(vault, rev, path);
    if (text === null) continue;
    for (const block of blocksIn(path, courseRel, text)) {
      if (recordIdOf(block.heading) === record) return { path, block, text: blockText(block) };
    }
  }
  return null;
}

function findChain(vault, slug, record) {
  const commits = courseCloseCommits(vault, slug);
  const filesCache = new Map();
  const filesOf = (rev) => {
    if (!filesCache.has(rev)) filesCache.set(rev, filesAt(vault, rev));
    return filesCache.get(rev);
  };
  const chain = [];
  let creation = null;
  for (const commit of commits) {
    const beforeRev = `${commit.id}-`;
    const before = recordAt(vault, beforeRev, slug, record, filesOf(beforeRev));
    const after = recordAt(vault, commit.id, slug, record, filesOf(commit.id));
    if (before === null && after === null) continue;
    const touched =
      (before?.path ?? null) !== (after?.path ?? null) ||
      (before?.text ?? null) !== (after?.text ?? null);
    if (!touched) continue;
    chain.push(commit);
    if (after !== null && before === null) {
      creation = { commit, block: after.block };
      break;
    }
  }
  if (creation === null) fail("没找到写下这条记录的提交，不能撤销");
  if (!hasFinishRecordLine(creation.block.body)) fail("这条不是点「学完了」写的，用「撤销下课」");
  return { chain, creation };
}

function collectChanges(vault, slug, record, chain, creation) {
  const chainIds = new Set(chain.map((commit) => commit.id));
  const creationParent = `${creation.commit.id}-`;
  const beforeFiles = new Set(filesAt(vault, creationParent));
  const touched = new Set();
  for (const commit of chain) {
    for (const entry of diffEntries(vault, commit.id)) {
      for (const path of entry.paths) if (!BOARD_RELS.has(path)) touched.add(path);
    }
  }
  const restored = [];
  const removed = [];
  const keptCards = [];
  const toRestore = [];
  const guardFiles = new Set();
  for (const path of [...touched].sort()) {
    if (beforeFiles.has(path)) {
      restored.push(path);
      toRestore.push(path);
      guardFiles.add(path);
      continue;
    }
    if (path.split("/").includes("flashcards")) {
      if (existsSync(join(vault, path))) keptCards.push(path);
      continue;
    }
    guardFiles.add(path);
    if (existsSync(join(vault, path))) {
      removed.push(path);
      toRestore.push(path);
    }
  }
  let laterIds;
  try {
    laterIds = jj(["log", "-r", `${creation.commit.id}::@`, "--no-graph", "-T", 'commit_id ++ "\\n"'], vault)
      .split("\n")
      .map((line) => line.trim())
      .filter((line) => line !== "");
  } catch (error) {
    fail(`jj log 失败：${error instanceof Error ? error.message : error}`);
  }
  const hit = new Set();
  for (const id of laterIds) {
    if (chainIds.has(id)) continue;
    for (const entry of diffEntries(vault, id)) {
      for (const path of entry.paths) if (guardFiles.has(path)) hit.add(path);
    }
  }
  if (hit.size > 0) {
    fail(`「学完了」之后，${[...hit].sort().join("、")} 又被别处改过，撤销会盖掉那次改动，所以没有动`);
  }
  return { creationParent, restored, removed, keptCards, toRestore };
}

export function cmdUnfinish(vaultArg, slug, workspaceArg, flags, json) {
  const vault = resolve(vaultArg ?? fail("unfinish 需要 <vault>"));
  const workspace = resolve(workspaceArg ?? fail("unfinish 需要 --workspace <工作区>"));
  recoverInternal(workspace);
  if (!isJjRepo(vault)) fail("撤销需要库在 jj 下");
  if (!slug) fail("unfinish 需要 <slug>");
  const record = flags.record;
  if (
    typeof record !== "string" ||
    !/^\d{4}-\d{2}-\d{2}-\d{2}$/.test(record) ||
    !isValidDate(record.slice(0, 10))
  ) {
    fail("--record 要写成 YYYY-MM-DD-NN");
  }
  if (findOnDisk(vault, slug, record) === null) fail("这条记录不在了，可能已经撤销过");
  const { chain, creation } = findChain(vault, slug, record);
  const { creationParent, restored, removed, keptCards, toRestore } = collectChanges(
    vault,
    slug,
    record,
    chain,
    creation,
  );
  let jjResult = "skipped";
  let board = null;
  if (toRestore.length > 0) {
    restoreFromRev(vault, creationParent, toRestore);
    lockCourse(vault, slug, toRestore);
    board = refreshBoard(vault);
    jjResult = jjCommit(vault, `撤销收课 ${slug} ${record.slice(0, 10)}`, [
      ...toRestore,
      ...board.paths,
    ]);
  }
  const out = {
    ok: true,
    slug,
    record,
    restored,
    removed,
    keptCards,
    jj: jjResult,
    board: board === null ? "skipped" : board.ok ? "ok" : board.error,
  };
  if (json) {
    process.stdout.write(`${JSON.stringify(out, null, 2)}\n`);
    return;
  }
  process.stdout.write(
    `已撤销「学完了」：${record}，恢复 ${restored.length} 个文件，删掉 ${removed.length} 个新文件\n`,
  );
  for (const path of keptCards) process.stdout.write(`补写新建的卡片页（保留）：${path}\n`);
  if (out.board !== "ok" && out.board !== "skipped") process.stdout.write(`看板未刷新：${out.board}\n`);
}
