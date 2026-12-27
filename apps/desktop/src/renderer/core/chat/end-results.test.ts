import { beforeEach, describe, expect, it } from "vitest";
import type { ChatMessage } from "@shared/protocol.js";
import type { CourseEndResult } from "@shared/course-end.js";
import { withActionMarker } from "./action-marker.js";
import { endPromptFields, endStrings, recordIdOf } from "./end-strings.js";
import { endCardOf, endResultFor, forgetEnds, rememberEnd } from "./end-results.js";

const RESULT: CourseEndResult = {
  slug: "ctm",
  lesson: { id: "D5", content: "第 5 天" },
  heading: "2026-12-14-01（下课：D5 · 小结待写）",
  next: { id: "D6", date: "2026-12-16" },
};

const BODY = endStrings.prompt("D5", RESULT.heading);

function user(text: string): ChatMessage {
  return { id: "u1", role: "user", markdown: text, streaming: false, toolCalls: [] };
}

function answer(streaming = false): ChatMessage {
  return { id: "a1", role: "assistant", markdown: "补完了", streaming, toolCalls: [] };
}

beforeEach(forgetEnds);

describe("endPromptFields", () => {
  it("splits the lesson and the record heading back out of the prompt", () => {
    expect(endPromptFields(BODY)).toEqual({ lesson: "D5", heading: RESULT.heading });
  });

  it("returns null for anything that is not a 下课 prompt", () => {
    expect(endPromptFields("今天学到这里")).toBeNull();
  });

  it("still recognizes the old 下课 sentence and the new one", () => {
    const old = `下课了：D5。学习记录骨架已写（${RESULT.heading}）。请照 course 技能「下课之后」在后台补完：按证据判断勾不勾、写小结和仍待验证、起草卡片（按 wiki-save「课程卡」），最后两三句告诉我结果。`;
    expect(endPromptFields(old)).toEqual({ lesson: "D5", heading: RESULT.heading });
    expect(endStrings.prompt("D5", RESULT.heading)).toContain(
      "把学到哪、还差什么、下次从哪开始三句写进这条记录",
    );
    expect(endStrings.prompt("D5", RESULT.heading)).toContain(
      "最后回复只说仍待验证几条、卡片草稿几张、改了哪些页面。",
    );
    expect(endPromptFields(endStrings.prompt("D5", RESULT.heading))).toEqual({
      lesson: "D5",
      heading: RESULT.heading,
    });
  });
});

describe("recordIdOf", () => {
  it("reads YYYY-MM-DD-NN from a heading with or without ###", () => {
    expect(recordIdOf("2026-12-14-01（下课：D5 · 小结待写）")).toBe("2026-12-14-01");
    expect(recordIdOf("### 2026-12-14-01（下课：D5 · 小结待写）")).toBe("2026-12-14-01");
    expect(recordIdOf("### 2026-12-14-012（多了一位）")).toBeNull();
    expect(recordIdOf("没有编号")).toBeNull();
    expect(recordIdOf(null)).toBeNull();
  });
});

describe("end-results", () => {
  it("keeps the result under its record heading", () => {
    rememberEnd(RESULT.heading, RESULT, "09:05");
    expect(endResultFor(RESULT.heading)).toEqual({ result: RESULT, time: "09:05" });
    expect(endResultFor("别的标题")).toBeNull();
    expect(endResultFor(null)).toBeNull();
  });

  it("ignores an empty heading", () => {
    rememberEnd("", RESULT, "09:05");
    expect(endResultFor("")).toBeNull();
  });
});

describe("endCardOf", () => {
  it("shows working while 学根 has not answered yet", () => {
    const card = user(withActionMarker(BODY, "close-finish", { slug: "ctm", title: "离散" }));
    const view = endCardOf(BODY, [card], 0);
    expect(view).toEqual({
      lesson: "D5",
      time: null,
      next: null,
      phase: "working",
      report: null,
    });
  });

  it("fills in the time and the next lesson once the end result is known", () => {
    rememberEnd(RESULT.heading, RESULT, "09:05");
    const card = user(withActionMarker(BODY, "close-finish", { slug: "ctm", title: "离散" }));
    const view = endCardOf(BODY, [card, answer()], 0);
    expect(view).toEqual({
      lesson: "D5",
      time: "09:05",
      next: { id: "D6", date: "2026-12-16" },
      phase: "done",
      report: "补完了",
    });
  });

  it("stays working while the answer is still streaming", () => {
    const card = user(withActionMarker(BODY, "close-finish", { slug: "ctm", title: "离散" }));
    const view = endCardOf(BODY, [card, answer(true)], 0);
    expect(view.phase).toBe("working");
    expect(view.report).toBeNull();
  });

  it("is working while busy even after the answer text arrived", () => {
    const card = user(withActionMarker(BODY, "close-finish", { slug: "ctm", title: "离散" }));
    const view = endCardOf(BODY, [card, answer()], 0, true);
    expect(view.phase).toBe("working");
  });

  it("waits when the last answer asks a question", () => {
    const card = user(withActionMarker(BODY, "close-finish", { slug: "ctm", title: "离散" }));
    const asked: ChatMessage = {
      id: "a1",
      role: "assistant",
      markdown: "",
      streaming: false,
      toolCalls: [
        {
          toolCallId: "t1",
          toolName: "ask_user",
          argsSummary: "",
          status: "success",
          ask: { question: "要收课写库吗？", options: [{ label: "全部写入" }, { label: "这次不写" }] },
        },
      ],
    };
    const view = endCardOf(BODY, [card, asked], 0);
    expect(view.phase).toBe("waiting");
    expect(view.report).toBeNull();
  });

  it("works the same for another lesson id", () => {
    const body = endStrings.prompt("第 7 讲", "别的标题");
    const card = user(withActionMarker(body, "close-finish", { slug: "ctm", title: "离散" }));
    const view = endCardOf(body, [card, answer()], 0);
    expect(view.lesson).toBe("第 7 讲");
    expect(view.phase).toBe("done");
    expect(view.report).toBe("补完了");
  });
});
