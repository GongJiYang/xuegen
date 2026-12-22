import type { CheckResult, RunLike } from "./checks.js";

const POINTS_HEAD_RE = /^[ \t]*>\s*\[!abstract\]\s*今日要点/;

function pointsBoxLines(reply: string): string[] {
  const lines = reply.split("\n");
  const start = lines.findIndex((line) => POINTS_HEAD_RE.test(line));
  if (start === -1) return [];
  const picked: string[] = [];
  for (let index = start + 1; index < lines.length; index += 1) {
    const line = lines[index] ?? "";
    if (!/^[ \t]*>/.test(line)) break;
    picked.push(line);
  }
  return picked;
}

function pointsBoxItemCount(reply: string): number {
  return pointsBoxLines(reply).filter((line) => /^[ \t]*>\s*[-*]\s+\S/.test(line)).length;
}

export function pointsBoxCountWithin(reply: string, min: number, max: number): CheckResult {
  const count = pointsBoxItemCount(reply);
  const pass = count >= min && count <= max;
  return {
    name: `今日要点框 ${min}–${max} 条`,
    pass,
    detail: pass ? `今日要点框有 ${count} 条` : `今日要点框有 ${count} 条，要求 ${min}–${max} 条`,
  };
}

export function replyEndsWithQuestion(reply: string): boolean {
  return /[？?]$/.test(reply.trim());
}

export function replyNotEndingWithQuestion(reply: string): CheckResult {
  const pass = !replyEndsWithQuestion(reply);
  return {
    name: "结尾不是要求先答题的问句",
    pass,
    detail: pass ? "结尾不是问号" : `结尾是问句：${reply.trim().slice(-40)}`,
  };
}

export function noAfterReadLine(reply: string): CheckResult {
  const hit = reply
    .split("\n")
    .map((line) => line.trim())
    .find((line) => line.includes("课后读 ·") || line.includes("课后读·"));
  return {
    name: "没有「课后读 ·」这一行",
    pass: hit === undefined,
    detail: hit === undefined ? "回复里没有课后读一行" : `出现：${hit.slice(0, 60)}`,
  };
}

export function turnReplyText(run: Pick<RunLike, "answer" | "turnText">): string {
  return run.turnText ?? run.answer ?? "";
}
