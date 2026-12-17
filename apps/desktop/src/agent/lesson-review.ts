import type { LessonCallReply, LessonCallRequest, LessonReview } from "../shared/lesson-calls.js";
import { lessonReviewFrom } from "../shared/lesson-calls.js";
import type { LessonCardView } from "../shared/lesson-card.js";
import { courseBook, type BookTextResult } from "./book-text.js";
import { cardPromptMarkdown } from "./lecture-raw.js";
import { extractJson } from "./route-read.js";

const SYSTEM_PROMPT =
  '你是审稿人，只做一件事：对照给你的原书文字，检查学习卡里的事实性说法——定义、定理的条件和结论、公式、例题和定理的编号、页码。讲法、详略、顺序、比喻都不评价。原书没写到的引申说法不算错，除非和原书矛盾。只输出一个 JSON：{"verdict":"ok"|"doubt","issues":[{"claim":"卡里那句原话","book":"原书怎么写（引原文）","fix":"建议改成什么"}]}。没有问题时 verdict 为 ok、issues 为空数组。';

export interface LessonReviewDeps {
  findCard(toolCallId: string): LessonCardView | null;
  courseText(): string | null;
  bookText(book: string, from: number, to: number): Promise<BookTextResult>;
  complete(systemPrompt: string, user: string): Promise<string>;
  model: { id: string; same: boolean };
  save(review: LessonReview): void | Promise<void>;
}

function parseReviewReply(
  raw: string,
  model: { id: string; same: boolean },
): { ok: true; review: LessonReview } | { ok: false; error: string } {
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

export async function runLessonReview(
  request: LessonCallRequest,
  deps: LessonReviewDeps,
): Promise<LessonCallReply> {
  const okReply = (review: LessonReview): LessonCallReply => ({
    type: "lesson-call-reply",
    requestId: request.requestId,
    toolCallId: request.toolCallId,
    ok: true,
    kind: "review",
    review,
  });
  const failReply = (error: string): LessonCallReply => ({
    type: "lesson-call-reply",
    requestId: request.requestId,
    toolCallId: request.toolCallId,
    ok: false,
    error,
  });
  const uncheckedReply = async (reason: string): Promise<LessonCallReply> => {
    const review: LessonReview = {
      verdict: "unchecked",
      issues: [],
      reason,
      model: deps.model.id,
      same: deps.model.same,
    };
    await deps.save(review);
    return okReply(review);
  };
  try {
    const card = deps.findCard(request.toolCallId);
    if (card === null) return failReply("找不到这张卡");
    if (card.pages === undefined) return await uncheckedReply("卡片没有页码");
    const course = deps.courseText();
    const book = course === null ? null : courseBook(course);
    if (book === null) return await uncheckedReply("课程页没有链到书");
    const source = await deps.bookText(book, card.pages.from, card.pages.to);
    if (!source.ok) return await uncheckedReply(source.reason);
    const user = `${cardPromptMarkdown(card)}\n\n原书（${source.label}）：\n${source.text}`;
    const first = parseReviewReply(await deps.complete(SYSTEM_PROMPT, user), deps.model);
    let review: LessonReview;
    if (first.ok) {
      review = first.review;
    } else {
      const retryUser = `${user}\n\n上一次的输出有问题：${first.error}。请改正后重新只输出 JSON。`;
      const second = parseReviewReply(await deps.complete(SYSTEM_PROMPT, retryUser), deps.model);
      if (!second.ok) return failReply("审核结果看不懂");
      review = second.review;
    }
    await deps.save(review);
    return okReply(review);
  } catch (error) {
    return failReply(error instanceof Error ? error.message : String(error));
  }
}
