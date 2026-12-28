import { describe, expect, it } from "vitest";
import { historyFromEntries, historyFromMessages, withQueued, withStreamingAssistant } from "./history.js";
import { createEventMapperState } from "./event-mapper.js";
import type { ChatMessage } from "../shared/protocol.js";

describe("historyFromMessages", () => {
  it("keeps user and assistant text and drops everything else", () => {
    const messages = [
      { role: "system", content: "system prompt" },
      { role: "user", content: "question" },
      { role: "assistant", content: [{ type: "text", text: "answer" }] },
      { role: "toolResult", toolCallId: "x", content: [{ type: "text", text: "result" }] },
    ];
    const history = historyFromMessages(messages, "session");
    expect(history.map((entry) => entry.role)).toEqual(["user", "assistant"]);
    expect(history[1]?.markdown).toBe("answer");
    expect(history.every((entry) => entry.streaming === false)).toBe(true);
    expect(history.every((entry) => entry.toolCalls.length === 0)).toBe(true);
  });

  it("assigns distinct ids that include the prefix and index", () => {
    const history = historyFromMessages(
      [
        { role: "user", content: "a" },
        { role: "user", content: "b" },
      ],
      "pre",
    );
    expect(history[0]?.id).toBe("pre-history-0");
    expect(history[1]?.id).toBe("pre-history-1");
  });

  it("skips messages with no extractable text", () => {
    const history = historyFromMessages(
      [
        { role: "assistant", content: [] },
        { role: "user", content: "" },
      ],
      "pre",
    );
    expect(history).toHaveLength(0);
  });

  it("handles malformed entries without throwing", () => {
    expect(historyFromMessages([null, undefined, 42, { role: "user" }], "pre")).toHaveLength(0);
  });
});

describe("historyFromEntries", () => {
  const entries = [
    { type: "session" },
    { type: "message", message: { role: "user", content: "q1" } },
    { type: "message", message: { role: "assistant", content: [{ type: "text", text: "a1" }] } },
    { type: "compaction", summary: "…", firstKeptEntryId: "x" },
    { type: "message", message: { role: "user", content: "q2" } },
    { type: "message", message: { role: "toolResult", content: "tool" } },
    null,
  ];

  it("keeps the original messages visible after a compaction", () => {
    const { messages } = historyFromEntries(entries, "s");
    expect(messages.map((message) => message.markdown)).toEqual(["q1", "a1", "q2"]);
  });

  it("puts a compaction note where the compaction entry was recorded", () => {
    const { notes } = historyFromEntries(entries, "s");
    expect(notes).toEqual([{ beforeIndex: 2, kind: "compaction" }]);
  });

  it("carries the entry's timestamp into the restored message's `at`", () => {
    const { messages } = historyFromEntries(
      [
        { type: "message", timestamp: "2026-11-05T09:12:00.000Z", message: { role: "user", content: "q" } },
        { type: "message", message: { role: "assistant", content: [{ type: "text", text: "a" }] } },
      ],
      "s",
    );
    expect(messages[0]?.at).toBe("2026-11-05T09:12:00.000Z");
    expect(messages[1]?.at).toBeUndefined();
  });
});

describe("historyFromEntries tool calls", () => {
  const assistant = {
    role: "assistant",
    content: [
      { type: "text", text: "先查一下" },
      { type: "toolCall", id: "call_1", name: "bash", arguments: { command: "ls" } },
      { type: "toolCall", id: "call_2", name: "read", arguments: { path: "a.md" } },
    ],
  };

  it("restores tool calls and folds their results back in", () => {
    const { messages } = historyFromEntries(
      [
        { type: "message", message: { role: "user", content: "看看" } },
        { type: "message", message: assistant },
        {
          type: "message",
          message: {
            role: "toolResult",
            toolCallId: "call_1",
            toolName: "bash",
            content: [{ type: "text", text: "文件列表" }],
            isError: false,
          },
        },
        {
          type: "message",
          message: {
            role: "toolResult",
            toolCallId: "call_2",
            toolName: "read",
            content: [{ type: "text", text: "读失败" }],
            isError: true,
          },
        },
      ],
      "s",
    );

    expect(messages).toHaveLength(2);
    const calls = messages[1]?.toolCalls ?? [];
    expect(calls).toHaveLength(2);
    expect(calls[0]).toMatchObject({
      toolCallId: "call_1",
      toolName: "bash",
      status: "success",
      resultText: "文件列表",
      argsSummary: '{"command":"ls"}',
    });
    expect(calls[1]).toMatchObject({
      toolCallId: "call_2",
      toolName: "read",
      status: "error",
      resultText: "读失败",
      argsSummary: '{"path":"a.md"}',
    });
  });

  it("carries the question on a restored ask_user call (#196)", () => {
    const { messages } = historyFromEntries(
      [
        { type: "message", message: { role: "user", content: "删了吧" } },
        {
          type: "message",
          message: {
            role: "assistant",
            content: [
              {
                type: "toolCall",
                id: "call_ask",
                name: "ask_user",
                arguments: {
                  question: "要不要删掉这门课？",
                  options: [{ label: "删除", recommended: true }, { label: "保留" }],
                },
              },
            ],
          },
        },
      ],
      "s",
    );
    expect(messages[1]?.toolCalls[0]?.ask).toEqual({
      question: "要不要删掉这门课？",
      options: [
        { label: "删除", recommended: true },
        { label: "保留", recommended: false },
      ],
    });
  });

  it("leaves ask off when a restored ask_user call is not usable", () => {
    const { messages } = historyFromEntries(
      [
        { type: "message", message: { role: "user", content: "选一个" } },
        {
          type: "message",
          message: {
            role: "assistant",
            content: [
              {
                type: "toolCall",
                id: "call_ask",
                name: "ask_user",
                arguments: { question: "选一个", options: [{ label: "A" }] },
              },
            ],
          },
        },
      ],
      "s",
    );
    expect(messages[1]?.toolCalls[0]?.ask).toBeUndefined();
  });

  it("carries the card on a restored lesson_card call (#555 1/7)", () => {
    const { messages } = historyFromEntries(
      [
        { type: "message", message: { role: "user", content: "开始第 1 节" } },
        {
          type: "message",
          message: {
            role: "assistant",
            content: [
              {
                type: "toolCall",
                id: "call_card",
                name: "lesson_card",
                arguments: {
                  n: 2,
                  title: "函数的复合",
                  section: "§5.1",
                  pages: { from: 12, to: 15 },
                  covers: ["5.1 复合的定义"],
                  paragraphs: ["第一段。", "第二段。"],
                  check: "求 $f(g(1))$。",
                  terms: ["复合"],
                },
              },
            ],
          },
        },
      ],
      "s",
    );
    expect(messages[1]?.toolCalls[0]?.card).toEqual({
      n: 2,
      title: "函数的复合",
      section: "§5.1",
      pages: { from: 12, to: 15 },
      covers: ["5.1 复合的定义"],
      paragraphs: ["第一段。", "第二段。"],
      check: "求 $f(g(1))$。",
      terms: ["复合"],
    });
  });

  it("leaves card off when a restored lesson_card call is not usable", () => {
    const { messages } = historyFromEntries(
      [
        { type: "message", message: { role: "user", content: "开始" } },
        {
          type: "message",
          message: {
            role: "assistant",
            content: [
              {
                type: "toolCall",
                id: "call_card",
                name: "lesson_card",
                arguments: { n: 0, title: "标题", paragraphs: ["正文"] },
              },
            ],
          },
        },
      ],
      "s",
    );
    expect(messages[1]?.toolCalls[0]?.card).toBeUndefined();
    expect(messages[1]?.toolCalls[0]?.toolName).toBe("lesson_card");
  });

  it("keeps a tool-only assistant message so its steps still count", () => {
    const { messages } = historyFromEntries(
      [
        { type: "message", message: { role: "user", content: "查一下" } },
        {
          type: "message",
          message: {
            role: "assistant",
            content: [
              { type: "toolCall", id: "call_1", name: "bash", arguments: { command: "ls" } },
            ],
          },
        },
        {
          type: "message",
          message: {
            role: "toolResult",
            toolCallId: "call_1",
            toolName: "bash",
            content: [{ type: "text", text: "文件列表" }],
            isError: false,
          },
        },
        { type: "message", message: { role: "assistant", content: [{ type: "text", text: "答" }] } },
      ],
      "s",
    );

    expect(messages.map((message) => message.markdown)).toEqual(["查一下", "", "答"]);
    expect(messages[1]?.toolCalls).toEqual([
      {
        toolCallId: "call_1",
        toolName: "bash",
        argsSummary: '{"command":"ls"}',
        status: "success",
        resultText: "文件列表",
      },
    ]);
  });

  it("ignores a tool result with no matching call", () => {
    const { messages } = historyFromEntries(
      [
        { type: "message", message: { role: "user", content: "q" } },
        { type: "message", message: { role: "assistant", content: [{ type: "text", text: "a" }] } },
        {
          type: "message",
          message: {
            role: "toolResult",
            toolCallId: "missing",
            content: [{ type: "text", text: "x" }],
            isError: false,
          },
        },
      ],
      "s",
    );

    expect(messages.map((message) => message.markdown)).toEqual(["q", "a"]);
    expect(messages[1]?.toolCalls).toEqual([]);
  });

  it("leaves user messages without tool calls", () => {
    const { messages } = historyFromEntries(
      [
        { type: "message", message: { role: "user", content: "q" } },
        { type: "message", message: { role: "assistant", content: [{ type: "text", text: "a" }] } },
      ],
      "s",
    );

    expect(messages[0]?.toolCalls).toEqual([]);
  });
});

describe("historyFromMessages automatic retry", () => {
  const failed = { role: "assistant", stopReason: "error", errorMessage: "terminated", content: [] };
  const answered = { role: "assistant", stopReason: "stop", content: [{ type: "text", text: "answer" }] };

  it("marks a failure that a later answer recovered from", () => {
    const history = historyFromMessages(
      [{ role: "user", content: "q" }, failed, answered],
      "pre",
    );

    expect(history[1]?.retry).toBe("recovered");
    expect(history[1]?.errorMessage).toBe("terminated");
    expect(history[2]?.retry).toBeUndefined();
  });

  it("does not mark a failure followed directly by a new user question", () => {
    const history = historyFromMessages(
      [{ role: "user", content: "q" }, failed, { role: "user", content: "q again" }, answered],
      "pre",
    );

    expect(history[1]?.retry).toBeUndefined();
  });

  it("does not mark a failure answered by another failure", () => {
    const history = historyFromMessages([{ role: "user", content: "q" }, failed, failed], "pre");

    expect(history[1]?.retry).toBeUndefined();
  });

  it("does not mark a user stop (aborted is not a failure)", () => {
    const history = historyFromMessages(
      [
        { role: "user", content: "q" },
        { role: "assistant", stopReason: "aborted", errorMessage: "Operation aborted", content: [{ type: "text", text: "部分" }] },
        answered,
      ],
      "pre",
    );

    expect(history[1]?.retry).toBeUndefined();
  });

  it("keeps the last failure with its error when no retry recovered from it", () => {
    const history = historyFromMessages([{ role: "user", content: "q" }, failed], "pre");

    expect(history.map((entry) => entry.role)).toEqual(["user", "assistant"]);
    expect(history[0]).not.toHaveProperty("unanswered");
    expect(history[1]).toMatchObject({ markdown: "", errorMessage: "terminated" });
    expect(history[1]?.retry).toBeUndefined();
  });

  it("keeps a failed attempt that carried text, with its error", () => {
    const history = historyFromMessages(
      [
        { role: "user", content: "q" },
        { role: "assistant", stopReason: "error", errorMessage: "terminated", content: [{ type: "text", text: "部分" }] },
      ],
      "pre",
    );

    expect(history[1]?.markdown).toBe("部分");
    expect(history[1]?.errorMessage).toBe("terminated");
    expect(history[1]?.retry).toBeUndefined();
  });
});

describe("historyFromEntries automatic retry", () => {
  const failed = { role: "assistant", stopReason: "error", errorMessage: "terminated", content: [] };
  const answered = { role: "assistant", stopReason: "stop", content: [{ type: "text", text: "answer" }] };

  it("marks a failed entry that the next answer recovered from", () => {
    const { messages } = historyFromEntries(
      [
        { type: "message", message: { role: "user", content: "q" } },
        { type: "message", message: failed },
        { type: "message", message: answered },
      ],
      "s",
    );

    expect(messages.map((message) => message.retry)).toEqual([undefined, "recovered", undefined]);
  });

  it("keeps only the first failure of a retry round and counts the failures", () => {
    const { messages } = historyFromEntries(
      [
        { type: "message", message: { role: "user", content: "q" } },
        { type: "message", message: failed },
        { type: "message", message: failed },
        { type: "message", message: answered },
      ],
      "s",
    );

    // The second failure is not shown at all (`shownAt` -1, so it keeps no slot).
    expect(messages.map((message) => message.id)).toEqual([
      "s-history-0",
      "s-history-1",
      "s-history-3",
    ]);
    expect(messages[1]).toMatchObject({
      retry: "recovered",
      retryCount: 2,
      errorMessage: "terminated",
    });
  });

  it("does not mark a failed entry followed by a new user question", () => {
    const { messages } = historyFromEntries(
      [
        { type: "message", message: { role: "user", content: "q" } },
        { type: "message", message: failed },
        { type: "message", message: { role: "user", content: "q again" } },
        { type: "message", message: answered },
      ],
      "s",
    );

    // The unanswered failure itself is not shown (no text), the answer after the
    // new question is: three messages, no retry marker anywhere.
    expect(messages.map((message) => message.markdown)).toEqual(["q", "q again", "answer"]);
    expect(messages.map((message) => message.retry)).toEqual([undefined, undefined, undefined]);
  });
});

describe("historyFromEntries failed and unanswered (#654)", () => {
  const failed = {
    role: "assistant",
    stopReason: "error",
    errorMessage: "401 invalid api key",
    provider: "deepseek",
    content: [],
  };
  const failedWithText = {
    role: "assistant",
    stopReason: "error",
    errorMessage: "connection reset",
    content: [{ type: "text", text: "先看第 3 张这一步。" }],
  };
  const answered = { role: "assistant", stopReason: "stop", content: [{ type: "text", text: "因为要换元。" }] };

  it("keeps the last failed answer with its error and provider, and does not mark the question", () => {
    const { messages } = historyFromEntries(
      [
        { type: "message", message: { role: "user", content: "第 3 张这个等式怎么来的？" } },
        { type: "message", message: failed },
      ],
      "s",
    );

    expect(messages).toHaveLength(2);
    expect(messages[0]?.role).toBe("user");
    expect(messages[0]).not.toHaveProperty("unanswered");
    expect(messages[1]).toMatchObject({
      role: "assistant",
      markdown: "",
      errorMessage: "401 invalid api key",
      provider: "deepseek",
    });
    expect(messages[1]?.retry).toBeUndefined();
  });

  it("keeps both the partial text and the error of the last failed answer", () => {
    const { messages } = historyFromEntries(
      [
        { type: "message", message: { role: "user", content: "第 7 张为什么要先配方？" } },
        { type: "message", message: failedWithText },
      ],
      "s",
    );

    expect(messages[1]?.markdown).toBe("先看第 3 张这一步。");
    expect(messages[1]?.errorMessage).toBe("connection reset");
    expect(messages[1]?.provider).toBeUndefined();
    expect(messages[0]).not.toHaveProperty("unanswered");
  });

  it("keeps only the last error when every attempt of a round failed", () => {
    const { messages } = historyFromEntries(
      [
        { type: "message", message: { role: "user", content: "第 5 张的反例是什么？" } },
        { type: "message", message: failed },
        { type: "message", message: failedWithText },
        { type: "message", message: { ...failed, errorMessage: "connection reset", provider: "gateway" } },
      ],
      "s",
    );

    expect(messages.map((message) => message.markdown)).toEqual(["第 5 张的反例是什么？", "先看第 3 张这一步。", ""]);
    expect(messages[1]).not.toHaveProperty("errorMessage");
    expect(messages[2]?.errorMessage).toBe("connection reset");
    expect(messages[2]?.provider).toBe("gateway");
    expect(messages[2]?.retry).toBeUndefined();
  });

  it("drops a failure followed by a new question and marks the earlier question unanswered", () => {
    const { messages } = historyFromEntries(
      [
        { type: "message", message: { role: "user", content: "第 2 张的符号是什么意思？" } },
        { type: "message", message: failed },
        { type: "message", message: { role: "user", content: "那第 4 张呢？" } },
        { type: "message", message: answered },
      ],
      "s",
    );

    expect(messages.map((message) => message.markdown)).toEqual([
      "第 2 张的符号是什么意思？",
      "那第 4 张呢？",
      "因为要换元。",
    ]);
    expect(messages[0]?.unanswered).toBe(true);
    expect(messages[1]).not.toHaveProperty("unanswered");
    expect(messages[1]?.errorMessage).toBeUndefined();
  });

  it("shows no answer and marks the question unanswered after an empty stop", () => {
    const { messages } = historyFromEntries(
      [
        { type: "message", message: { role: "user", content: "第 6 张的证明先证哪边？" } },
        {
          type: "message",
          message: {
            role: "assistant",
            stopReason: "aborted",
            errorMessage: "Operation aborted",
            content: [],
          },
        },
      ],
      "s",
    );

    expect(messages).toHaveLength(1);
    expect(messages[0]?.role).toBe("user");
    expect(messages[0]?.unanswered).toBe(true);
  });

  it("keeps a partial stop answer without an error and does not mark the question", () => {
    const { messages } = historyFromEntries(
      [
        { type: "message", message: { role: "user", content: "第 8 张这一步为什么成立？" } },
        {
          type: "message",
          message: {
            role: "assistant",
            stopReason: "aborted",
            errorMessage: "Operation aborted",
            content: [{ type: "text", text: "因为两边同时除以了非零数" }],
          },
        },
      ],
      "s",
    );

    expect(messages).toHaveLength(2);
    expect(messages[1]?.markdown).toBe("因为两边同时除以了非零数");
    expect(messages[1]).not.toHaveProperty("errorMessage");
    expect(messages[0]).not.toHaveProperty("unanswered");
  });

  it("marks a lone question unanswered when there is no answer at all", () => {
    const { messages } = historyFromEntries(
      [{ type: "message", message: { role: "user", content: "第 9 张的图怎么画？" } }],
      "s",
    );

    expect(messages).toHaveLength(1);
    expect(messages[0]?.unanswered).toBe(true);
  });

  it("marks earlier missed questions but not the last one while the session is answering", () => {
    const { messages } = historyFromEntries(
      [
        { type: "message", message: { role: "user", content: "第 1 张为什么这样排序？" } },
        { type: "message", message: failed },
        { type: "message", message: { role: "user", content: "第 3 张现在讲到哪了？" } },
      ],
      "s",
      true,
    );

    expect(messages).toHaveLength(2);
    expect(messages[0]?.unanswered).toBe(true);
    expect(messages[1]).not.toHaveProperty("unanswered");
  });

  it("keeps no error on the last failure while the session is answering", () => {
    const empty = historyFromEntries(
      [
        { type: "message", message: { role: "user", content: "第 4 张正在重试吗？" } },
        { type: "message", message: failed },
      ],
      "s",
      true,
    ).messages;
    expect(empty).toHaveLength(1);
    expect(empty[0]?.role).toBe("user");
    expect(empty[0]).not.toHaveProperty("unanswered");

    const partial = historyFromEntries(
      [
        { type: "message", message: { role: "user", content: "第 4 张正在重试吗？" } },
        { type: "message", message: failedWithText },
      ],
      "s",
      true,
    ).messages;
    expect(partial).toHaveLength(2);
    expect(partial[1]?.markdown).toBe("先看第 3 张这一步。");
    expect(partial[1]).not.toHaveProperty("errorMessage");
  });

  it("returns an empty transcript for no entries", () => {
    expect(historyFromEntries([], "s")).toEqual({ messages: [], notes: [] });
  });

  it("keeps the compaction marker after a retained final failure", () => {
    const { messages, notes } = historyFromEntries(
      [
        { type: "message", message: { role: "user", content: "第 5 张为什么停在半句？" } },
        { type: "message", message: failedWithText },
        { type: "compaction", summary: "…", firstKeptEntryId: "x" },
      ],
      "s",
    );

    expect(messages).toHaveLength(2);
    expect(messages[1]?.errorMessage).toBe("connection reset");
    expect(notes).toEqual([{ beforeIndex: 2, kind: "compaction" }]);
  });
});

describe("historyFromEntries lesson asked cards (#642)", () => {
  it("restores askedCardN and askId from the persisted lesson-asked line", () => {
    const { messages } = historyFromEntries(
      [
        { type: "message", id: "e1", message: { role: "user", content: "为什么？" } },
        {
          type: "custom",
          customType: "xuegen.lesson-asked",
          data: { entryId: "e1", askId: "user-9", cardN: 2 },
        },
        { type: "message", id: "e2", message: { role: "assistant", content: [{ type: "text", text: "因为" }] } },
      ],
      "s",
    );
    expect(messages[0]?.askedCardN).toBe(2);
    expect(messages[0]?.askId).toBe("user-9");
    expect(messages[1]).not.toHaveProperty("askedCardN");
    expect(messages[1]).not.toHaveProperty("askId");
  });

  it("falls back to the entry id for old lines and for questions with no line", () => {
    const entries = [
      { type: "message", id: "e1", message: { role: "user", content: "旧提问" } },
      { type: "custom", customType: "xuegen.lesson-asked", data: { entryId: "e1", cardN: 1 } },
      { type: "message", id: "e2", message: { role: "user", content: "没记录" } },
    ];
    const first = historyFromEntries(entries, "a").messages;
    const second = historyFromEntries(entries, "b").messages;
    expect(first.map((message) => message.askId)).toEqual(["e1", "e2"]);
    expect(second.map((message) => message.askId)).toEqual(["e1", "e2"]);
    expect(first[0]?.askedCardN).toBe(1);
    expect(first[1]).not.toHaveProperty("askedCardN");
  });

  it("treats a blank or non-string askId as missing while keeping cardN", () => {
    for (const askId of ["", "   ", 7, null]) {
      const { messages } = historyFromEntries(
        [
          { type: "message", id: "e1", message: { role: "user", content: "为什么？" } },
          {
            type: "custom",
            customType: "xuegen.lesson-asked",
            data: { entryId: "e1", askId, cardN: 3 },
          },
        ],
        "s",
      );
      expect(messages[0]?.askedCardN, JSON.stringify(askId)).toBe(3);
      expect(messages[0]?.askId, JSON.stringify(askId)).toBe("e1");
    }
  });

  it("omits askId when neither the line nor the entry has one", () => {
    const { messages } = historyFromEntries(
      [
        { type: "message", message: { role: "user", content: "为什么？" } },
        { type: "custom", customType: "xuegen.lesson-asked", data: { entryId: "missing", cardN: 1 } },
      ],
      "s",
    );
    expect(messages[0]).not.toHaveProperty("askId");
  });

  it("ignores bad data and entry ids that do not match a message", () => {
    const { messages } = historyFromEntries(
      [
        { type: "message", id: "e1", message: { role: "user", content: "为什么？" } },
        { type: "custom", customType: "xuegen.lesson-asked", data: null },
        { type: "custom", customType: "xuegen.lesson-asked", data: { entryId: "e1", cardN: 0 } },
        { type: "custom", customType: "xuegen.lesson-asked", data: { entryId: "missing", cardN: 2 } },
        { type: "custom", customType: "other", data: { entryId: "e1", cardN: 2 } },
        null,
      ],
      "s",
    );
    expect(messages[0]).not.toHaveProperty("askedCardN");
  });

  it("keeps the last line when one question has more than one lesson-asked line", () => {
    const { messages } = historyFromEntries(
      [
        { type: "message", id: "e1", message: { role: "user", content: "为什么？" } },
        { type: "custom", customType: "xuegen.lesson-asked", data: { entryId: "e1", cardN: 1 } },
        { type: "custom", customType: "xuegen.lesson-asked", data: { entryId: "e1", cardN: 3 } },
      ],
      "s",
    );
    expect(messages[0]?.askedCardN).toBe(3);
  });
});

describe("withQueued", () => {
  /** Deterministic id factory, so the assertions never depend on time. */
  function idFactory(): (prefix: string) => string {
    let counter = 0;
    return (prefix) => {
      counter += 1;
      return `${prefix}-q${counter}`;
    };
  }

  const answered: ChatMessage = {
    id: "session-history-2",
    role: "assistant",
    markdown: "答甲",
    streaming: false,
    toolCalls: [],
  };
  const history = {
    messages: [
      { id: "session-history-0", role: "user", markdown: "甲", streaming: false, toolCalls: [] } as ChatMessage,
      answered,
    ],
    notes: [{ beforeIndex: 0, kind: "compaction" as const }],
  };

  it("appends a message for a prompt that is still queued in Pi", () => {
    const rebuilt = withQueued(history, ["乙"], idFactory());

    expect(rebuilt.messages.map((message) => message.role)).toEqual(["user", "assistant", "user"]);
    expect(rebuilt.messages.at(-1)).toEqual({
      id: "user-q1",
      role: "user",
      markdown: "乙",
      streaming: false,
      toolCalls: [],
    });
    // The restored messages and the notes are untouched.
    expect(rebuilt.messages.slice(0, 2)).toEqual(history.messages);
    expect(rebuilt.notes).toEqual(history.notes);
  });

  it("returns the transcript unchanged when nothing is queued", () => {
    const rebuilt = withQueued(history, [], idFactory());

    expect(rebuilt.messages).toEqual(history.messages);
    expect(rebuilt.notes).toEqual(history.notes);
  });

  it("appends two queued prompts in order", () => {
    const rebuilt = withQueued(history, ["乙", "丙"], idFactory());

    expect(rebuilt.messages.map((message) => message.markdown)).toEqual(["甲", "答甲", "乙", "丙"]);
    expect(rebuilt.messages.slice(2).map((message) => message.id)).toEqual(["user-q1", "user-q2"]);
  });

  it("uses each queued ticket's askId and falls back to nextId without a ticket", () => {
    const rebuilt = withQueued(
      history,
      ["乙", "丙", "丁", "戊"],
      idFactory(),
      [
        { askId: "user-a", cardN: 1 },
        { askId: "user-b", cardN: undefined },
        { askId: "user-c", cardN: 3 },
      ],
    );

    expect(rebuilt.messages.slice(2).map((message) => message.id)).toEqual([
      "user-a",
      "user-b",
      "user-c",
      "user-q1",
    ]);
    expect(rebuilt.messages.slice(2).map((message) => message.askedCardN)).toEqual([1, undefined, 3, undefined]);
    expect(rebuilt.messages[3]).not.toHaveProperty("askedCardN");
  });
});

describe("withStreamingAssistant", () => {
  const answered: ChatMessage = {
    id: "session-history-0",
    role: "user",
    markdown: "甲",
    streaming: false,
    toolCalls: [],
  };
  const history = {
    messages: [answered],
    notes: [{ beforeIndex: 0, kind: "compaction" as const }],
  };
  const running = {
    toolCallId: "call-1",
    toolName: "read",
    argsSummary: "{}",
    status: "running" as const,
  };

  it("appends the answer a background session is still streaming", () => {
    const state = {
      ...createEventMapperState(),
      currentAssistantId: "assistant-1",
      assistantMarkdown: "半句话",
      toolCalls: [running],
    };

    const rebuilt = withStreamingAssistant(history, state);

    expect(rebuilt.messages.at(-1)).toEqual({
      id: "assistant-1",
      role: "assistant",
      markdown: "半句话",
      streaming: true,
      toolCalls: [running],
    });
    expect(rebuilt.messages.slice(0, 1)).toEqual(history.messages);
    expect(rebuilt.notes).toEqual(history.notes);
  });

  it("appends the answer before its first delta too", () => {
    const state = { ...createEventMapperState(), currentAssistantId: "assistant-2" };

    const rebuilt = withStreamingAssistant(history, state);

    expect(rebuilt.messages.at(-1)?.streaming).toBe(true);
    expect(rebuilt.messages.at(-1)?.markdown).toBe("");
  });

  it("returns the transcript unchanged when no answer is streaming", () => {
    const rebuilt = withStreamingAssistant(history, createEventMapperState());

    expect(rebuilt.messages).toEqual(history.messages);
    expect(rebuilt.notes).toEqual(history.notes);
  });
});

describe("historyFromEntries lesson review (#555 2/7)", () => {
  const cardCall = {
    type: "message",
    message: {
      role: "assistant",
      content: [
        {
          type: "toolCall",
          id: "call_card",
          name: "lesson_card",
          arguments: { n: 1, title: "乘积记号", paragraphs: ["正文"], covers: [], terms: [] },
        },
      ],
    },
  };

  const review = (verdict: "ok" | "doubt" | "unchecked", extra: Record<string, unknown> = {}) => ({
    verdict,
    issues: verdict === "doubt" ? [{ claim: "上下限不同", book: "同一组", fix: "改掉" }] : [],
    ...(verdict === "unchecked" ? { reason: "卡片没有页码" } : {}),
    model: "haiku-test",
    same: false,
    ...extra,
  });

  it("attaches a persisted review to the matching lesson_card", () => {
    const { messages } = historyFromEntries(
      [
        { type: "message", message: { role: "user", content: "开始" } },
        cardCall,
        {
          type: "custom",
          customType: "xuegen.lesson-review",
          data: { toolCallId: "call_card", review: review("doubt") },
        },
      ],
      "s",
    );
    expect(messages[1]?.toolCalls[0]?.card?.review).toEqual(review("doubt"));
  });

  it("keeps the last review when the same card was reviewed more than once", () => {
    const { messages } = historyFromEntries(
      [
        { type: "message", message: { role: "user", content: "开始" } },
        cardCall,
        {
          type: "custom",
          customType: "xuegen.lesson-review",
          data: { toolCallId: "call_card", review: review("doubt") },
        },
        {
          type: "custom",
          customType: "xuegen.lesson-review",
          data: { toolCallId: "call_card", review: review("ok") },
        },
      ],
      "s",
    );
    expect(messages[1]?.toolCalls[0]?.card?.review).toEqual(review("ok"));
  });

  it("skips malformed or unrelated custom entries", () => {
    const { messages } = historyFromEntries(
      [
        { type: "message", message: { role: "user", content: "开始" } },
        cardCall,
        { type: "custom", customType: "xuegen.lesson-review", data: { toolCallId: "call_card", review: { verdict: "ok" } } },
        { type: "custom", customType: "other", data: { toolCallId: "call_card", review: review("ok") } },
        { type: "custom", customType: "xuegen.lesson-review", data: { review: review("ok") } },
        { type: "custom", customType: "xuegen.lesson-review", data: { toolCallId: "missing", review: review("ok") } },
        null,
      ],
      "s",
    );
    expect(messages[1]?.toolCalls[0]?.card?.review).toBeUndefined();
  });
});

describe("historyFromEntries lesson ask notes (#555 2b/7)", () => {
  const cardCall = {
    type: "message",
    message: {
      role: "assistant",
      content: [
        {
          type: "toolCall",
          id: "call_card",
          name: "lesson_card",
          arguments: { n: 1, title: "乘积记号", paragraphs: ["第一段。", "第二段。"], covers: [], terms: [] },
        },
      ],
    },
  };
  const ask = (toolCallId: string, note: unknown) => ({
    type: "custom",
    customType: "xuegen.lesson-ask",
    data: { toolCallId, note },
  });
  const note = (paragraph: number, question: string, answer: string, at: string) => ({
    paragraph,
    question,
    answer,
    at,
  });

  it("appends persisted ask notes to the matching card in entry order", () => {
    const first = note(0, "第一问", "第一答", "2026-12-16T10:00:00.000Z");
    const second = note(1, "第二问", "第二答", "2026-12-16T10:01:00.000Z");
    const { messages } = historyFromEntries(
      [
        { type: "message", message: { role: "user", content: "开始" } },
        cardCall,
        ask("call_card", first),
        ask("call_card", second),
      ],
      "s",
    );
    expect(messages[1]?.toolCalls[0]?.card?.notes).toEqual([first, second]);
  });

  it("skips malformed ask entries and other cards", () => {
    const good = note(0, "问", "答", "2026-12-16T10:00:00.000Z");
    const { messages } = historyFromEntries(
      [
        { type: "message", message: { role: "user", content: "开始" } },
        cardCall,
        ask("call_card", { ...good, answer: "" }),
        ask("call_card", { ...good, at: "not-a-time" }),
        ask("call_card", { ...good, paragraph: -1 }),
        ask("call_other", good),
        { type: "custom", customType: "xuegen.lesson-ask", data: { toolCallId: "call_card" } },
        { type: "custom", customType: "other", data: { toolCallId: "call_card", note: good } },
        null,
      ],
      "s",
    );
    expect(messages[1]?.toolCalls[0]?.card?.notes).toBeUndefined();
  });

  it("keeps both the review and the ask notes on the same card", () => {
    const review = {
      verdict: "ok",
      issues: [],
      model: "haiku-test",
      same: false,
    };
    const stored = note(0, "问", "答", "2026-12-16T10:00:00.000Z");
    const { messages } = historyFromEntries(
      [
        { type: "message", message: { role: "user", content: "开始" } },
        cardCall,
        { type: "custom", customType: "xuegen.lesson-review", data: { toolCallId: "call_card", review } },
        ask("call_card", stored),
      ],
      "s",
    );
    expect(messages[1]?.toolCalls[0]?.card).toMatchObject({ review, notes: [stored] });
  });
});
