import { describe, expect, it, vi } from "vitest";
import type { LessonCallRequest, LessonReview } from "../shared/lesson-calls.js";
import type { LessonCardView } from "../shared/lesson-card.js";
import { runLessonReview, type LessonReviewDeps } from "./lesson-review.js";
import { LESSON_REVIEW_SYSTEM_PROMPT } from "./lesson-review-core.js";

const request: LessonCallRequest = {
  type: "lesson-call",
  requestId: "r1",
  kind: "review",
  toolCallId: "call_1",
};

const card: LessonCardView = {
  n: 1,
  title: "乘积记号",
  section: "§5.1",
  pages: { from: 264, to: 265 },
  covers: ["5.1 乘积记号"],
  paragraphs: ["乘积记号的上下限和求和一样。"],
  check: "为什么 0! = 1？",
  terms: ["乘积"],
};

function deps(overrides: Partial<LessonReviewDeps> = {}): LessonReviewDeps {
  return {
    findCard: () => card,
    courseText: () => "主书：[[shelf/epp|离散数学]]",
    bookText: () => Promise.resolve({ ok: true, text: "Theorem 5.1.1 ...", label: "《epp》书内 pp.264–265" }),
    complete: () => Promise.resolve('{"verdict":"ok","issues":[]}'),
    model: { id: "haiku-test", same: false },
    save: vi.fn(),
    ...overrides,
  };
}

describe("runLessonReview", () => {
  it("returns 找不到这张卡 when the card is missing", async () => {
    const save = vi.fn();
    const complete = vi.fn();
    const reply = await runLessonReview(request, deps({ findCard: () => null, complete, save }));
    expect(reply).toEqual({
      type: "lesson-call-reply",
      requestId: "r1",
      toolCallId: "call_1",
      ok: false,
      error: "找不到这张卡",
    });
    expect(complete).not.toHaveBeenCalled();
    expect(save).not.toHaveBeenCalled();
  });

  it("marks unchecked without calling the model when pages are missing", async () => {
    const save = vi.fn();
    const complete = vi.fn();
    const reply = await runLessonReview(
      request,
      deps({ findCard: () => ({ ...card, pages: undefined }), complete, save }),
    );
    expect(reply).toMatchObject({ type: "lesson-call-reply", ok: true, kind: "review" });
    if (reply.ok && reply.kind === "review") expect(reply.review.verdict).toBe("unchecked");
    expect(complete).not.toHaveBeenCalled();
    expect(save).toHaveBeenCalledTimes(1);
  });

  it("marks unchecked when the course has no shelf link", async () => {
    const save = vi.fn();
    const complete = vi.fn();
    const reply = await runLessonReview(request, deps({ courseText: () => "没有链书", complete, save }));
    expect(reply.ok).toBe(true);
    if (reply.ok && reply.kind === "review") {
      expect(reply.review.verdict).toBe("unchecked");
      expect(reply.review.reason).toContain("链到书");
    }
    expect(complete).not.toHaveBeenCalled();
    expect(save).toHaveBeenCalledTimes(1);
  });

  it("marks unchecked when the book text cannot be read", async () => {
    const save = vi.fn();
    const complete = vi.fn();
    const reply = await runLessonReview(
      request,
      deps({
        bookText: () => Promise.resolve({ ok: false, reason: "书房里没有 epp" }),
        complete,
        save,
      }),
    );
    expect(reply.ok).toBe(true);
    if (reply.ok && reply.kind === "review") {
      expect(reply.review).toEqual({
        verdict: "unchecked",
        issues: [],
        reason: "书房里没有 epp",
        model: "haiku-test",
        same: false,
      });
    }
    expect(complete).not.toHaveBeenCalled();
    expect(save).toHaveBeenCalledTimes(1);
  });

  it("sends the card markdown and book pages, then saves the review", async () => {
    const save = vi.fn();
    const complete = vi
      .fn()
      .mockResolvedValue(
        '好的 {"verdict":"doubt","issues":[{"claim":"上下限可以不同","book":"for every integer n ≥ m","fix":"同一组上下限"}]} 完',
      );
    const reply = await runLessonReview(request, deps({ complete, save }));
    expect(complete).toHaveBeenCalledTimes(1);
    const [systemPrompt, user] = complete.mock.calls[0] ?? [];
    expect(systemPrompt).toBe(
      LESSON_REVIEW_SYSTEM_PROMPT,
    );
    expect(user).toContain("### 第 1 张 · 乘积记号（§5.1 · 原书 pp.264–265）");
    expect(user).toContain("乘积记号的上下限和求和一样。");
    expect(user).toContain("原书（《epp》书内 pp.264–265）：\nTheorem 5.1.1 ...");
    const expected: LessonReview = {
      verdict: "doubt",
      issues: [{ claim: "上下限可以不同", book: "for every integer n ≥ m", fix: "同一组上下限" }],
      model: "haiku-test",
      same: false,
    };
    expect(save).toHaveBeenCalledWith(expected);
    expect(reply).toEqual({
      type: "lesson-call-reply",
      requestId: "r1",
      toolCallId: "call_1",
      ok: true,
      kind: "review",
      review: expected,
    });
  });

  it("treats doubt with no issues as ok", async () => {
    const save = vi.fn();
    const reply = await runLessonReview(
      request,
      deps({ complete: () => Promise.resolve('{"verdict":"doubt","issues":[]}'), save }),
    );
    expect(reply.ok).toBe(true);
    if (reply.ok && reply.kind === "review") expect(reply.review).toMatchObject({ verdict: "ok", issues: [] });
    expect(save).toHaveBeenCalledWith(expect.objectContaining({ verdict: "ok", issues: [] }));
  });

  it("retries once with the parse error appended when the first reply is unusable", async () => {
    const save = vi.fn();
    const complete = vi
      .fn()
      .mockResolvedValueOnce("没有 JSON")
      .mockResolvedValueOnce('{"verdict":"ok","issues":[]}');
    const reply = await runLessonReview(request, deps({ complete, save }));
    expect(reply.ok).toBe(true);
    expect(complete).toHaveBeenCalledTimes(2);
    const secondUser = complete.mock.calls[1]?.[1] as string;
    expect(secondUser).toContain("上一次的输出有问题：没有读出 JSON");
    expect(save).toHaveBeenCalledTimes(1);
  });

  it("fails with 审核结果看不懂 when both replies are unusable", async () => {
    const save = vi.fn();
    const complete = vi.fn().mockResolvedValue("{}");
    const reply = await runLessonReview(request, deps({ complete, save }));
    expect(reply).toEqual({
      type: "lesson-call-reply",
      requestId: "r1",
      toolCallId: "call_1",
      ok: false,
      error: "审核结果看不懂",
    });
    expect(complete).toHaveBeenCalledTimes(2);
    expect(save).not.toHaveBeenCalled();
  });

  it("does not send page notes or a previous review to the reviewer", async () => {
    const complete = vi.fn().mockResolvedValue('{"verdict":"ok","issues":[]}');
    const withNotes: LessonCardView = {
      ...card,
      review: {
        verdict: "doubt",
        issues: [{ claim: "旧说法", book: "原书旧说法", fix: "旧建议" }],
        model: "haiku-old",
        same: false,
      },
      notes: [
        { paragraph: 0, question: "旧问题", answer: "旧回答", at: "2026-12-16T10:00:00.000Z" },
      ],
    };
    await runLessonReview(request, deps({ findCard: () => withNotes, complete }));
    const user = complete.mock.calls[0]?.[1] as string;
    expect(user).not.toContain("页边提问：");
    expect(user).not.toContain("审核");
  });
});
