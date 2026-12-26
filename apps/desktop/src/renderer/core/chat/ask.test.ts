import { describe, expect, it } from "vitest";
import type { ChatMessage, ToolCallView } from "@shared/protocol.js";
import type { AskView } from "../../../shared/ask.js";
import { askAnswerText, askCardOf, waitingAsk } from "./ask.js";
import { strings } from "../strings.js";

const view: AskView = {
  question: "这门课还继续吗？",
  why: "你上次停在这里",
  options: [{ label: "继续", recommended: true }, { label: "换一门", detail: "从头开" }],
};

function askTool(id: string, ask?: AskView): ToolCallView {
  return {
    toolCallId: id,
    toolName: ask === undefined ? "bash" : "ask_user",
    argsSummary: "",
    status: "success",
    ...(ask === undefined ? {} : { ask }),
  };
}

function assistant(id: string, tools: ToolCallView[], markdown = ""): ChatMessage {
  return { id, role: "assistant", markdown, streaming: false, toolCalls: tools };
}

function user(id: string, markdown: string): ChatMessage {
  return { id, role: "user", markdown, streaming: false, toolCalls: [] };
}

describe("askCardOf", () => {
  it("没有 ask_user 的消息返回 null", () => {
    const messages = [assistant("a1", [askTool("t1")])];
    expect(askCardOf(messages, 0)).toBeNull();
  });

  it("有 ask、后面没有用户消息时是 waiting", () => {
    const messages = [assistant("a1", [askTool("t1", view)])];
    expect(askCardOf(messages, 0)).toMatchObject({
      toolCallId: "t1",
      view,
      state: "waiting",
      answer: null,
    });
  });

  it("后面有用户消息时是 answered，answer 去掉动作标记", () => {
    const messages = [
      assistant("a1", [askTool("t1", view)]),
      user("u1", "我选：继续\n⟦xuegen:ask⟧"),
    ];
    expect(askCardOf(messages, 0)).toMatchObject({ state: "answered", answer: "我选：继续" });
  });

  it("回答前面带系统加的说明时先去掉，answer 只剩用户选的", () => {
    const messages = [
      assistant("a1", [askTool("t1", view)]),
      user("u1", `${strings.chat.refreshNote} 我选：继续`),
    ];
    expect(askCardOf(messages, 0)).toMatchObject({
      state: "answered",
      answer: "我选：继续",
    });
  });

  it("一条消息多个 ask_user 取最后一个", () => {
    const second: AskView = { question: "第二问", options: [{ label: "甲" }, { label: "乙" }] };
    const messages = [assistant("a1", [askTool("t1", view), askTool("t2", second)])];
    expect(askCardOf(messages, 0)?.toolCallId).toBe("t2");
  });
});

describe("waitingAsk", () => {
  it("只看最后一条学根消息", () => {
    const messages = [
      assistant("a1", [askTool("t1", view)]),
      assistant("a2", [askTool("t2")]),
    ];
    expect(waitingAsk(messages)).toBeNull();
  });

  it("最后一条学根消息在等时返回卡片", () => {
    const messages = [user("u1", "开始"), assistant("a1", [askTool("t1", view)])];
    expect(waitingAsk(messages)?.toolCallId).toBe("t1");
  });

  it("回答之后不再是 waiting", () => {
    const messages = [
      assistant("a1", [askTool("t1", view)]),
      user("u1", "我选：继续"),
    ];
    expect(waitingAsk(messages)).toBeNull();
  });
});

describe("askAnswerText", () => {
  it("带上「我选：」前缀", () => {
    expect(askAnswerText({ label: "继续" })).toBe("我选：继续");
  });
});
