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

const OUTLINE_HEAD_RE = /^[ \t]*>\s*\[!todo\]\s*讲课清单/;

function outlineBoxLines(reply: string): string[] {
  const lines = reply.split("\n");
  const start = lines.findIndex((line) => OUTLINE_HEAD_RE.test(line));
  if (start === -1) return [];
  const picked: string[] = [];
  for (let index = start; index < lines.length; index += 1) {
    const line = lines[index] ?? "";
    if (!/^[ \t]*>/.test(line)) break;
    picked.push(line);
  }
  return picked;
}

export function hasOutlineBox(reply: string): CheckResult {
  const pass = outlineBoxLines(reply).length > 0;
  return {
    name: "有讲课清单框",
    pass,
    detail: pass ? "找到 > [!todo] 讲课清单" : "没有 > [!todo] 讲课清单",
  };
}

export function outlineBoxCovers(reply: string, needles: string[], minHits: number): CheckResult {
  const lines = outlineBoxLines(reply);
  const text = lines.join("\n").toLowerCase();
  const hits = needles.filter((needle) =>
    needle.split("|").some((variant) => text.includes(variant.toLowerCase())),
  );
  const labels = hits.map((needle) => needle.split("|")[0] ?? needle);
  const pass = hits.length >= minHits;
  return {
    name: `讲课清单框点到至少 ${minHits} 条`,
    pass,
    detail:
      hits.length === 0
        ? "讲课清单框里一条也没命中"
        : `命中 ${hits.length}/${needles.length} 个：${labels.join("、")}`,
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
