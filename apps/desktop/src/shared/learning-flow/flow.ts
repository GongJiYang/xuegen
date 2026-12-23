import data from "./flow.json";

export type FlowBy = "skill" | "script" | "call";

export interface FlowStep {
  id: string;
  lane: string;
  name: string;
  by: FlowBy;
  trigger: string;
  what: string;
  skills: string[];
  files: string[];
  writes: string;
  doc?: string;
  minor?: boolean;
  options?: string[];
}

export interface LearningFlow {
  lanes: string[];
  by: Record<FlowBy, { name: string; note: string }>;
  steps: FlowStep[];
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isFlowBy(value: unknown): value is FlowBy {
  return value === "skill" || value === "script" || value === "call";
}

function readString(record: Record<string, unknown>, key: string, label: string): string {
  const value = record[key];
  if (typeof value !== "string") {
    throw new Error(`${label}缺少 ${key}（应为文字）。`);
  }
  return value;
}

function readStringList(record: Record<string, unknown>, key: string, label: string): string[] {
  const value = record[key];
  if (!Array.isArray(value)) {
    throw new Error(`${label}的 ${key} 应为文字列表。`);
  }
  const result: string[] = [];
  for (const item of value) {
    if (typeof item !== "string") {
      throw new Error(`${label}的 ${key} 应为文字列表。`);
    }
    result.push(item);
  }
  return result;
}

function parseLanes(value: unknown): string[] {
  if (!Array.isArray(value)) {
    throw new Error("流程数据缺少 lanes（应为文字列表）。");
  }
  const lanes: string[] = [];
  for (const item of value) {
    if (typeof item !== "string" || item === "") {
      throw new Error("流程数据的 lanes 应为非空文字列表。");
    }
    lanes.push(item);
  }
  return lanes;
}

function parseByEntry(value: unknown, key: FlowBy): { name: string; note: string } {
  if (!isRecord(value)) {
    throw new Error(`流程数据缺少 by.${key}。`);
  }
  const label = `by.${key} `;
  return {
    name: readString(value, "name", label),
    note: readString(value, "note", label),
  };
}

function parseBy(value: unknown): Record<FlowBy, { name: string; note: string }> {
  if (!isRecord(value)) {
    throw new Error("流程数据缺少 by。");
  }
  return {
    skill: parseByEntry(value.skill, "skill"),
    script: parseByEntry(value.script, "script"),
    call: parseByEntry(value.call, "call"),
  };
}

function parseStep(value: unknown, index: number, lanes: Set<string>): FlowStep {
  if (!isRecord(value)) {
    throw new Error(`第 ${index + 1} 步应为对象。`);
  }
  const id = readString(value, "id", `第 ${index + 1} 步`);
  if (id === "") {
    throw new Error(`第 ${index + 1} 步的 id 不能为空。`);
  }
  const label = `步骤「${id}」`;
  const lane = readString(value, "lane", label);
  if (!lanes.has(lane)) {
    throw new Error(`${label}的道「${lane}」不在 lanes 里。`);
  }
  const by = value.by;
  if (!isFlowBy(by)) {
    throw new Error(`${label}的 by 应为 skill、script 或 call。`);
  }
  const step: FlowStep = {
    id,
    lane,
    name: readString(value, "name", label),
    by,
    trigger: readString(value, "trigger", label),
    what: readString(value, "what", label),
    skills: readStringList(value, "skills", label),
    files: readStringList(value, "files", label),
    writes: readString(value, "writes", label),
  };
  if (value.doc !== undefined) {
    if (typeof value.doc !== "string") {
      throw new Error(`${label}的 doc 应为文字。`);
    }
    step.doc = value.doc;
  }
  if (value.minor !== undefined) {
    if (typeof value.minor !== "boolean") {
      throw new Error(`${label}的 minor 应为是或否。`);
    }
    step.minor = value.minor;
  }
  if (value.options !== undefined) {
    step.options = readStringList(value, "options", label);
  }
  return step;
}

export function parseFlow(value: unknown): LearningFlow {
  if (!isRecord(value)) {
    throw new Error("流程数据应为对象。");
  }
  const lanes = parseLanes(value.lanes);
  const laneSet = new Set(lanes);
  const by = parseBy(value.by);
  if (!Array.isArray(value.steps)) {
    throw new Error("流程数据缺少 steps（应为步骤列表）。");
  }
  const steps: FlowStep[] = [];
  const seen = new Set<string>();
  for (const [index, raw] of value.steps.entries()) {
    const step = parseStep(raw, index, laneSet);
    if (seen.has(step.id)) {
      throw new Error(`步骤「${step.id}」的 id 重复了。`);
    }
    seen.add(step.id);
    steps.push(step);
  }
  return { lanes, by, steps };
}

export const LEARNING_FLOW: LearningFlow = parseFlow(data);
