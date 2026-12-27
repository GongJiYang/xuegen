import { act, cleanup, render, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ChatMessage } from "@shared/protocol.js";
import type { CourseEndResult, CourseRecordSummary } from "@shared/course-end.js";
import { AskContext } from "../../core/chat/ask-context.js";
import { withActionMarker } from "../../core/chat/action-marker.js";
import { endStrings } from "../../core/chat/end-strings.js";
import { forgetEnds, rememberEnd } from "../../core/chat/end-results.js";
import { NextLessonContext, type NextLesson } from "../../core/course-compact/next-lesson-context.js";
import { CanvasEndBarContext } from "./canvas-end-context.js";
import { CanvasEndContext } from "./canvas-end-context.js";
import { EndCard } from "./end-card.js";

const clientMock = vi.hoisted(() => ({ data: vi.fn() }));
vi.mock("../../core/client.js", () => ({ data: clientMock.data }));

const RESULT: CourseEndResult = {
  slug: "ctm",
  lesson: { id: "D5", content: "第 5 天" },
  heading: "2026-12-14-01（下课：D5 · 小结待写）",
  next: { id: "D6", date: "2026-12-16" },
};

const BODY = endStrings.prompt("D5", RESULT.heading);

function summaryOf(overrides: Partial<CourseRecordSummary> = {}): CourseRecordSummary {
  return {
    lesson: "D5",
    state: "done",
    reached: "两条定理都讲了",
    left: "没有",
    next: "先回扣定义，再讲下一节",
    ...overrides,
  };
}

function cardMessage(slug: string | null = "ctm", body = BODY): ChatMessage {
  const markdown =
    slug === null ? withActionMarker(body, "close-finish") : withActionMarker(body, "close-finish", { slug, title: "离散" });
  return { id: "u-close", role: "user", markdown, streaming: false, toolCalls: [] };
}

function answer(id = "a1", markdown = "补完了"): ChatMessage {
  return { id, role: "assistant", markdown, streaming: false, toolCalls: [] };
}

function deferred<T>() {
  let resolve: (value: T) => void = () => undefined;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

function chatScene(
  messages: ChatMessage[],
  options: { body?: string; nextLesson?: NextLesson | null } = {},
) {
  const message = messages.find((entry) => entry.role === "user" && entry.markdown.includes("⟦xuegen:close-finish")) ?? cardMessage();
  const body = options.body ?? BODY;
  return render(
    <AskContext.Provider value={{ messages, answer: vi.fn(), send: vi.fn(), streaming: false }}>
      <NextLessonContext.Provider value={options.nextLesson}>
        <EndCard message={message} body={body} />
      </NextLessonContext.Provider>
    </AskContext.Provider>,
  );
}

function canvasScene(
  messages: ChatMessage[],
  options: { body?: string; nextLesson?: NextLesson | null; open?: boolean } = {},
) {
  const message = messages.find((entry) => entry.role === "user" && entry.markdown.includes("⟦xuegen:close-finish")) ?? cardMessage();
  const body = options.body ?? BODY;
  const overlay = document.createElement("div");
  overlay.dataset.testOverlay = "";
  document.body.appendChild(overlay);
  const result = render(
    <CanvasEndContext.Provider value={(entry) => <div data-report>{entry.markdown}</div>}>
      <CanvasEndBarContext.Provider
        value={{ open: options.open ?? true, setOpen: vi.fn(), overlay, composerTop: null }}
      >
        <AskContext.Provider value={{ messages, answer: vi.fn(), send: vi.fn(), streaming: false }}>
          <NextLessonContext.Provider value={options.nextLesson}>
            <EndCard message={message} body={body} />
          </NextLessonContext.Provider>
        </AskContext.Provider>
      </CanvasEndBarContext.Provider>
    </CanvasEndContext.Provider>,
  );
  return { ...result, overlay };
}

function reportMessage(text = "D5 打了勾，新建概念页 2 个。"): ChatMessage {
  return answer("a-report", text);
}

beforeEach(() => {
  clientMock.data.mockReset();
  clientMock.data.mockResolvedValue({ ok: true, data: null });
  forgetEnds();
  window.localStorage.clear();
  rememberEnd(RESULT.heading, RESULT, "09:05");
});

afterEach(() => {
  cleanup();
  document.querySelectorAll("[data-test-overlay]").forEach((element) => element.remove());
});

describe("下课卡三句：done / partial / unverified", () => {
  const cases: Array<{ state: CourseRecordSummary["state"]; text: string }> = [
    { state: "done", text: "学完了" },
    { state: "partial", text: "没讲完，下次接着讲" },
    { state: "unverified", text: "讲完了，还没验证" },
  ];

  for (const entry of cases) {
    it(`${entry.state} 在对话和画布里都写状态、三句和收起的详情`, async () => {
      clientMock.data.mockResolvedValue({
        ok: true,
        data: summaryOf({ state: entry.state, next: "下次从这开始" }),
      });
      const messages = [cardMessage(), answer()];
      const chat = chatScene(messages);
      await waitFor(() => expect(chat.container.querySelector(".bear-end-summary")).not.toBeNull());
      expect(chat.container.querySelector(".bear-end-state")?.textContent).toBe(entry.text);
      const chatDl = chat.container.querySelector(".bear-end-summary");
      expect(chatDl?.textContent).toContain("学到哪");
      expect(chatDl?.textContent).toContain("两条定理都讲了");
      expect(chatDl?.textContent).toContain("还差什么");
      expect(chatDl?.textContent).toContain("没有");
      expect(chatDl?.textContent).toContain("下次从哪开始");
      expect(chatDl?.textContent).toContain("下次从这开始");
      const chatDetails = chat.container.querySelector("details");
      expect(chatDetails?.hasAttribute("open")).toBe(false);
      expect(chatDetails?.querySelector("summary")?.textContent).toBe("详情");
      expect(chatDetails?.textContent).toContain(endStrings.recordedDone("09:05"));
      cleanup();

      const canvas = canvasScene([cardMessage(), answer(), reportMessage()]);
      await waitFor(() => expect(canvas.overlay.querySelector(".bear-end-summary")).not.toBeNull());
      expect(canvas.container.querySelector(".bear-end-bar-status")?.textContent).toBe(entry.text);
      expect(canvas.container.querySelector(".bear-end-bar-status")?.textContent).not.toContain("✓");
      expect(canvas.overlay.querySelector(".bear-end-state")).toBeNull();
      const canvasDetails = canvas.overlay.querySelector("details");
      expect(canvasDetails?.hasAttribute("open")).toBe(false);
      expect(canvasDetails?.querySelector("summary")?.textContent).toBe("详情");
      expect(canvasDetails?.querySelector(".bear-end-report")?.textContent).toContain("D5 打了勾");
      expect(canvas.overlay.querySelector(".bear-end-summary")?.textContent).toContain("两条定理都讲了");
      expect(canvas.overlay.querySelector(".bear-end-summary")?.textContent).toContain("没有");
      expect(canvas.overlay.querySelector(".bear-end-summary")?.textContent).toContain("下次从这开始");
    });
  }
});

describe("下课卡三句：下一节和详情", () => {
  it("下一节和刚下课是同一节时不写下一节，不同才写", async () => {
    clientMock.data.mockResolvedValue({ ok: true, data: summaryOf({ state: "partial" }) });
    const same = chatScene([cardMessage(), answer()], { nextLesson: { id: "D5", date: "2026-12-14" } });
    await waitFor(() => expect(same.container.querySelector(".bear-end-summary")).not.toBeNull());
    expect(same.container.querySelector(".bear-end-next")).toBeNull();
    cleanup();

    const different = chatScene([cardMessage(), answer()], { nextLesson: { id: "D6", date: "2026-12-16" } });
    await waitFor(() => expect(different.container.querySelector(".bear-end-summary")).not.toBeNull());
    expect(different.container.querySelector(".bear-end-next")?.textContent).toBe(
      endStrings.next("D6", "2026-12-16"),
    );
  });

  it("详情按顺序放回复、记录时间、学习卡和检查，一样都没有就不画", async () => {
    forgetEnds();
    clientMock.data.mockResolvedValue({ ok: true, data: summaryOf() });
    const noDetails = chatScene([cardMessage(), answer()]);
    await waitFor(() => expect(noDetails.container.querySelector(".bear-end-summary")).not.toBeNull());
    expect(noDetails.container.querySelector("details")).toBeNull();
  });

  it("内容里的维基链接和公式照常显示，不露出方括号和美元号", async () => {
    clientMock.data.mockResolvedValue({
      ok: true,
      data: summaryOf({ reached: "看到 [[知识/页|字]] 和 $x^2$" }),
    });
    const scene = chatScene([cardMessage(), answer()]);
    await waitFor(() => expect(scene.container.querySelector(".bear-end-summary")).not.toBeNull());
    const text = scene.container.querySelector(".bear-end-summary")?.textContent ?? "";
    expect(text).toContain("字");
    expect(text).not.toContain("[[");
    expect(text).not.toContain("$");
    expect(scene.container.querySelector(".bear-end-summary .katex")).not.toBeNull();
  });

  it("课次写第3讲、记录里没有排期表课次时照样显示", async () => {
    const body = endStrings.prompt("第3讲", "2026-12-14-02（下课：第3讲 · 小结待写）");
    const message = cardMessage("ctm", body);
    clientMock.data.mockResolvedValue({
      ok: true,
      data: summaryOf({ lesson: null, state: "unverified", reached: "讲完了 · 都讲了" }),
    });
    const scene = chatScene([message, answer()], { body });
    await waitFor(() => expect(scene.container.querySelector(".bear-end-summary")).not.toBeNull());
    expect(scene.container.textContent).toContain(endStrings.title("第3讲"));
    expect(scene.container.querySelector(".bear-end-state")?.textContent).toBe("讲完了，还没验证");
    expect(scene.container.querySelector(".bear-end-summary")?.textContent).toContain("都讲了");
  });
});

describe("下课卡三句：加载、空结果和换课", () => {
  it("正在读时不出现学根的长回复，读到没有三句后回到旧样子", async () => {
    const pending = deferred<{ ok: true; data: CourseRecordSummary | null }>();
    clientMock.data.mockReturnValue(pending.promise);
    const scene = canvasScene([cardMessage(), answer(), reportMessage()]);
    expect(scene.container.querySelector(".bear-end-bar-status")?.textContent).toBe(`✓ ${endStrings.doneHere}`);
    expect(scene.overlay.querySelector(".bear-end-report")).toBeNull();
    await act(async () => {
      pending.resolve({ ok: true, data: null });
      await pending.promise;
    });
    await waitFor(() => expect(scene.overlay.querySelector(".bear-end-report")).not.toBeNull());
    expect(scene.overlay.querySelector(".bear-end-report")?.textContent).toContain("D5 打了勾");
    expect(scene.container.querySelector(".bear-end-bar-status")?.textContent).toBe(`✓ ${endStrings.doneHere}`);
    expect(scene.overlay.querySelector(".bear-end-summary")).toBeNull();
  });

  it("返回 null、请求报错、没有 slug 都和现在的样子一致", async () => {
    const expectedRows = 3;
    clientMock.data.mockResolvedValue({ ok: true, data: null });
    const empty = chatScene([cardMessage(), answer()]);
    await waitFor(() => expect(empty.container.querySelectorAll(".bear-end-row")).toHaveLength(expectedRows));
    expect(empty.container.querySelector(".bear-end-summary")).toBeNull();
    expect(empty.container.querySelector(".bear-end-state")).toBeNull();
    cleanup();

    clientMock.data.mockResolvedValue({ ok: false, code: "unknown", error: "读失败" });
    const failed = chatScene([cardMessage(), answer()]);
    await waitFor(() => expect(failed.container.querySelectorAll(".bear-end-row")).toHaveLength(expectedRows));
    expect(failed.container.querySelector(".bear-end-summary")).toBeNull();
    cleanup();

    clientMock.data.mockClear();
    const noSlug = chatScene([cardMessage(null), answer()]);
    expect(noSlug.container.querySelectorAll(".bear-end-row")).toHaveLength(expectedRows);
    expect(noSlug.container.querySelector(".bear-end-summary")).toBeNull();
    expect(clientMock.data).not.toHaveBeenCalled();
  });

  it("撤销后再读到 null 回到旧样子", async () => {
    clientMock.data.mockResolvedValueOnce({ ok: true, data: summaryOf() });
    clientMock.data.mockResolvedValueOnce({ ok: true, data: null });
    const scene = chatScene([cardMessage(), answer()]);
    await waitFor(() => expect(scene.container.querySelector(".bear-end-summary")).not.toBeNull());
    const undo: ChatMessage = {
      id: "u-undo",
      role: "user",
      markdown: withActionMarker("撤销下课", "undo-close"),
      streaming: false,
      toolCalls: [],
    };
    scene.rerender(
      <AskContext.Provider value={{ messages: [cardMessage(), answer(), undo, answer("a2", "撤好了")], answer: vi.fn(), send: vi.fn(), streaming: false }}>
        <NextLessonContext.Provider value={undefined}>
          <EndCard message={cardMessage()} body={BODY} />
        </NextLessonContext.Provider>
      </AskContext.Provider>,
    );
    await waitFor(() => expect(scene.container.querySelector(".bear-end-summary")).toBeNull());
    expect(scene.container.querySelectorAll(".bear-end-row").length).toBeGreaterThanOrEqual(3);
  });

  it("换到另一门课的下课卡时不出现前一门的三句", async () => {
    clientMock.data.mockResolvedValueOnce({ ok: true, data: summaryOf({ reached: "前一门的三句" }) });
    const pending = deferred<{ ok: true; data: CourseRecordSummary | null }>();
    clientMock.data.mockReturnValueOnce(pending.promise);
    const first = cardMessage("ctm");
    const scene = chatScene([first, answer()]);
    await waitFor(() => expect(scene.container.textContent).toContain("前一门的三句"));

    const otherBody = endStrings.prompt("D5", "2026-12-15-01（下课：D5 · 小结待写）");
    const second = cardMessage("epp", otherBody);
    scene.rerender(
      <AskContext.Provider value={{ messages: [second, answer()], answer: vi.fn(), send: vi.fn(), streaming: false }}>
        <NextLessonContext.Provider value={undefined}>
          <EndCard message={second} body={otherBody} />
        </NextLessonContext.Provider>
      </AskContext.Provider>,
    );
    expect(scene.container.textContent).not.toContain("前一门的三句");
    await act(async () => {
      pending.resolve({ ok: true, data: null });
      await pending.promise;
    });
    expect(scene.container.textContent).not.toContain("前一门的三句");
  });
});
