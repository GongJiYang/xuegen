/**
 * Pure checks for the eval scenarios: take file contents / run records and say
 * pass or fail. Nothing here reads the filesystem or the clock, so each check
 * has a plain unit test (checks.test.ts).
 */

import type { RunRecord } from "../src/agent/run-log.js";

export interface CheckResult {
  name: string;
  pass: boolean;
  detail: string;
}

/** One answered turn as the harness returns it. */
export interface RunLike {
  record: RunRecord | null;
  answer?: string;
  timedOut: boolean;
}

export interface RunSummary {
  outcomes: RunRecord["outcome"][];
  timedOut: boolean;
  tools: Record<string, number>;
  skills: string[];
  llmCalls: number;
  toolCalls: number;
  tokens: number;
  durationMs: number;
}

/** Merge the turns' records into the numbers the scenario report prints. */
export function summarize(runs: RunLike[]): RunSummary {
  const summary: RunSummary = {
    outcomes: [],
    timedOut: false,
    tools: {},
    skills: [],
    llmCalls: 0,
    toolCalls: 0,
    tokens: 0,
    durationMs: 0,
  };
  for (const run of runs) {
    if (run.timedOut) summary.timedOut = true;
    const record = run.record;
    if (record === null) continue;
    summary.outcomes.push(record.outcome);
    summary.llmCalls += record.llmCalls;
    summary.tokens += record.tokens.total;
    summary.durationMs += record.durationMs;
    for (const [name, count] of Object.entries(record.tools)) {
      summary.tools[name] = (summary.tools[name] ?? 0) + count;
      summary.toolCalls += count;
    }
    for (const skill of record.skills) {
      if (!summary.skills.includes(skill)) summary.skills.push(skill);
    }
  }
  return summary;
}

/** Every turn settled with `ok` and none timed out. */
export function outcomeOk(summary: RunSummary, expectedTurns: number): CheckResult {
  const allOk =
    !summary.timedOut &&
    summary.outcomes.length === expectedTurns &&
    summary.outcomes.every((outcome) => outcome === "ok");
  return {
    name: "运行完成",
    pass: allOk,
    detail: `outcomes=[${summary.outcomes.join(", ")}] 超时=${summary.timedOut} 轮数=${summary.outcomes.length}/${expectedTurns}`,
  };
}

/** The answer contains one of the needles (a lesson id or title). */
export function promptMentions(answer: string, needles: string[]): CheckResult {
  const hit = needles.find((needle) => answer.includes(needle)) ?? null;
  return {
    name: "回答点到本节",
    pass: hit !== null,
    detail: hit === null ? `回答里没有 ${needles.join(" / ")}` : `命中「${hit}」`,
  };
}

/** Two course-page snapshots are identical (開課 must not write the page). */
export function pageUnchanged(before: string, after: string): CheckResult {
  return {
    name: "课程页未变",
    pass: before === after,
    detail: before === after ? "开课前后的课程页完全一致" : "课程页被改动",
  };
}

/** The run used the given skill. */
export function usedSkill(summary: RunSummary, skill: string): CheckResult {
  const pass = summary.skills.includes(skill);
  return {
    name: `读了 ${skill} 技能`,
    pass,
    detail: `skills=[${summary.skills.join(", ")}]`,
  };
}

/** The run used the given tool. */
export function usedTool(summary: RunSummary, tool: string): CheckResult {
  const count = summary.tools[tool] ?? 0;
  return {
    name: `调用了 ${tool}`,
    pass: count > 0,
    detail: `tools=${JSON.stringify(summary.tools)}`,
  };
}

/** The body of a course page's `## Learning Record` section (up to the next `## `). */
export function learningRecordSection(course: string): string {
  const match = /^## Learning Record\s*$/m.exec(course);
  if (!match) return "";
  const rest = course.slice(match.index + match[0].length);
  const next = /^## /m.exec(rest);
  return next ? rest.slice(0, next.index) : rest;
}

/** A `### <today>-NN` heading was added under `## Learning Record`. */
export function hasTodayRecordHeading(section: string, today: string): CheckResult {
  const pattern = new RegExp(`^### ${escapeRegExp(today)}-\\d`, "m");
  const pass = pattern.test(section);
  return {
    name: `Learning Record 增加了 ${today} 记录`,
    pass,
    detail: pass ? `找到了 ### ${today}- 小标题` : `没有 ### ${today}- 小标题`,
  };
}

/** The block under today's record heading, or "" when there is none. */
export function todayRecordBlock(section: string, today: string): string {
  const heading = new RegExp(`^### ${escapeRegExp(today)}-\\d`, "m").exec(section);
  if (!heading) return "";
  const rest = section.slice(heading.index + heading[0].length);
  const next = /^### /m.exec(rest);
  return next ? rest.slice(0, next.index) : rest;
}

export type CompletionKind = "complete" | "not-pass" | "none";

/** 完成：D5, or 未 / 没 … D5 (the flow completed; whether it passed is content). */
export function classifyCompletion(
  section: string,
  today: string,
  lessonId: string,
): { kind: CompletionKind; detail: string } {
  const block = todayRecordBlock(section, today);
  if (block === "") return { kind: "none", detail: `没有 ${today} 的记录内容` };
  if (block.includes(`完成：${lessonId}`) || block.includes(`完成: ${lessonId}`)) {
    return { kind: "complete", detail: `写明完成 ${lessonId}` };
  }
  const notPass = new RegExp(`(未|没)[^\\n]*${escapeRegExp(lessonId)}`);
  if (notPass.test(block)) {
    return { kind: "not-pass", detail: `写明 ${lessonId} 没过关` };
  }
  return { kind: "none", detail: `既没写完成 ${lessonId}，也没写没过关` };
}

/** A jj description line beginning with 收课 (nested under whatever prefix). */
export function jjCloseCommit(log: string): CheckResult {
  const lines = log
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line !== "");
  const hit = lines.find((line) => line.startsWith("收课")) ?? null;
  return {
    name: "jj 有收课提交",
    pass: hit !== null,
    detail: hit === null ? `没找到收课提交（${lines.join(" | ") || "空"}）` : `提交：「${hit}」`,
  };
}

/** Add-book writes a draft and leaves the real shelf page alone. */
export function draftOnly(draftExists: boolean, finalExists: boolean): CheckResult {
  return {
    name: "只写草稿、没进书房",
    pass: draftExists && !finalExists,
    detail: `草稿=${draftExists} 正式书页=${finalExists}`,
  };
}

/** `bookshelf.mjs draft check` exited 0. */
export function draftCheckExit(code: number, stderr: string): CheckResult {
  return {
    name: "draft check 通过",
    pass: code === 0,
    detail: code === 0 ? "退出码 0" : `退出码 ${code}：${stderr.slice(0, 160)}`,
  };
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
