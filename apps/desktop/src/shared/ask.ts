/**
 * `ask_user` (#196): the shared shape of a question card.
 *
 * Pure validation and clipping live here so the agent, the protocol and the
 * renderer agree on what a usable question is. Invalid arguments return null:
 * the card then falls back to the plain tool row instead of showing a broken
 * question.
 */

/** 「问你一下」(#196): one question with 2–4 options the learner picks from, or answers in their own words. */
export interface AskOption {
  label: string;
  detail?: string | undefined;
  recommended?: boolean | undefined;
}

export interface AskView {
  question: string;
  why?: string | undefined;
  options: AskOption[];
}

const QUESTION_MAX = 120;
const WHY_MAX = 120;
const LABEL_MAX = 40;
const DETAIL_MAX = 80;

/** Clip a string to `max` characters, appending an ellipsis when it was longer. */
function clip(value: string, max: number): string {
  const chars = [...value];
  return chars.length > max ? `${chars.slice(0, max).join("")}…` : value;
}

function textOf(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim();
  return trimmed === "" ? undefined : trimmed;
}

function optionFrom(value: unknown): AskOption | null {
  if (typeof value !== "object" || value === null) return null;
  const candidate = value as { label?: unknown; detail?: unknown; recommended?: unknown };
  const label = textOf(candidate.label);
  if (label === undefined) return null;
  const detail = textOf(candidate.detail);
  const option: AskOption = {
    label: clip(label, LABEL_MAX),
    recommended: candidate.recommended === true,
    ...(detail !== undefined ? { detail: clip(detail, DETAIL_MAX) } : {}),
  };
  return option;
}

/**
 * Validate `ask_user` arguments.
 *
 * Returns null when they are not a usable question (the card then falls back to
 * the plain tool row): a blank question, fewer than 2 or more than 4 options, or
 * a blank label. At most one option is `recommended`; if more are marked, all
 * are cleared rather than guessing.
 */
export function askFromArgs(args: unknown): AskView | null {
  if (typeof args !== "object" || args === null) return null;
  const candidate = args as { question?: unknown; why?: unknown; options?: unknown };
  const question = textOf(candidate.question);
  if (question === undefined) return null;
  if (!Array.isArray(candidate.options)) return null;
  if (candidate.options.length < 2 || candidate.options.length > 4) return null;
  const options: AskOption[] = [];
  for (const raw of candidate.options) {
    const option = optionFrom(raw);
    if (option === null) return null;
    options.push(option);
  }
  const recommended = options.filter((option) => option.recommended === true).length;
  if (recommended > 1) {
    for (const option of options) option.recommended = false;
  }
  const why = textOf(candidate.why);
  return {
    question: clip(question, QUESTION_MAX),
    ...(why !== undefined ? { why: clip(why, WHY_MAX) } : {}),
    options,
  };
}
