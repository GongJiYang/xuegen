import type { LessonReview } from "../shared/lesson-calls.js";
import { lessonReviewFrom } from "../shared/lesson-calls.js";
import { completeValidated } from "./canvas/limit.js";
import { extractJson } from "./route-read.js";

export const LESSON_REVIEW_SYSTEM_PROMPT =
  '你是审稿人，只做一件事：对照给你的原书文字，检查学习卡里的事实性说法——定义、定理的条件和结论、公式、例题和定理的编号、页码。讲法、详略、顺序、比喻都不评价。原书没写到的引申说法不算错，除非和原书矛盾。只输出一个 JSON：{"verdict":"ok"|"doubt","issues":[{"claim":"卡里那句原话","book":"原书怎么写（引原文）","fix":"建议改成什么"}]}。没有问题时 verdict 为 ok、issues 为空数组。';

export interface ReviewModelInfo {
  id: string;
  same: boolean;
}

export type ReviewParseResult = { ok: true; review: LessonReview } | { ok: false; error: string };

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
  const review = lessonReviewFrom({
    ...(value as Record<string, unknown>),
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
