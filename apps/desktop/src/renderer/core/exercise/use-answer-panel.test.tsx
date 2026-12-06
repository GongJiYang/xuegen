import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ChatMessage } from "@shared/protocol.js";

const h = vi.hoisted(() => ({ requestExercise: vi.fn() }));

vi.mock("./request.js", () => ({ requestExercise: h.requestExercise }));

import { useAnswerPanel } from "./use-answer-panel.js";

const MESSAGES: ChatMessage[] = [
  {
    id: "m0",
    role: "assistant",
    markdown: "先看这里。\n\n> [!question] 第一题\n> 一加一等于几？",
    streaming: false,
    toolCalls: [],
  },
];

function render(overrides: { send?: (text: string) => void } = {}) {
  const send = overrides.send ?? vi.fn();
  return renderHook(() =>
    useAnswerPanel({ messages: MESSAGES, sessionFile: "s1", send }),
  );
}

describe("useAnswerPanel", () => {
  beforeEach(() => {
    h.requestExercise.mockReset();
  });

  it("opens, submits, and reflects the grade", async () => {
    h.requestExercise.mockResolvedValue({ type: "exercise-reply", requestId: "x", ok: true, verdict: "right", text: "好" });
    const { result } = render();

    act(() => result.current.open("m0", 1));
    act(() => result.current.draft(1, "2"));
    act(() => result.current.submit(1));

    await waitFor(() => expect(result.current.statusOf("m0", 1)).toBe("right"));
  });

  it("sends the result message once on close", async () => {
    h.requestExercise.mockResolvedValue({ type: "exercise-reply", requestId: "x", ok: true, verdict: "right", text: "好" });
    const send = vi.fn();
    const { result } = render({ send });

    act(() => result.current.open("m0", 1));
    act(() => result.current.draft(1, "2"));
    act(() => result.current.submit(1));
    await waitFor(() => expect(result.current.statusOf("m0", 1)).toBe("right"));

    act(() => result.current.close());
    expect(send).toHaveBeenCalledTimes(1);
    expect(String(send.mock.calls[0]?.[0])).toContain("⟦xuegen:answers");

    act(() => result.current.close());
    expect(send).toHaveBeenCalledTimes(1);
  });

  it("does not send when nothing was answered", () => {
    const send = vi.fn();
    const { result } = render({ send });
    act(() => result.current.open("m0", 1));
    act(() => result.current.close());
    expect(send).not.toHaveBeenCalled();
  });

  it("ignores a second hint while the first is still pending", () => {
    h.requestExercise.mockReturnValue(new Promise(() => {}));
    const { result } = render();

    act(() => result.current.open("m0", 1));
    act(() => result.current.hint(1));
    act(() => result.current.hint(1));

    expect(h.requestExercise).toHaveBeenCalledTimes(1);
  });

  it("ignores five hints fired in the same tick", () => {
    h.requestExercise.mockReturnValue(new Promise(() => {}));
    const { result } = render();

    act(() => result.current.open("m0", 1));
    act(() => {
      for (let i = 0; i < 5; i += 1) result.current.hint(1);
    });

    expect(h.requestExercise).toHaveBeenCalledTimes(1);
  });

  it("ignores five submits fired in the same tick", () => {
    h.requestExercise.mockReturnValue(new Promise(() => {}));
    const { result } = render();

    act(() => result.current.open("m0", 1));
    act(() => result.current.draft(1, "2"));
    act(() => {
      for (let i = 0; i < 5; i += 1) result.current.submit(1);
    });

    expect(h.requestExercise).toHaveBeenCalledTimes(1);
  });

  it("stops requesting hints after three", async () => {
    h.requestExercise.mockResolvedValue({ type: "exercise-reply", requestId: "x", ok: true, text: "提示" });
    const { result } = render();

    act(() => result.current.open("m0", 1));
    for (let i = 1; i <= 3; i += 1) {
      act(() => result.current.hint(1));
      await waitFor(() => expect(result.current.state.rounds.m0?.questions[0]?.hints).toHaveLength(i));
    }
    expect(h.requestExercise).toHaveBeenCalledTimes(3);

    act(() => result.current.hint(1));
    expect(h.requestExercise).toHaveBeenCalledTimes(3);
  });
});
