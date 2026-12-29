import type { LessonCallReply, LessonCallRequest, LessonReview } from "../shared/lesson-calls.js";
import type { LessonCardView } from "../shared/lesson-card.js";
import { courseBook, type BookTextResult } from "./book-text.js";
import { cardPromptMarkdown } from "./lecture-raw.js";
import { completeLessonReview, reviewUserPrompt, type ReviewModelInfo } from "./lesson-review-core.js";

export interface LessonReviewDeps {
  findCard(toolCallId: string): LessonCardView | null;
  courseText(): string | null;
  bookText(book: string, from: number, to: number): Promise<BookTextResult>;
  complete(systemPrompt: string, user: string): Promise<string>;
  model: ReviewModelInfo;
  save(review: LessonReview): void | Promise<void>;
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
    const user = reviewUserPrompt(cardPromptMarkdown(card), source.label, source.text);
    const result = await completeLessonReview({ user, model: deps.model, complete: deps.complete });
    if (!result.ok) return failReply(result.error);
    await deps.save(result.review);
    return okReply(result.review);
  } catch (error) {
    return failReply(error instanceof Error ? error.message : String(error));
  }
}
