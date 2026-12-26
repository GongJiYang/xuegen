import { describe, expect, it } from "vitest";
import type { ChatMessage, ToolCallView } from "@shared/protocol.js";
import type { AskView } from "../../../shared/ask.js";
import { withActionMarker } from "./action-marker.js";
import { wrapUpOf } from "./wrap-up.js";
import { strings } from "../strings.js";

const ASK: AskView = {
  question: "要收课写库吗？",
  options: [{ label: "全部写入", recommended: true }, { label: "这次不写" }],
};

function user(id: string, markdown: string): ChatMessage {
  return { id, role: "user", markdown, streaming: false, toolCalls: [] };
}

function assistant(id: string, markdown = "", tools: ToolCallView[] = [], extra: Partial<ChatMessage> = {}): ChatMessage {
  return { id, role: "assistant", markdown, streaming: false, toolCalls: tools, ...extra };
}

function askTool(id: string, ask: AskView = ASK): ToolCallView {
  return {
    toolCallId: id,
    toolName: "ask_user",
    argsSummary: "",
    status: "success",
    ask,
  };
}

const CLOSE = user("u0", withActionMarker("下课了：D5", "close-finish", { slug: "ctm", title: "离散" }));

describe("wrapUpOf", () => {
  it("学根第一条消息说完、工具跑完、busy 为真时仍是 working", () => {
    const tool: ToolCallView = { toolCallId: "t1", toolName: "bash", argsSummary: "", status: "success" };
    const messages = [CLOSE, assistant("a1", "补完了", [tool])];
    expect(wrapUpOf(messages, 0, true)).toMatchObject({ phase: "working", report: null });
  });

  it("等回答是 waiting，回答后忙是 working，学根说完不忙才 done 并带 report", () => {
    const asked = assistant("a1", "", [askTool("t1")]);
    const waiting = [CLOSE, asked];
    expect(wrapUpOf(waiting, 0, false)).toMatchObject({ phase: "waiting", report: null });

    const replying = [...waiting, user("u1", "我选：全部写入")];
    expect(wrapUpOf(replying, 0, true)).toMatchObject({ phase: "working", report: null });

    const done = [...replying, assistant("a2", "先写记录"), assistant("a3", "最后那条")];
    expect(wrapUpOf(done, 0, false)).toMatchObject({ phase: "done", report: "最后那条" });
  });

  it("连着问两次，第二次仍是 waiting，答完才 done", () => {
    const messages: ChatMessage[] = [
      CLOSE,
      assistant("a1", "", [askTool("t1")]),
      user("u1", "我选：全部写入"),
      assistant("a2", "", [askTool("t2", { question: "要制卡吗？", options: [{ label: "制卡" }, { label: "不制卡" }] })]),
    ];
    expect(wrapUpOf(messages, 0, false).phase).toBe("waiting");
    const replying = [...messages, user("u2", "我选：制卡")];
    expect(wrapUpOf(replying, 0, true).phase).toBe("working");
    const done = [...replying, assistant("a3", "写完了")];
    expect(wrapUpOf(done, 0, false)).toMatchObject({ phase: "done", report: "写完了" });
  });

  it("回答前面带系统说明时仍算同一段", () => {
    const messages = [
      CLOSE,
      assistant("a1", "", [askTool("t1")]),
      user("u1", `${strings.chat.refreshNote} 我选：全部写入`),
    ];
    expect(wrapUpOf(messages, 0, true).phase).toBe("working");
    const done = [...messages, assistant("a2", "写完了")];
    expect(wrapUpOf(done, 0, false)).toMatchObject({ phase: "done", report: "写完了" });
  });

  it("用户自己打字回答和点选项一样算同一段", () => {
    const messages: ChatMessage[] = [CLOSE, assistant("a1", "", [askTool("t1")]), user("u1", "全部写入")];
    expect(wrapUpOf(messages, 0, true).phase).toBe("working");
    const done = [...messages, assistant("a2", "写完了")];
    expect(wrapUpOf(done, 0, false)).toMatchObject({ phase: "done", report: "写完了" });
  });

  it("done 以后用户又问别的或发反馈，收课仍是 done，report 不变", () => {
    const done = [CLOSE, assistant("a1", "写完了")];
    expect(wrapUpOf(done, 0, false)).toMatchObject({ phase: "done", report: "写完了" });

    const askedOther = [...done, user("u1", "再问一个"), assistant("a2", "别的回答")];
    expect(wrapUpOf(askedOther, 0, false)).toMatchObject({ phase: "done", report: "写完了" });

    const feedback = [
      ...done,
      user("u1", withActionMarker("这节课的反馈：量 刚好 · 难度 合适。", "answers")),
      assistant("a2", "收到反馈"),
    ];
    expect(wrapUpOf(feedback, 0, false)).toMatchObject({ phase: "done", report: "写完了" });
  });

  it("最后一条学根消息出错不忙是 failed，还在自动重试时是 working", () => {
    const messages = [CLOSE, assistant("a1", "", [], { errorMessage: "连接断了" })];
    expect(wrapUpOf(messages, 0, false)).toMatchObject({ phase: "failed", report: null });
    expect(wrapUpOf(messages, 0, true)).toMatchObject({ phase: "working", report: null });
  });

  it("只有收课那一句还没有回答是 working；空会话和越界不报错", () => {
    expect(wrapUpOf([CLOSE], 0, false)).toMatchObject({ phase: "working", report: null, end: 0 });
    expect(() => wrapUpOf([], 0, false)).not.toThrow();
    expect(() => wrapUpOf([CLOSE], 9, false)).not.toThrow();
    expect(() => wrapUpOf([CLOSE], -1, false)).not.toThrow();
    expect(wrapUpOf([], 0, false).phase).toBe("working");
    expect(wrapUpOf([CLOSE], 9, false).phase).toBe("working");
  });

  it("段尾停在普通用户消息前，end 是那之前的下标", () => {
    const messages = [CLOSE, assistant("a1", "写完了"), user("u1", "再问一个"), assistant("a2", "别的")];
    const result = wrapUpOf(messages, 0, false);
    expect(result.end).toBe(1);
    expect(result.phase).toBe("done");
    expect(result.report).toBe("写完了");
  });

  it("课次换成别的编号结果一样", () => {
    const close = user("u0", withActionMarker("下课了：第 7 讲", "close-finish", { slug: "ctm", title: "离散" }));
    const messages = [close, assistant("a1", "", [askTool("t1")])];
    expect(wrapUpOf(messages, 0, false).phase).toBe("waiting");
    const done = [...messages, user("u1", "我选：全部写入"), assistant("a2", "第 7 讲补完了")];
    expect(wrapUpOf(done, 0, false)).toMatchObject({ phase: "done", report: "第 7 讲补完了" });
  });
});
