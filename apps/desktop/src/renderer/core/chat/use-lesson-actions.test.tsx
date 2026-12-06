import { describe, expect, it, vi } from "vitest";
import { renderHook } from "@testing-library/react";
import type { ChatMessage } from "@shared/protocol.js";
import type { ChatController } from "./chat-controller.js";
import { withActionMarker } from "./action-marker.js";
import { compactStrings } from "../course-compact/strings.js";
import { useLessonActions } from "./use-lesson-actions.js";

function user(text: string): ChatMessage {
  return { id: `u-${text}`, role: "user", markdown: text, streaming: false, toolCalls: [] };
}

function answer(text = "讲解"): ChatMessage {
  return { id: `a-${text}`, role: "assistant", markdown: text, streaming: false, toolCalls: [] };
}

const CLOSE = withActionMarker("今天学到这里", "close");
const AHEAD = withActionMarker(compactStrings.aheadPrompt("D6"), "ahead");

function controller(messages: ChatMessage[]): ChatController {
  return { messages, send: vi.fn() } as unknown as ChatController;
}

function labels(messages: ChatMessage[], next: string | null, onWrapUp = vi.fn()): string[] {
  const { result } = renderHook(() => useLessonActions("ctm", controller(messages), { next, onWrapUp }));
  return result.current.map((action) => action.label);
}

describe("useLessonActions compact wiring", () => {
  it("offers 接着学 Dn → but not 今天到这里 after one close", () => {
    const actions = labels([user(CLOSE), answer()], "D6");
    expect(actions[0]).toBe(compactStrings.ahead("D6"));
    expect(actions).not.toContain(compactStrings.wrapUp);
  });

  it("puts 今天到这里 first after a second close and runs onWrapUp", () => {
    const onWrapUp = vi.fn();
    const messages = [user(CLOSE), answer(), user(AHEAD), answer(), user(CLOSE), answer()];
    const { result } = renderHook(() => useLessonActions("ctm", controller(messages), { next: "D7", onWrapUp }));

    expect(result.current[0]?.label).toBe(compactStrings.wrapUp);
    expect(result.current[0]?.hint).toBe(compactStrings.wrapUpHint);
    result.current[0]?.run();
    expect(onWrapUp).toHaveBeenCalledTimes(1);
  });

  it("shows neither after no close at all", () => {
    const actions = labels([answer()], "D6");
    expect(actions).not.toContain(compactStrings.wrapUp);
    expect(actions.some((label) => label.startsWith("接着学"))).toBe(false);
  });
});
