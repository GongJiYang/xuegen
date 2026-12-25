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

function mount(
  messages: ChatMessage[],
  next: string | null,
  onWrapUp = vi.fn(),
  title: string | null = "离散数学",
  sessionTitle: string | null = null,
) {
  const chat = controller(messages);
  const hook = renderHook(() => useLessonActions("ctm", chat, { next, onWrapUp, title, sessionTitle }));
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

  it("sends the lesson named in the opening message (今天这节)", async () => {
    clientMock.data.mockResolvedValue({ ok: true, data: RESULT });
    const opening = user("开始今天的 CTM，今天这节：D8（2026-12-15）。开场要补的事：x");
    const { hook } = mount([opening, answer()], null);

    act(() => hook.result.current.actions[0]?.run());
    await waitFor(() => expect(clientMock.data).toHaveBeenCalledTimes(1));

    expect(clientMock.data).toHaveBeenCalledWith({
      kind: "course.end",
      slug: "ctm",
      today: "2026-12-14",
      lesson: "D8",
    });
  });

  it("sends the lesson named in a resume opening message (从 D6 开始)", async () => {
    clientMock.data.mockResolvedValue({ ok: true, data: RESULT });
    const opening = user("继续 CTM，从 D6（2026-12-10） 开始。开场要补的事：x");
    const { hook } = mount([opening, answer()], null);

    act(() => hook.result.current.actions[0]?.run());
    await waitFor(() => expect(clientMock.data).toHaveBeenCalledTimes(1));

    expect(clientMock.data).toHaveBeenCalledWith({
      kind: "course.end",
      slug: "ctm",
      today: "2026-12-14",
      lesson: "D6",
    });
  });

  it("falls back to the session title when the opening message has no lesson", async () => {
    clientMock.data.mockResolvedValue({ ok: true, data: RESULT });
    const { hook } = mount([user("开始今天的 CTM，下次起点：2.1"), answer()], null, vi.fn(), "CTM", "离散 D6");

    act(() => hook.result.current.actions[0]?.run());
    await waitFor(() => expect(clientMock.data).toHaveBeenCalledTimes(1));

    expect(clientMock.data).toHaveBeenCalledWith({
      kind: "course.end",
      slug: "ctm",
      today: "2026-12-14",
      lesson: "D6",
    });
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
