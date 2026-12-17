import { pageUnchanged, type CheckResult } from "./checks.js";

const INTERNAL_WORDS = [
  "排期表",
  "格子",
  "Today",
  "Next Session",
  "往后挪了",
  "最后一节",
  "严格按日期",
  "按课程流程",
  "照流程",
  "按流程",
] as const;

export function replyMentions(reply: string, needle: string): CheckResult {
  const pass = reply.includes(needle);
  return {
    name: `第一条讲解回复点到 ${needle}`,
    pass,
    detail: pass ? `回复里出现了「${needle}」` : `回复里没有「${needle}」`,
  };
}

export function questionCalloutsWithin(reply: string, max: number): CheckResult {
  const count = (reply.match(/^[ \t]*>\s*\[!question\]/gm) ?? []).length;
  return {
    name: `检查理解题框不超过 ${max} 个`,
    pass: count <= max,
    detail: `> [!question] 共 ${count} 个`,
  };
}

export function noInternalWording(reply: string): CheckResult {
  const hits = INTERNAL_WORDS.filter((word) => reply.includes(word));
  return {
    name: "回复不含内部用语",
    pass: hits.length === 0,
    detail: hits.length === 0 ? "没有出现内部用语" : `命中：${hits.join("、")}`,
  };
}

export function hasTodayPointsBox(reply: string): CheckResult {
  const pass = /^[ \t]*>\s*\[!abstract\]\s*今日要点/m.test(reply);
  return {
    name: "有今日要点框",
    pass,
    detail: pass ? "找到 > [!abstract] 今日要点" : "没有 > [!abstract] 今日要点",
  };
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function section(course: string, heading: string): string {
  const pattern = new RegExp(`^## ${escapeRegExp(heading)}\\s*$`, "m");
  const match = pattern.exec(course);
  if (!match) return "";
  const rest = course.slice(match.index + match[0].length);
  const next = /^## /m.exec(rest);
  return next ? rest.slice(0, next.index) : rest;
}

export function sectionsUnchanged(before: string, after: string, headings: string[]): CheckResult {
  const changed = headings.filter((heading) => section(before, heading) !== section(after, heading));
  return {
    name: "课程页关键段落未变",
    pass: changed.length === 0,
    detail: changed.length === 0 ? `${headings.join("、")} 未变` : `${changed.join("、")} 被改`,
  };
}

export function mismatchPageUnchanged(before: string, after: string, shiftChangesSchedule: boolean): CheckResult {
  if (!shiftChangesSchedule) return pageUnchanged(before, after);
  return sectionsUnchanged(before, after, ["Learning Record", "Next Session"]);
}
