import type { LessonReview } from "../shared/lesson-calls.js";
import { lessonReviewFrom } from "../shared/lesson-calls.js";
import { completeValidated } from "./canvas/limit.js";
import { extractJson } from "./route-read.js";

export const LESSON_REVIEW_SYSTEM_PROMPT = `你是审稿人，只做一件事：对照给你的原书文字，找出学习卡里写错的事实——定义、定理的条件和结论、公式、例题和定理的编号。
只列和原书矛盾、会让人学错的地方。下面这些都不算错，不要列：意思一样只是说法或译法不同；原书没写到的引申、例子、解释、比喻；讲法、详略、顺序；页码差一两页；卡里提到别的卡。
列每一条之前先自问：照卡里这句学，会不会学到和原书相反或不成立的东西？不会就不列。
只输出一个 JSON：{"verdict":"ok"|"doubt","issues":[{"claim":"卡里那句原话","book":"原书怎么写（引原文）","fix":"改成什么","wrong":true|false}]}。wrong 写这句是不是真的错了。没有写错的地方时 verdict 为 ok、issues 为空数组，这很常见。`;

export interface ReviewModelInfo {
  id: string;
  same: boolean;
}

export type ReviewParseResult = { ok: true; review: LessonReview } | { ok: false; error: string };

function onlyWrongIssues(value: Record<string, unknown>): Record<string, unknown> {
  if (!Array.isArray(value.issues)) return value;
  const kept = (value.issues as unknown[]).filter(
    (item) => typeof item !== "object" || item === null || (item as { wrong?: unknown }).wrong !== false,
  );
  if (kept.length === value.issues.length) return value;
  return { ...value, issues: kept, verdict: kept.length === 0 ? "ok" : value.verdict };
}

export function parseReviewReply(raw: string, model: ReviewModelInfo): ReviewParseResult {
  const json = extractJson(raw);
  if (json === null) return { ok: false, error: "没有读出 JSON" };
  let value: unknown;
  try {
    value = JSON.parse(json);
  } catch (error) {
    return { ok: false, error: `JSON 解析失败：${error instanceof Error ? error.message : String(error)}` };
  }
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return { ok: false, error: "JSON 不是对象" };
  }
  const candidate = value as { verdict?: unknown };
  if (candidate.verdict !== "ok" && candidate.verdict !== "doubt") {
    return { ok: false, error: "verdict 只能是 ok 或 doubt" };
  }
  const checked = onlyWrongIssues(value as Record<string, unknown>);
  const review = lessonReviewFrom({
    ...checked,
    model: model.id,
    same: model.same,
  });
  if (review === null) return { ok: false, error: "issues 格式不对" };
  return { ok: true, review };
}

export function reviewUserPrompt(cardMarkdown: string, sourceLabel: string, sourceText: string): string {
  return `${cardMarkdown}\n\n原书（${sourceLabel}）：\n${sourceText}`;
}

export async function completeLessonReview(input: {
  user: string;
  model: ReviewModelInfo;
  complete(systemPrompt: string, user: string): Promise<string>;
}): Promise<{ ok: true; review: LessonReview } | { ok: false; error: string }> {
  const result = await completeValidated(
    { complete: input.complete },
    LESSON_REVIEW_SYSTEM_PROMPT,
    input.user,
    (raw) => {
      const parsed = parseReviewReply(raw, input.model);
      return parsed.ok ? { ok: true, value: parsed.review } : { ok: false, reason: parsed.error };
    },
  );
  return result.ok ? { ok: true, review: result.value } : { ok: false, error: "审核结果看不懂" };
}
