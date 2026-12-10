/**
 * Turns: which assistant messages form one answer, and which of them open or
 * close that answer, so skins can fold a whole turn's tool rows into one line.
 */

import { describe, expect, it } from "vitest";
import type { ChatMessage, ToolCallView } from "@shared/protocol.js";
import { assistantTurns } from "./turns.js";
import { withActionMarker } from "./action-marker.js";

function msg(id: string, role: ChatMessage["role"], tools: number): ChatMessage {
  const toolCalls: ToolCallView[] = Array.from({ length: tools }, (_, i) => ({
    toolCallId: `${id}-${i}`,
    toolName: "bash",
    argsSummary: "",
    status: "success",
  }));
  return { id, role, markdown: "", streaming: false, toolCalls };
}

describe("assistantTurns", () => {
  it("groups consecutive assistant messages into one turn", () => {
    const messages = [
      msg("u1", "user", 0),
      msg("a1", "assistant", 2),
      msg("a2", "assistant", 0),
      msg("a3", "assistant", 1),
    ];
    const turns = assistantTurns(messages);

    expect(turns[0]).toBeNull();
    for (const index of [1, 2, 3]) {
      expect(turns[index]?.key).toBe("a1");
      expect(turns[index]?.toolCount).toBe(3);
    }
    expect(turns[1]?.first).toBe(true);
    expect(turns[2]?.first).toBe(false);
    expect(turns[3]?.first).toBe(false);
    expect(turns[1]?.last).toBe(false);
    expect(turns[2]?.last).toBe(false);
    expect(turns[3]?.last).toBe(true);
  });

  it("starts a new turn after each user message", () => {
    const messages = [
      msg("u1", "user", 0),
      msg("a1", "assistant", 1),
      msg("u2", "user", 0),
      msg("a2", "assistant", 0),
    ];
    const turns = assistantTurns(messages);

    expect(turns[1]?.key).toBe("a1");
    expect(turns[3]?.key).toBe("a2");
    expect(turns[1]?.first).toBe(true);
    expect(turns[1]?.last).toBe(true);
    expect(turns[1]?.toolCount).toBe(1);
    expect(turns[3]?.first).toBe(true);
    expect(turns[3]?.last).toBe(true);
    expect(turns[3]?.toolCount).toBe(0);
  });

  it("handles an empty transcript", () => {
    expect(assistantTurns([])).toEqual([]);
  });
});

describe("assistantTurns 的折叠行与分组", () => {
  function tool(toolName: string, argsSummary: string): ToolCallView {
    return { toolCallId: `${toolName}-${argsSummary}`, toolName, argsSummary, status: "success" };
  }
  function user(id: string, markdown: string): ChatMessage {
    return { id, role: "user", markdown, streaming: false, toolCalls: [] };
  }
  function assistant(id: string, markdown: string, toolCalls: ToolCallView[], streaming = false): ChatMessage {
    return { id, role: "assistant", markdown, streaming, toolCalls };
  }
  const COURSE_PAGE = tool("read", '{"path":"/v/wiki/courses/discrete-math-epp.md"}');
  const SHIFT = tool("course_close", '{"action":"shift","slug":"discrete-math-epp"}');
  const BOOK = tool("bash", '{"command":"cd /v && pdftotext -f 145 -l 154 raw/books/epp.pdf - | head"}');
  const CODE = tool("bash", '{"command":"cd /tmp && python3 -c \\"print(1)\\""}');
  const OPEN = withActionMarker("开课", "open", { slug: "discrete-math-epp", title: "离散数学（Epp）" });
  const OPEN_TURN = [
    user("u1", OPEN),
    assistant("a1", "", [COURSE_PAGE, SHIFT]),
    assistant("a2", "", [BOOK]),
    assistant("a3", "今日要点 · 量词", [CODE]),
  ];

  it("开课一轮走完：每个 assistant 都拿到 7 步折叠行和步骤分组", () => {
    const turns = assistantTurns(OPEN_TURN);
    for (const index of [1, 2, 3]) {
      expect(turns[index]?.label).toBe("开课 · 7 步走完 · 4 个操作");
      expect(turns[index]?.groups[0]?.title).toBe("2 · 顺延排期并取开课信息");
    }
  });

  it("没有标记的一轮只报操作数", () => {
    const messages = [
      user("u1", "聊聊"),
      assistant("a1", "", [BOOK, CODE]),
    ];
    expect(assistantTurns(messages)[1]?.label).toBe("2 个操作");
  });

  it("流式未出今日要点时只报到第几步", () => {
    const messages = [
      user("u1", OPEN),
      assistant("a1", "", [COURSE_PAGE, SHIFT, BOOK], true),
    ];
    expect(assistantTurns(messages)[1]?.label).toBe("开课 · 走到第 6 步 · 3 个操作");
  });
});
