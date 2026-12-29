import type {
  TeachCard,
  TeachPlanItem,
  TeachSectionState,
} from "../../shared/canvas-teach.js";
import { learningValue, normalizeLearning, type LearningSettings } from "../../shared/learning-flow/settings.js";
import { cardRange, linkedCardsFrom, otherCardsFrom, priorCardsFrom } from "./cards.js";
import { shorterTeach, withLengthCheck, withLessonCheck } from "./context.js";
import type { CanvasTeachDeps } from "./deps.js";
import { completeValidated } from "../canvas/limit.js";
import {
  parseFirstLessonTeach,
  parseFirstTeach,
  parseNextLessonTeach,
  parseNextTeach,
} from "./parse.js";
import {
  firstLessonTeachPrompt,
  firstTeachPrompt,
  nextLessonTeachPrompt,
  nextTeachPrompt,
} from "./prompt.js";
import type { LessonTeachTarget, MaterialTeachTarget, TeachTarget } from "./target.js";

export interface PromptText {
  systemPrompt: string;
  user: string;
}

export interface FirstValue {
  plan: TeachPlanItem[];
  card: TeachCard;
  summary: string;
}

export interface NextValue {
  card: TeachCard;
  summary: string;
}

export type FirstOutcome = { ok: true; value: FirstValue } | { ok: false; reason: string };
export type NextOutcome = { ok: true; value: NextValue } | { ok: false; reason: string };

const EMPTY_STATE: TeachSectionState = { status: "teaching", plan: [], cards: [] };

export function thinkOf(settings: LearningSettings): boolean {
  return learningValue(normalizeLearning(settings), "think");
}

export async function firstPromptFor(
  target: TeachTarget,
  deps: CanvasTeachDeps,
  settings: LearningSettings,
): Promise<PromptText> {
  if (target.kind === "material") {
    const sectionText = await deps.readSection(target.material, target.section);
    return firstTeachPrompt({
      materialTitle: target.material.title,
      sectionTitle: target.section.title,
      sectionText,
      format: target.material.format,
      settings,
    });
  }
  return firstLessonTeachPrompt({
    courseTitle: target.courseTitle,
    topic: target.topic,
    otherCards: otherCardsFrom(target.doc, target.state ?? EMPTY_STATE),
    settings,
  });
}

function materialNextInput(
  target: MaterialTeachTarget,
  state: TeachSectionState,
  sectionText: string,
  index: number,
  settings: LearningSettings,
): Parameters<typeof nextTeachPrompt>[0] {
  return {
    materialTitle: target.material.title,
    sectionTitle: target.section.title,
    sectionText,
    format: target.material.format,
    plan: state.plan,
    index,
    priorCards: priorCardsFrom(target.doc, state),
    otherCards: otherCardsFrom(target.doc, state),
    linkedCards: linkedCardsFrom(target.doc, state),
    settings,
  };
}

function lessonNextPrompt(
  target: LessonTeachTarget,
  state: TeachSectionState,
  index: number,
  settings: LearningSettings,
): PromptText {
  return nextLessonTeachPrompt({
    courseTitle: target.courseTitle,
    topic: target.topic,
    plan: state.plan,
    index,
    priorCards: priorCardsFrom(target.doc, state),
    otherCards: otherCardsFrom(target.doc, state),
    linkedCards: linkedCardsFrom(target.doc, state),
    settings,
  });
}

export async function nextPromptFor(
  target: TeachTarget,
  deps: CanvasTeachDeps,
  state: TeachSectionState,
  index: number,
  settings: LearningSettings,
): Promise<PromptText> {
  if (target.kind === "material") {
    const planItem = state.plan[state.cards.length];
    if (planItem === undefined) throw new Error("找不到这一节");
    const sectionText = await deps.readSection(
      target.material,
      target.section,
      cardRange(target.material, target.section, planItem),
    );
    return nextTeachPrompt(materialNextInput(target, state, sectionText, index, settings));
  }
  return lessonNextPrompt(target, state, index, settings);
}

export async function parseFirstResult(
  target: TeachTarget,
  deps: CanvasTeachDeps,
  prompt: PromptText,
  think: boolean,
): Promise<FirstOutcome> {
  if (target.kind === "material") {
    const result = await completeValidated(
      deps,
      prompt.systemPrompt,
      prompt.user,
      (raw) => withLengthCheck(parseFirstTeach(raw, think)),
      shorterTeach,
    );
    return result.ok
      ? { ok: true, value: { plan: result.value.plan, card: result.value.card, summary: result.value.summary } }
      : result;
  }
  const result = await completeValidated(
    deps,
    prompt.systemPrompt,
    prompt.user,
    (raw) => withLessonCheck(parseFirstLessonTeach(raw, think)),
    shorterTeach,
  );
  return result.ok
    ? { ok: true, value: { plan: result.value.plan, card: result.value.card, summary: result.value.summary } }
    : result;
}

export async function parseNextResult(
  target: TeachTarget,
  deps: CanvasTeachDeps,
  prompt: PromptText,
  state: TeachSectionState,
  index: number,
  think: boolean,
): Promise<NextOutcome> {
  if (target.kind === "material") {
    const result = await completeValidated(
      deps,
      prompt.systemPrompt,
      prompt.user,
      (raw) => withLengthCheck(parseNextTeach(raw, index, state.plan.length, think)),
      shorterTeach,
    );
    return result.ok ? { ok: true, value: { card: result.value.card, summary: result.value.summary } } : result;
  }
  const result = await completeValidated(
    deps,
    prompt.systemPrompt,
    prompt.user,
    (raw) => withLessonCheck(parseNextLessonTeach(raw, index, state.plan.length, think)),
    shorterTeach,
  );
  return result.ok ? { ok: true, value: { card: result.value.card, summary: result.value.summary } } : result;
}
