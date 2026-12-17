import { describe, expect, it, vi } from "vitest";
import type { LessonAskRequest, LessonNote } from "../shared/lesson-calls.js";
import type { LessonCardView } from "../shared/lesson-card.js";
import { runLessonAsk, type LessonAskDeps } from "./lesson-ask.js";

const request: LessonAskRequest = {
  type: "lesson-call",
  requestId: "r1",
  kind: "ask",
  toolCallId: "call_1",
  paragraph: 1,
  question: "  为什么要分离最后一项？  ",
};

const SYSTEM_PROMPT =
  "你在学习卡的页边回答读者对某一段的提问。只回答这个问题，用中文，三到六句，必要时用 $…$ 写公式。依据是这张卡和给你的原书文字；原书没有写到的要说明是你的补充。不要重写或复述整段正文，不要出题，不要说「好问题」之类的话。";

const note = (overrides: Partial<LessonNote> = {}): LessonNote => ({
  paragraph: 1,
  question: "前面的问题",
  answer: "前面的回答",
  at: "2026-12-16T09:00:00.000Z",
  ...overrides,
});

const card: LessonCardView = {
  n: 1,
  title: "乘积记号",
  section: "§5.1",
  pages: { from: 264, to: 265 },
  covers: ["5.1 乘积记号"],
  paragraphs: ["第一段正文。", "递归写法也一样：分离最后一项。"],
  check: "为什么 0! = 1？",
  terms: ["乘积"],
};

function deps(overrides: Partial<LessonAskDeps> = {}): LessonAskDeps {
  return {
    findCard: () => card,
    courseText: () => "主书：[[shelf/epp|离散数学]]",
    bookText: () => Promise.resolve({ ok: true, text: "Theorem 5.1.1 ...", label: "《epp》书内 pp.264–265" }),
    complete: () => Promise.resolve("  因为要对任意 n 说话。  "),
    save: vi.fn(),
    now: () => "2026-12-16T10:00:00.000Z",
    ...overrides,
  };
}

describe("runLessonAsk", () => {
  it("returns 找不到这张卡 when the card is missing", async () => {
    const save = vi.fn();
    const complete = vi.fn();
    const reply = await runLessonAsk(request, deps({ findCard: () => null, complete, save }));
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

  it("returns 这张卡没有这一段 when the paragraph is out of range", async () => {
    const complete = vi.fn();
    for (const paragraph of [2, -1, 1.5]) {
      const reply = await runLessonAsk({ ...request, paragraph }, deps({ complete }));
      expect(reply).toEqual({
        type: "lesson-call-reply",
        requestId: "r1",
        toolCallId: "call_1",
        ok: false,
        error: "这张卡没有这一段",
      });
    }
    expect(complete).not.toHaveBeenCalled();
  });

  it("sends the card, target paragraph, book pages, and saves the note", async () => {
    const save = vi.fn();
    const complete = vi.fn().mockResolvedValue("  因为可以对前 n−1 项整块用归纳假设。  ");
    const reply = await runLessonAsk(request, deps({ complete, save }));
    expect(complete).toHaveBeenCalledTimes(1);
    const [systemPrompt, user] = complete.mock.calls[0] ?? [];
    expect(systemPrompt).toBe(SYSTEM_PROMPT);
    expect(user).toContain("### 第 1 张 · 乘积记号（§5.1 · 原书 pp.264–265）");
    expect(user).toContain("读者问的是第 2 段：递归写法也一样：分离最后一项。");
    expect(user).toContain("这次的问题：为什么要分离最后一项？");
    expect(user).toContain("原书（《epp》书内 pp.264–265）：\nTheorem 5.1.1 ...");
    const expected: LessonNote = {
      paragraph: 1,
      question: "为什么要分离最后一项？",
      answer: "因为可以对前 n−1 项整块用归纳假设。",
      at: "2026-12-16T10:00:00.000Z",
    };
    expect(save).toHaveBeenCalledWith(expected);
    expect(reply).toEqual({
      type: "lesson-call-reply",
      requestId: "r1",
      toolCallId: "call_1",
      ok: true,
      kind: "ask",
      note: expected,
    });
  });

  it("includes only the last four earlier notes on the same paragraph, in time order", async () => {
    const notes = [
      note({ at: "2026-12-16T08:06:00.000Z", answer: "答六" }),
      note({ at: "2026-12-16T08:01:00.000Z", answer: "答一" }),
      note({ at: "2026-12-16T08:03:00.000Z", answer: "答三" }),
      note({ paragraph: 0, at: "2026-12-16T08:09:00.000Z", answer: "别的段" }),
      note({ at: "2026-12-16T08:02:00.000Z", answer: "答二" }),
      note({ at: "2026-12-16T08:05:00.000Z", answer: "答五" }),
      note({ at: "2026-12-16T08:04:00.000Z", answer: "答四" }),
    ];
    const complete = vi.fn().mockResolvedValue("新回答");
    await runLessonAsk(request, deps({ findCard: () => ({ ...card, notes }), complete }));
    const user = complete.mock.calls[0]?.[1] as string;
    const prior = user.slice(user.indexOf("以前的问答："), user.indexOf("这次的问题："));
    expect(prior).not.toContain("答一");
    expect(prior).not.toContain("别的段");
    expect(prior.indexOf("答三")).toBeLessThan(prior.indexOf("答四"));
    expect(prior.indexOf("答四")).toBeLessThan(prior.indexOf("答五"));
    expect(prior.indexOf("答五")).toBeLessThan(prior.indexOf("答六"));
    expect(prior).toContain("问：前面的问题\n答：答三");
  });

  it("says 这次没有原书文字 when pages, course link, or book text are missing", async () => {
    const noPages = vi.fn().mockResolvedValue("答");
    await runLessonAsk(request, deps({ findCard: () => ({ ...card, pages: undefined }), complete: noPages }));
    expect(noPages.mock.calls[0]?.[1]).toContain("这次没有原书文字");

    const noCourse = vi.fn().mockResolvedValue("答");
    await runLessonAsk(request, deps({ courseText: () => "没有链书", complete: noCourse }));
    expect(noCourse.mock.calls[0]?.[1]).toContain("这次没有原书文字");

    const noBook = vi.fn().mockResolvedValue("答");
    const bookText = vi.fn().mockResolvedValue({ ok: false, reason: "书房里没有 epp" });
    const reply = await runLessonAsk(request, deps({ bookText, complete: noBook }));
    expect(reply.ok).toBe(true);
    expect(noBook.mock.calls[0]?.[1]).toContain("这次没有原书文字");
  });

  it("clips the question to 300 chars and the answer to 1200 chars", async () => {
    const save = vi.fn();
    const complete = vi.fn().mockResolvedValue(`  ${"答".repeat(1201)}  `);
    const reply = await runLessonAsk(
      { ...request, question: `  ${"问".repeat(301)}  ` },
      deps({ complete, save }),
    );
    expect(reply.ok).toBe(true);
    if (reply.ok && reply.kind === "ask") {
      expect([...reply.note.question]).toHaveLength(301);
      expect([...reply.note.answer]).toHaveLength(1201);
    }
    expect(complete.mock.calls[0]?.[1]).toContain("…");
  });

  it("fails with 没有得到回答 when the model returns nothing", async () => {
    const save = vi.fn();
    const reply = await runLessonAsk(request, deps({ complete: () => Promise.resolve("   "), save }));
    expect(reply).toEqual({
      type: "lesson-call-reply",
      requestId: "r1",
      toolCallId: "call_1",
      ok: false,
      error: "没有得到回答",
    });
    expect(save).not.toHaveBeenCalled();
  });

  it("turns a thrown error into ok false with its reason", async () => {
    const reply = await runLessonAsk(
      request,
      deps({
        complete: () => Promise.reject(new Error("connection lost")),
      }),
    );
    expect(reply).toEqual({
      type: "lesson-call-reply",
      requestId: "r1",
      toolCallId: "call_1",
      ok: false,
      error: "connection lost",
    });
  });

  it("does not repeat earlier notes in the card markdown", async () => {
    const notes = [
      note({
        paragraph: 1,
        question: "旧问题甲",
        answer: "旧回答甲",
        at: "2026-12-16T08:01:00.000Z",
      }),
      note({
        paragraph: 1,
        question: "旧问题乙",
        answer: "旧回答乙",
        at: "2026-12-16T08:02:00.000Z",
      }),
    ];
    const complete = vi.fn().mockResolvedValue("新回答");
    await runLessonAsk(request, deps({ findCard: () => ({ ...card, notes }), complete }));
    const user = complete.mock.calls[0]?.[1] as string;
    expect(user.split("旧问题甲")).toHaveLength(2);
    expect(user.split("旧问题乙")).toHaveLength(2);
    expect(user).not.toContain("页边提问：");
  });
});
