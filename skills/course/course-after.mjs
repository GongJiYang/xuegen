#!/usr/bin/env node
import { readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { markAfterRead, parseAfterReads } from "../reading/shelf-after.mjs";
import { localDate } from "./close/durable.mjs";
import { commitInternal, gatherCheck, stageInternal } from "./close/staging.mjs";

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const SLUG_RE = /^[a-z0-9][a-z0-9-]*$/;

function fail(message) {
  process.stderr.write(`course-after: ${message}\n`);
  process.exit(1);
}

let pendingStaging = null;
process.on("exit", (code) => {
  if (code === 0 || pendingStaging === null) return;
  try {
    rmSync(pendingStaging, { recursive: true, force: true });
  } catch {}
});

function checkOrDrop(staging) {
  const { result } = gatherCheck(staging);
  if (result.ok) return;
  const lines = result.problems.map((problem) => `  ${problem.path}: [${problem.kind}] ${problem.detail}`).join("\n");
  rmSync(staging, { recursive: true, force: true });
  fail(`校验未通过（什么都不写）：\n${lines}`);
}

function emit(json, payload, line) {
  process.stdout.write(json ? `${JSON.stringify(payload)}\n` : `${line}\n`);
}

function cmdDone(vault, slug, index, workspace, today, json) {
  const staging = stageInternal(vault, slug, workspace, { kind: "plan" });
  pendingStaging = staging;
  const file = join(staging, "wiki", "courses", `${slug}.md`);
  const body = readFileSync(file, "utf8").split("\n");
  const entry = parseAfterReads(body).find((item) => item.index === index);
  if (entry === undefined) fail(`没有第 ${index} 条课后读`);
  let marked;
  try {
    marked = markAfterRead(body, index, today);
  } catch (error) {
    fail(error instanceof Error ? error.message : String(error));
  }
  writeFileSync(file, marked.join("\n"));
  checkOrDrop(staging);
  const out = commitInternal(staging, "课后读");
  pendingStaging = null;
  emit(
    json,
    { course: slug, index, label: entry.label, pages: entry.pages, readOn: today, jj: out.jj },
    `已记下课后读 ${entry.label}（${slug}，${today}，jj: ${out.jj}）`,
  );
  if (!json && out.board !== "ok") process.stdout.write(`看板未刷新：${out.board}\n`);
}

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
    if (["json", "help"].includes(key)) flags[key] = true;
    else {
      const value = argv[i + 1];
      if (value === undefined || value.startsWith("--")) fail(`--${key} 缺少值`);
      flags[key] = value;
      i += 1;
    }
  }
  return { positional, flags };
}

function usage() {
  return [
    "勾一条课后读（走计划暂存的事务机：校验、原子提交、上锁、看板、jj）",
    "",
    "用法：",
    "  node course-after.mjs done <vault> <slug> --index <n> --workspace <工作区> [--today YYYY-MM-DD] [--json]",
    "",
    "done：把课程页 ## 课后读 第 n 条改成「- [x] … · 读于 <日期>」。",
  ].join("\n");
}

function main() {
  const { positional, flags } = parseArgs(process.argv.slice(2));
  const [action, vaultArg, slug] = positional;
  if (flags.help || !action) {
    process.stdout.write(`${usage()}\n`);
    return;
  }
  if (action !== "done") fail(`未知命令：${action}\n${usage()}`);
  const vault = resolve(vaultArg ?? fail(`${action} 需要 <vault>`));
  const workspace = resolve(flags.workspace ?? fail(`${action} 需要 --workspace <工作区>`));
  if (!slug || !SLUG_RE.test(slug)) fail(`${action} 需要 <slug>（小写字母、数字和连字符）`);
  if (flags.index === undefined) fail(`${action} 需要 --index <n>（第几条课后读，从 1 起）`);
  const index = Number(flags.index);
  if (!Number.isInteger(index) || index < 1) fail("--index 要是正整数");
  const today = flags.today ?? localDate();
  if (flags.today !== undefined && !DATE_RE.test(flags.today)) fail("--today 要写成 YYYY-MM-DD");
  cmdDone(vault, slug, index, workspace, today, Boolean(flags.json));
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
    main();
  } catch (error) {
    fail(error instanceof Error ? error.message : String(error));
  }
}
