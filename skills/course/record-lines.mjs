import { doneValue } from "./done-ids.mjs";
import { firstKnownLessonId } from "./course-schedule.mjs";

const UNANSWERED_RE = /^\s*(?:-\s+)?作答\s*[:：]\s*没有，还没验证\s*$/u;
const HALF_RE = /^\s*(?:-\s+)?只学了一半\s*[:：]\s*(.*)$/u;
const TAG_RE = /[（(]\s*(?:收课|下课)\s*[：:]([^）)]*)[）)]/u;
const LESSON_LINE_RE = /^\s*-\s*课次\s*[：:]\s*(.*)$/u;
const FEEDBACK_RE = /^\s*(?:-\s+)?反馈\s*[:：]\s*量\s*([^·\s]+)\s*·\s*难度\s*([^·\s]+)\s*$/u;

function firstToken(text) {
  const token = text.split(/[·、，,\s（(]/u).map((part) => part.trim()).find((part) => part !== "");
  return token ?? null;
}

export function doneLine(id) {
  return `完成：${id}`;
}

export function unansweredLine() {
  return "- 作答：没有，还没验证";
}

export function isUnansweredLine(line) {
  return typeof line === "string" && UNANSWERED_RE.test(line);
}

export function hasUnansweredLine(lines) {
  return Array.isArray(lines) && lines.some(isUnansweredLine);
}

export function halfLearnedLine(left) {
  return `- 只学了一半：还没讲完 ${left}`;
}

export function halfLearnedValue(line) {
  if (typeof line !== "string") return null;
  const match = HALF_RE.exec(line);
  if (match === null) return null;
  const value = match[1].trim();
  return value === "" ? null : value;
}

export function halfLearnedValueOf(lines) {
  if (!Array.isArray(lines)) return null;
  for (const line of lines) {
    const value = halfLearnedValue(line);
    if (value !== null) return value;
  }
  return null;
}

export function hasFinishRecordLine(lines) {
  if (!Array.isArray(lines)) return false;
  return lines.some(
    (line) => doneValue(line) !== null || isUnansweredLine(line) || halfLearnedValue(line) !== null,
  );
}

export function lessonOfRecordBlock(block, knownIds = null) {
  const heading = typeof block?.heading === "string" ? block.heading : "";
  const lines = Array.isArray(block?.body)
    ? block.body
    : Array.isArray(block?.lines)
      ? block.lines
      : [];
  const tag = TAG_RE.exec(heading);
  if (tag !== null) {
    const id = firstKnownLessonId(tag[1], knownIds);
    if (id !== null) return id;
    return firstToken(tag[1]);
  }
  for (const line of lines) {
    const match = LESSON_LINE_RE.exec(line);
    if (match === null) continue;
    const id = firstKnownLessonId(match[1], knownIds);
    if (id !== null) return id;
    return firstToken(match[1]);
  }
  return null;
}

export function feedbackLine(amount, level) {
  return `- 反馈：量 ${amount} · 难度 ${level}`;
}

export function feedbackValue(line) {
  if (typeof line !== "string") return null;
  const match = FEEDBACK_RE.exec(line);
  if (match === null) return null;
  return { amount: match[1], level: match[2] };
}

export function feedbackOfLines(lines) {
  if (!Array.isArray(lines)) return null;
  for (const line of lines) {
    const value = feedbackValue(line);
    if (value !== null) return value;
  }
  return null;
}
