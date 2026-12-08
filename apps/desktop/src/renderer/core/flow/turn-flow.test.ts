import { describe, expect, test } from "vitest";
import type { ChatMessage, ToolCallView } from "@shared/protocol.js";
import { withActionMarker } from "../chat/action-marker.js";
import { lastTurnFlow, turnFlowAt } from "./turn-flow.js";

function call(toolName: string, argsSummary: string): ToolCallView {
  return { toolCallId: `${toolName}-${argsSummary}`, toolName, argsSummary, status: "success" };
}

function user(id: string, markdown: string): ChatMessage {
  return { id, role: "user", markdown, streaming: false, toolCalls: [] };
}

function assistant(id: string, markdown: string, toolCalls: ToolCallView[]): ChatMessage {
  return { id, role: "assistant", markdown, streaming: false, toolCalls };
}

const COURSE_PAGE = call("read", '{"path":"/v/wiki/courses/discrete-math-epp.md"}');
const SHIFT = call("course_close", '{"action":"shift","slug":"discrete-math-epp"}');
const BOOK = call("bash", '{"command":"cd /v && pdftotext -f 145 -l 154 raw/books/epp.pdf - | head"}');
const CODE = call("bash", '{"command":"cd /tmp && python3 -c \\"print(1)\\""}');

const OPEN = withActionMarker("开课", "open", { slug: "discrete-math-epp", title: "离散数学（Epp）" });

const OPEN_TURN = [
  user("u1", OPEN),
  assistant("a1", "", [COURSE_PAGE, SHIFT]),
  assistant("a2", "", [BOOK]),
  assistant("a3", "今日要点 · 量词", [CODE]),
];

describe("turnFlowAt", () => {
  test("从最近的 user 标记取流程，拼出轮的 calls 与今日要点", () => {
    for (const index of [1, 2, 3]) {
      const tf = turnFlowAt(OPEN_TURN, index);
      expect(tf.flow).toBe("course.open");
      expect(tf.names).toEqual({ "discrete-math-epp": "离散数学（Epp）" });
      expect(tf.calls).toHaveLength(4);
      expect(tf.hasPoints).toBe(true);
    }
  });

  test("user 消息没有标记时流程为空", () => {
    const messages = [user("u1", "聊聊"), assistant("a1", "", [COURSE_PAGE])];
    const tf = turnFlowAt(messages, 1);
    expect(tf.flow).toBeNull();
    expect(tf.names).toEqual({});
  });

  test("第二轮只算第二轮自己的 calls", () => {
    const messages = [
      user("u1", OPEN),
      assistant("a1", "", [COURSE_PAGE]),
      user("u2", "再问一句"),
      assistant("a2", "", [BOOK]),
    ];
    expect(turnFlowAt(messages, 1).calls).toHaveLength(1);
    const second = turnFlowAt(messages, 3);
    expect(second.flow).toBeNull();
    expect(second.calls).toHaveLength(1);
    expect(second.calls[0]?.argsSummary).toBe(BOOK.argsSummary);
    expect(second.hasPoints).toBe(false);
  });
});

describe("lastTurnFlow", () => {
  test("最后一条是 user 时返回它的流程、没有 calls", () => {
    const messages = [assistant("a0", "", [BOOK]), user("u1", OPEN)];
    const tf = lastTurnFlow(messages);
    expect(tf).not.toBeNull();
    expect(tf?.flow).toBe("course.open");
    expect(tf?.calls).toEqual([]);
    expect(tf?.hasPoints).toBe(false);
  });

  test("最后一条是 assistant 时等同于 turnFlowAt 的最后一条", () => {
    expect(lastTurnFlow(OPEN_TURN)).toEqual(turnFlowAt(OPEN_TURN, OPEN_TURN.length - 1));
  });

  test("空记录没有当前轮", () => {
    expect(lastTurnFlow([])).toBeNull();
  });
});
