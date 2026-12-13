import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, renderHook, waitFor } from "@testing-library/react";
import type { ChatMessage } from "@shared/protocol.js";
import type { CourseEndResult } from "@shared/course-end.js";
import type { ChatController } from "./chat-controller.js";
import { splitActionMarker, withActionMarker } from "./action-marker.js";
import { compactStrings } from "../course-compact/strings.js";
import { strings } from "../strings.js";
import { endStrings } from "./end-strings.js";
import { endResultFor, forgetEnds } from "./end-results.js";
import { useLessonActions } from "./use-lesson-actions.js";

const clientMock = vi.hoisted(() => ({ data: vi.fn() }));
vi.mock("../client.js", () => ({ data: clientMock.data }));
vi.mock("../today.js", () => ({
  todayKey: () => "2026-12-14",
  now: () => new Date(2026, 11, 14, 9, 5),
}));

const RESULT: CourseEndResult = {
  slug: "ctm",
  lesson: { id: "D5", content: "第 5 天" },
  heading: "2026-12-14-01（下课：D5 · 小结待写）",
  next: { id: "D6", date: "2026-12-16" },
};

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

function mount(messages: ChatMessage[], next: string | null, onWrapUp = vi.fn(), title: string | null = "离散数学") {
  const chat = controller(messages);
  const hook = renderHook(() => useLessonActions("ctm", chat, { next, onWrapUp, title }));
  return { chat, hook };
}

beforeEach(() => {
  clientMock.data.mockReset();
  forgetEnds();
});

describe("useLessonActions compact wiring", () => {
  it("offers 接着学 Dn → but not 今天到这里 after one close", () => {
    const { hook } = mount([user(CLOSE), answer()], "D6");
    const labels = hook.result.current.actions.map((action) => action.label);
    expect(labels[0]).toBe(compactStrings.ahead("D6"));
    expect(labels).not.toContain(compactStrings.wrapUp);
  });

  it("puts 今天到这里 first after a second close and runs onWrapUp", () => {
    const onWrapUp = vi.fn();
    const { hook } = mount([user(CLOSE), answer(), user(AHEAD), answer(), user(CLOSE), answer()], "D7", onWrapUp);

    expect(hook.result.current.actions[0]?.label).toBe(compactStrings.wrapUp);
    expect(hook.result.current.actions[0]?.hint).toBe(compactStrings.wrapUpHint);
    hook.result.current.actions[0]?.run();
    expect(onWrapUp).toHaveBeenCalledTimes(1);
  });

  it("shows neither after no close at all", () => {
    const { hook } = mount([answer()], "D6");
    const labels = hook.result.current.actions.map((action) => action.label);
    expect(labels).not.toContain(compactStrings.wrapUp);
    expect(labels.some((label) => label.startsWith("接着学"))).toBe(false);
  });
});

describe("useLessonActions 下课", () => {
  it("writes the record skeleton, then sends the close-finish prompt", async () => {
    clientMock.data.mockResolvedValue({ ok: true, data: RESULT });
    const { chat, hook } = mount([answer()], null);

    act(() => hook.result.current.actions[0]?.run());
    await waitFor(() => expect(chat.send).toHaveBeenCalledTimes(1));

    expect(clientMock.data).toHaveBeenCalledWith({ kind: "course.end", slug: "ctm", today: "2026-12-14" });
    const text = vi.mocked(chat.send).mock.calls[0]?.[0] ?? "";
    expect(splitActionMarker(text)).toEqual({
      action: "close-finish",
      slug: "ctm",
      courseTitle: "离散数学",
      body: endStrings.prompt("D5", RESULT.heading),
    });
    expect(endResultFor(RESULT.heading)).toEqual({ result: RESULT, time: "09:05" });
  });

  it("sends nothing when the record could not be written, and shows the reason", async () => {
    clientMock.data.mockResolvedValue({ ok: false, error: "不是 jj 仓库" });
    const { chat, hook } = mount([answer()], null);

    act(() => hook.result.current.actions[0]?.run());
    await waitFor(() => expect(hook.result.current.error).toBe(endStrings.failed("不是 jj 仓库")));
    expect(chat.send).not.toHaveBeenCalled();
    expect(endResultFor(RESULT.heading)).toBeNull();
  });

  it("ignores a second click while the record is being written", async () => {
    let resolve: (value: unknown) => void = () => undefined;
    clientMock.data.mockReturnValue(new Promise((done) => { resolve = done; }));
    const { chat, hook } = mount([answer()], null);

    act(() => hook.result.current.actions[0]?.run());
    act(() => hook.result.current.actions[0]?.run());
    expect(clientMock.data).toHaveBeenCalledTimes(1);

    act(() => resolve({ ok: true, data: RESULT }));
    await waitFor(() => expect(chat.send).toHaveBeenCalledTimes(1));
  });

  it("keeps 只总结 as a plain send", () => {
    const { chat, hook } = mount([answer()], null);
    hook.result.current.actions[0]?.options[0]?.run();
    expect(clientMock.data).not.toHaveBeenCalled();
    expect(chat.send).toHaveBeenCalledTimes(1);
  });

  it("shows 撤销下课 right after a 下课 answer", () => {
    const end = withActionMarker(endStrings.prompt("D5", RESULT.heading), "close-finish", { slug: "ctm", title: "离散数学" });
    const { hook } = mount([user(end), answer()], null);
    expect(hook.result.current.actions.map((action) => action.label)).toEqual([endStrings.undo, strings.lesson.cards]);
  });
});
