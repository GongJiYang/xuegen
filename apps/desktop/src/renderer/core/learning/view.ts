import {
  LEARNING_FLOW,
  type FlowBy,
} from "@shared/learning-flow/flow.js";
import {
  LEARNING_OPTIONS,
  learningValue,
  type LearningKey,
  type LearningOptionDef,
  type LearningSettings,
} from "@shared/learning-flow/settings.js";
import { learningStrings } from "./strings.js";

export interface LearningChoiceView {
  value: string;
  label: string;
}

interface LearningRowBase {
  key: LearningKey;
  title: string;
  note: string;
  changed: boolean;
  locked: boolean;
}

export interface LearningChoiceRow extends LearningRowBase {
  kind: "choice";
  value: string;
  options: readonly LearningChoiceView[];
}

export interface LearningToggleRow extends LearningRowBase {
  kind: "toggle";
  value: boolean;
}

export interface LearningPagesRow extends LearningRowBase {
  kind: "pages";
  value: number;
  min: number;
  max: number;
  increment: number;
}

export type LearningRow = LearningChoiceRow | LearningToggleRow | LearningPagesRow;

export interface LearningGroup {
  title: string;
  rows: LearningRow[];
}

export interface FlowCell {
  id: string;
  name: string;
  byName: string;
  optionKeys: LearningKey[];
  changed: boolean;
  off: boolean;
}

export interface FlowLane {
  lane: string;
  cells: FlowCell[];
}

function optionOf(key: LearningKey): LearningOptionDef | undefined {
  return LEARNING_OPTIONS.find((option) => option.key === key);
}

function isChanged(option: LearningOptionDef, settings: LearningSettings): boolean {
  return learningValue(settings, option.key) !== option.default;
}

function lockedNote(option: LearningOptionDef, settings: LearningSettings): { note: string; locked: boolean } | null {
  if (option.needs === undefined) return null;
  const needs = optionOf(option.needs);
  if (needs === undefined) return null;
  if (learningValue(settings, needs.key) !== false) return null;
  if (option.key === "cardCount") {
    return { note: learningStrings.cardCountLocked(needs.title), locked: false };
  }
  return { note: learningStrings.locked(needs.title), locked: true };
}

function rowOf(option: LearningOptionDef, settings: LearningSettings): LearningRow {
  const locked = lockedNote(option, settings);
  const base = {
    key: option.key,
    title: option.title,
    note: locked === null ? option.note : locked.note,
    changed: isChanged(option, settings),
    locked: locked?.locked ?? false,
  };
  if (option.kind === "choice") {
    return {
      ...base,
      kind: "choice",
      value: learningValue(settings, option.key) as string,
      options: option.options.map((item) => ({ value: item.value, label: item.label })),
    };
  }
  if (option.kind === "toggle") {
    return {
      ...base,
      kind: "toggle",
      value: learningValue(settings, option.key) as boolean,
    };
  }
  return {
    ...base,
    kind: "pages",
    value: learningValue(settings, option.key) as number,
    min: option.min,
    max: option.max,
    increment: option.increment,
  };
}

export function learningGroups(settings: LearningSettings): LearningGroup[] {
  const groups: LearningGroup[] = [];
  for (const option of LEARNING_OPTIONS) {
    let group = groups.find((item) => item.title === option.group);
    if (group === undefined) {
      group = { title: option.group, rows: [] };
      groups.push(group);
    }
    group.rows.push(rowOf(option, settings));
  }
  return groups;
}

function isLocked(option: LearningOptionDef, settings: LearningSettings): boolean {
  return lockedNote(option, settings)?.locked === true;
}

function cellOf(
  stepId: string,
  stepName: string,
  by: FlowBy,
  options: LearningOptionDef[],
  settings: LearningSettings,
): FlowCell {
  const toggles = options.filter((option) => option.kind === "toggle");
  const allTogglesOff =
    toggles.length > 0 && toggles.every((option) => learningValue(settings, option.key) === false);
  const otherEffective = options.some(
    (option) => option.kind !== "toggle" && !isLocked(option, settings),
  );
  return {
    id: stepId,
    name: stepName,
    byName: LEARNING_FLOW.by[by].name,
    optionKeys: options.map((option) => option.key),
    changed: options.some((option) => isChanged(option, settings)),
    off: allTogglesOff && !otherEffective,
  };
}

export function flowLanes(settings: LearningSettings): FlowLane[] {
  const lanes: FlowLane[] = [];
  for (const step of LEARNING_FLOW.steps) {
    if (step.minor === true) continue;
    let lane = lanes.find((item) => item.lane === step.lane);
    if (lane === undefined) {
      lane = { lane: step.lane, cells: [] };
      lanes.push(lane);
    }
    const options = LEARNING_OPTIONS.filter(
      (option) => option.step === step.id || (step.options ?? []).includes(option.key),
    );
    lane.cells.push(cellOf(step.id, step.name, step.by, options, settings));
  }
  return lanes;
}

export function learningSummary(settings: LearningSettings): string {
  const changedCount = LEARNING_OPTIONS.filter((option) => isChanged(option, settings)).length;
  const base =
    changedCount === 0
      ? learningStrings.summaryDefault
      : learningStrings.summaryChanged(changedCount);
  const offNames = LEARNING_OPTIONS.filter(
    (option) => option.kind === "toggle" && learningValue(settings, option.key) === false,
  ).map((option) => option.title);
  return offNames.length === 0 ? base : `${base}${learningStrings.summaryOff(offNames.join("、"))}`;
}
