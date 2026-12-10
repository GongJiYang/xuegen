import { describe, expect, it } from "vitest";
import type { ChatMessage, ToolCallView } from "@shared/protocol.js";
import { activityOf, turnActivity, turnSteps, withTurnMeta } from "./activity.js";
import { strings } from "../strings.js";
import { withActionMarker } from "./action-marker.js";

function call(toolName: string, argsSummary: string, status: ToolCallView["status"]): ToolCallView {
  return { toolCallId: `${toolName}-${status}`, toolName, argsSummary, status };
}

function assistant(overrides: Partial<ChatMessage>): ChatMessage {
  return { id: "a1", role: "assistant", markdown: "", streaming: true, toolCalls: [], ...overrides };
}

describe("activityOf", () => {
  it("looks things up while a read-only tool runs", () => {
    const message = assistant({ toolCalls: [call("read", "wiki/courses/ctm.md", "running")] });
    expect(activityOf(message, true)).toEqual({ mood: "searching", label: strings.chat.activitySearching("wiki/courses/ctm.md"), meta: null, long: false, progress: null });
  });

  it("works while any other tool runs, clipping a long detail", () => {
    const long = "node skills/course/course-schedule.mjs plan wiki/courses/ctm.md --days tue,thu";
    const activity = activityOf(assistant({ toolCalls: [call("bash", long, "running")] }), false);
    expect(activity?.mood).toBe("working");
    expect(activity?.label.endsWith("…")).toBe(true);
    expect(activity?.label.startsWith(strings.chat.activityWorking("bash node"))).toBe(true);
  });

  it("shows the command or path from JSON arguments", () => {
    const message = assistant({ toolCalls: [call("bash", '{"command":"mkdir wiki/tmp"}', "running")] });
    expect(activityOf(message, false)?.label).toBe(strings.chat.activityWorking("bash mkdir wiki/tmp"));
    const read = assistant({ toolCalls: [call("read", '{"path":"wiki/subjects.md"}', "running")] });
    expect(activityOf(read, false)?.label).toBe(strings.chat.activitySearching("wiki/subjects.md"));
  });

  it("counts read-only shell commands as looking things up", () => {
    const message = assistant({ toolCalls: [call("bash", '{"command":"wc -l wiki/log.md"}', "running")] });
    expect(activityOf(message, false)?.mood).toBe("searching");
    const sed = assistant({ toolCalls: [call("bash", '{"command":"sed -i s/a/b/ x.md"}', "running")] });
    expect(activityOf(sed, false)?.mood).toBe("working");
  });

  it("thinks on an empty block, writes while text streams, and is idle when done", () => {
    expect(activityOf(assistant({}), true)).toEqual({ mood: "thinking", label: strings.chat.thinking, meta: null, long: false, progress: null });
    expect(activityOf(assistant({ markdown: "第一句" }), false)).toEqual({ mood: "writing", label: strings.chat.activityWriting, meta: null, long: false, progress: null });
    expect(activityOf(assistant({ markdown: "完了", streaming: false, toolCalls: [call("read", "x", "success")] }), false)).toBeNull();
  });

  it("is null for user messages", () => {
    expect(activityOf({ id: "u1", role: "user", markdown: "问题", streaming: false, toolCalls: [] }, true)).toBeNull();
  });
});

const USER_MESSAGE: ChatMessage = { id: "u1", role: "user", markdown: "问题", streaming: false, toolCalls: [] };
const RUNNING_TOOL_BLOCK = assistant({ toolCalls: [call("read", '{"path":"wiki/a.md"}', "running")] });
const STREAMING_TEXT_BLOCK = assistant({ markdown: "正在写的内容" });
const FINISHED_TOOL_BLOCK = assistant({
  markdown: "先查一下",
  streaming: false,
  toolCalls: [call("read", '{"path":"wiki/a.md"}', "success")],
});

describe("turnActivity", () => {
  it("is null when no answer is running", () => {
    expect(turnActivity([], false, false)).toBeNull();
  });
  it("shows 正在思考 right after sending, before any assistant block", () => {
    expect(turnActivity([USER_MESSAGE], true, false)?.mood).toBe("thinking");
  });
  it("follows the last block: a running tool, then writing", () => {
    expect(turnActivity([USER_MESSAGE, RUNNING_TOOL_BLOCK], true, false)?.mood).toBe("searching");
    expect(turnActivity([USER_MESSAGE, STREAMING_TEXT_BLOCK], true, false)?.mood).toBe("writing");
  });
  it("keeps 正在思考 in the gap after a tool finished, instead of disappearing", () => {
    expect(turnActivity([USER_MESSAGE, FINISHED_TOOL_BLOCK], true, false)).toEqual({ mood: "thinking", label: strings.chat.thinking, meta: null, long: false, progress: null });
  });
});

describe("turnSteps", () => {
  it("counts the tool calls after the last user message", () => {
    const first = assistant({ toolCalls: [call("read", "a", "success"), call("bash", "b", "success")] });
    const second = assistant({ toolCalls: [call("edit", "c", "running")] });
    expect(turnSteps([USER_MESSAGE, first, second])).toBe(3);
  });

  it("stops at the last user message, and counts everything without one", () => {
    const before = assistant({ toolCalls: [call("read", "a", "success")] });
    const after = assistant({ toolCalls: [call("read", "b", "success"), call("bash", "c", "running")] });
    expect(turnSteps([before, USER_MESSAGE, after])).toBe(2);
    expect(turnSteps([before, after])).toBe(3);
    expect(turnSteps([USER_MESSAGE])).toBe(0);
  });
});

describe("withTurnMeta", () => {
  const thinking = turnActivity([USER_MESSAGE], true, false);

  it("is null for a null activity, and hides the meta before the first second", () => {
    expect(withTurnMeta(null, 3, 60)).toBeNull();
    expect(withTurnMeta(thinking, 3, 0)).toEqual({ mood: "thinking", label: strings.chat.thinking, meta: null, long: false, progress: null });
  });

  it("reads seconds under a minute, minutes and steps past it", () => {
    expect(withTurnMeta(thinking, 0, 59)?.meta).toBe("59 秒");
    expect(withTurnMeta(thinking, 6, 192)?.meta).toBe("3 分 12 秒 · 第 6 步");
  });

  it("flags the line long past three minutes", () => {
    expect(withTurnMeta(thinking, 1, 179)?.long).toBe(false);
    expect(withTurnMeta(thinking, 1, 180)?.long).toBe(true);
  });
});

describe("turnActivity 的步数行", () => {
  const OPEN = withActionMarker("开课", "open", { slug: "discrete-math-epp", title: "离散数学（Epp）" });
  const coursePage = call("read", '{"path":"/v/wiki/courses/discrete-math-epp.md"}', "success");
  const shift = call("course_close", '{"action":"shift","slug":"discrete-math-epp"}', "success");
  const book = call("bash", '{"command":"cd /v && pdftotext -f 145 -l 154 raw/books/epp.pdf - | head"}', "running");
  const ask = (markdown: string): ChatMessage => ({ id: "u1", role: "user", markdown, streaming: false, toolCalls: [] });

  it("开课进行中报第几步和正在读的书页", () => {
    const last = assistant({ toolCalls: [coursePage, shift, book] });
    const activity = turnActivity([ask(OPEN), last], true, false);
    expect(activity?.label).toBe("开课 · 第 6/7 步 · 读原书 pp.145–154");
    expect(["working", "searching"]).toContain(activity?.mood);
    expect(activity?.progress).toEqual({ current: 6, total: 7 });
  });

  it("普通提问没有进度格", () => {
    const messages = [ask("聊聊"), assistant({ toolCalls: [book] })];
    expect(turnActivity(messages, true, false)?.progress).toBeNull();
  });

  it("同一轮出现今日要点后回到原来的 label", () => {
    const last = assistant({ markdown: "今日要点 · 量词", toolCalls: [coursePage, shift, book] });
    expect(turnActivity([ask(OPEN), last], true, false)?.label).toBe(activityOf(last, false)?.label);
  });

  it("没有标记时只报正在读原书", () => {
    const messages = [ask("聊聊"), assistant({ toolCalls: [book] })];
    expect(turnActivity(messages, true, false)?.label).toBe("正在读原书 pp.145–154");
  });

  it("没有标记时认不出的命令不改进度行", () => {
    const last = assistant({ toolCalls: [call("bash", '{"command":"ls"}', "running")] });
    expect(turnActivity([ask("聊聊"), last], true, false)?.label).toBe(activityOf(last, false)?.label);
  });
});
