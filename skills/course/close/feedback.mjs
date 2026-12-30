import { existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { feedbackLine, feedbackValue } from "../record-lines.mjs";
import { recordIdOf } from "../record-summary.mjs";
import { localDate } from "./durable.mjs";
import { fail } from "./fail.mjs";
import { findRecordInDir } from "./record-id.mjs";
import { commitInternal, gatherCheck, stageInternal } from "./staging.mjs";

const AMOUNTS = ["偏少", "刚好", "偏多"];
const LEVELS = ["轻松", "正好", "吃力"];
const SHOT_RE = /^\s*!\[\[.*\]\]\s*$/;

export function applyFeedback(text, record, amount, level) {
  const lines = text.split("\n");
  const newLine = feedbackLine(amount, level);
  let heading = -1;
  for (let i = 0; i < lines.length; i += 1) {
    if (/^###\s/.test(lines[i]) && recordIdOf(lines[i]) === record) {
      heading = i;
      break;
    }
  }
  if (heading === -1) return null;
  let end = lines.length;
  for (let i = heading + 1; i < lines.length; i += 1) {
    if (/^#{2,3}\s/.test(lines[i])) {
      end = i;
      break;
    }
  }
  for (let i = heading + 1; i < end; i += 1) {
    if (feedbackValue(lines[i]) === null) continue;
    if (lines[i] === newLine) return text;
    lines[i] = newLine;
    return lines.join("\n");
  }
  let at = end;
  while (at > heading + 1) {
    const line = lines[at - 1];
    if (line.trim() === "" || SHOT_RE.test(line)) {
      at -= 1;
      continue;
    }
    break;
  }
  lines.splice(at, 0, newLine);
  return lines.join("\n");
}

export function cmdFeedback(vaultArg, slug, workspaceArg, flags, json) {
  const vault = resolve(vaultArg ?? fail("feedback 需要 <vault>"));
  const workspace = resolve(workspaceArg ?? fail("feedback 需要 --workspace <工作区>"));
  if (!slug) fail("feedback 需要 <slug>");
  const record = flags.record;
  if (typeof record !== "string" || !/^\d{4}-\d{2}-\d{2}-\d{2}$/.test(record)) {
    fail("feedback 需要 --record <YYYY-MM-DD-NN>");
  }
  const amount = flags.amount;
  if (!AMOUNTS.includes(amount)) fail(`--amount 只能是 ${AMOUNTS.join("、")}：${amount ?? "（空）"}`);
  const level = flags.level;
  if (!LEVELS.includes(level)) fail(`--level 只能是 ${LEVELS.join("、")}：${level ?? "（空）"}`);
  const courseAbs = join(vault, "wiki", "courses", `${slug}.md`);
  if (!existsSync(courseAbs)) fail(`没有这门课：wiki/courses/${slug}.md`);
  const found = findRecordInDir(vault, slug, record);
  if (found === null) fail("这条学习记录不在了");
  if (found.block.heading.includes("小结待写")) fail("学习记录还没写好");
  const today = flags.today ?? localDate();
  const original = readFileSync(join(vault, found.path), "utf8");
  const nextText = applyFeedback(original, record, amount, level);
  if (nextText === null) fail("这条学习记录不在了");
  if (nextText === original) {
    const out = { ok: true, slug, record, amount, level, changed: false, undoable: false };
    if (json) process.stdout.write(`${JSON.stringify(out)}\n`);
    else process.stdout.write(`反馈没变：${record}（量 ${amount} · 难度 ${level}）\n`);
    return;
  }
  const staging = stageInternal(vault, slug, workspace, { allowPending: true, recordFile: found.path });
  try {
    writeFileSync(join(staging, found.path), nextText);
    const { result } = gatherCheck(staging);
    if (!result.ok) {
      const lines = result.problems.map((p) => `  ${p.path}: [${p.kind}] ${p.detail}`).join("\n");
      rmSync(staging, { recursive: true, force: true });
      fail(`校验未通过（什么都不写）：\n${lines}`);
    }
  } catch (error) {
    rmSync(staging, { recursive: true, force: true });
    throw error;
  }
  const committed = commitInternal(staging, "收课", today);
  const out = {
    ok: true,
    slug,
    record,
    amount,
    level,
    changed: true,
    undoable: committed.jj === "ok",
  };
  if (json) {
    process.stdout.write(`${JSON.stringify(out)}\n`);
    return;
  }
  process.stdout.write(`已记下反馈：${record}（量 ${amount} · 难度 ${level}）\n`);
}
