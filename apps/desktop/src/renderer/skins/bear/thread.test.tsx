/**
 * Bear Thread empty state.
 *
 * A 总控 session folds today's messages away, so the transcript can be empty
 * under the 今日卡 (the `header` slot). The generic 「开始学习…」 line is for a
 * course/free session; the 总控 case points at the card and the composer.
 */

import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactElement, ReactNode } from "react";
import type { Activity } from "../../core/chat/activity.js";
import type { ChatMessage, ToolCallView } from "@shared/protocol.js";
import { withActionMarker } from "../../core/chat/action-marker.js";
import { Thread } from "./slots.js";
import { AskCard } from "./ask-card.js";
import type { AskCard as AskCardData } from "../../core/chat/ask.js";
import { SAMPLE_CONTROL_CARD } from "../../test-fixtures/panel-samples.js";
import { strings } from "../../core/strings.js";
import type { BookPanelView } from "../../core/shelf-book/book-view.js";

afterEach(cleanup);

function thread(
  activity: Activity | null,
  noModels = false,
  book: BookPanelView | "loading" | "failed" | null = null,
): ReactElement {
  return (
    <Thread
      termReader={null}
      header={null}
      older={null}
      messages={[]}
      thinking={false}
      noModels={noModels}
      modelsReason={noModels ? strings.chat.loginHint : null}
      intro={null}
      systemNotes={[]}
      activity={activity}
      pin={null}
      book={book}
      renderMessage={() => null}
    />
  );
}

const BOOK: BookPanelView = {
  slug: "models-mark-manson",
  short: "Models",
  head: "Models · 自己读 · 0 / 26 段",
  groups: [],
  digests: [],
};

function renderThread(header: ReactNode | null, noModels = false): void {
  const headerNode = header === null ? null : <section aria-label="今日卡">{header}</section>;
  render(
    <Thread
      termReader={null}
      header={headerNode}
      older={null}
      messages={[]}
      thinking={false}
      noModels={noModels}
      modelsReason={noModels ? strings.chat.loginHint : null}
      intro={null}
      systemNotes={[]}
      activity={null}
      pin={null}
      renderMessage={() => null}
    />,
  );
}

const RUNNING: Activity = { mood: "thinking", label: "正在思考", meta: "30 秒 · 第 9 步", long: false, progress: null };

describe("Bear Thread 空列表", () => {
  it("有今日卡时提示今天还没跟总控说话", () => {
    renderThread(<p>{SAMPLE_CONTROL_CARD.headline}</p>);
    expect(screen.getByText(strings.control.emptyToday)).toBeTruthy();
    expect(screen.queryByText(strings.chat.empty)).toBeNull();
  });

  it("没有今日卡时仍用通用空态文案", () => {
    renderThread(null);
    expect(screen.getByText(strings.chat.empty)).toBeTruthy();
    expect(screen.queryByText(strings.control.emptyToday)).toBeNull();
  });

  it("书的会话空列表用书自己的两行，不用通用空态", () => {
    render(thread(null, false, BOOK));
    expect(screen.getByText("问《Models》")).toBeTruthy();
    expect(screen.getByText("只按这本书回答，带书内页码。点右边一段，或直接问。")).toBeTruthy();
    expect(screen.queryByText(strings.chat.empty)).toBeNull();
  });

  it("书还在加载时先写「问这本书」", () => {
    render(thread(null, false, "loading"));
    expect(screen.getByText("问这本书")).toBeTruthy();
    expect(screen.queryByText(strings.chat.empty)).toBeNull();
  });

  it("没有可用模型且没有今日卡时仍用平时的话", () => {
    renderThread(null, true);
    expect(screen.getByText(strings.chat.empty)).toBeTruthy();
    expect(screen.queryByText(strings.chat.loginHint)).toBeNull();
  });
});

describe("Bear Thread 进行中那一行", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("运行中显示这一行，没有离开样式", () => {
    const { container } = render(thread(RUNNING));
    const line = container.querySelector(".bear-activity");
    expect(line).toBeTruthy();
    expect(line?.classList.contains("is-leaving")).toBe(false);
  });

  it("activity 变 null 后先留下淡出，160ms 再移除", () => {
    vi.useFakeTimers();
    const { container, rerender } = render(thread(RUNNING));
    rerender(thread(null));

    const line = container.querySelector(".bear-activity");
    expect(line).toBeTruthy();
    expect(line?.classList.contains("is-leaving")).toBe(true);

    act(() => {
      vi.advanceTimersByTime(160);
    });
    expect(container.querySelector(".bear-activity")).toBeNull();
  });

  it("文字换掉时重新挂载 label 这一段", () => {
    const { container, rerender } = render(thread(RUNNING));
    const first = container.querySelector(".bear-activity-label");
    expect(first?.textContent).toContain("正在思考");

    rerender(thread({ ...RUNNING, label: "正在读课程页" }));
    const second = container.querySelector(".bear-activity-label");
    expect(second?.textContent).toContain("正在读课程页");
    expect(second).not.toBe(first);
  });
});

describe("Bear Thread 活动行的进度格", () => {
  const withProgress = (overrides: Partial<Activity> = {}): Activity => ({
    ...RUNNING,
    progress: { current: 6, total: 8 },
    ...overrides,
  });

  it("按 current 画 done / cur / todo", () => {
    const { getAllByRole, container } = render(thread(withProgress()));
    expect(container.querySelector(".bear-activity-steps")).toBeTruthy();
    const steps = getAllByRole("listitem");
    expect(steps).toHaveLength(8);
    expect(steps.slice(0, 5).every((step) => step.getAttribute("data-state") === "done")).toBe(true);
    expect(steps[5]?.getAttribute("data-state")).toBe("cur");
    expect(steps.slice(6).every((step) => step.getAttribute("data-state") === "todo")).toBe(true);
  });

  it("没有 progress 时不画进度格", () => {
    const { container } = render(thread({ ...RUNNING, progress: null }));
    expect(container.querySelector(".bear-activity-steps")).toBeNull();
  });

  it("同一进度只改 meta 时不重建格子", () => {
    const { getAllByRole, rerender } = render(thread(withProgress({ meta: "1 分" })));
    const before = getAllByRole("listitem");
    rerender(thread(withProgress({ meta: "2 分" })));
    const after = getAllByRole("listitem");
    expect(after).toEqual(before);
  });
});

function tool(toolCallId: string, toolName: string, argsSummary: string): ToolCallView {
  return { toolCallId, toolName, argsSummary, status: "success" };
}

const STEP_OPEN = withActionMarker("开课", "open", { slug: "discrete-math-epp", title: "离散数学（Epp）" });
const STEP_MESSAGES: ChatMessage[] = [
  { id: "u1", role: "user", markdown: STEP_OPEN, streaming: false, toolCalls: [] },
  {
    id: "a1", role: "assistant", markdown: "", streaming: false,
    toolCalls: [
      tool("c1", "read", '{"path":"/v/wiki/courses/discrete-math-epp.md"}'),
      tool("c2", "course_close", '{"action":"shift","slug":"discrete-math-epp"}'),
    ],
  },
  {
    id: "a2", role: "assistant", markdown: "", streaming: false,
    toolCalls: [tool("c3", "bash", '{"command":"cd /v && pdftotext -f 145 -l 154 raw/books/epp.pdf - | head"}')],
  },
  {
    id: "a3", role: "assistant", markdown: "今日要点 · 量词", streaming: false,
    toolCalls: [tool("c4", "bash", '{"command":"cd /tmp && python3 -c print(1)"}')],
  },
];

describe("Bear Thread 开课的折叠行", () => {
  it("折叠按钮显示步骤折叠行，点开出现分组", async () => {
    const { container } = render(
      <Thread
        termReader={null}
        header={null}
        older={null}
        messages={STEP_MESSAGES}
        thinking={false}
        noModels={false}
        modelsReason={null}
        intro={null}
        systemNotes={[]}
        activity={null}
        pin={null}
        renderMessage={(message) => <p>{message.markdown}</p>}
      />,
    );
    const button = container.querySelector(".bear-turn-tools");
    expect(button?.textContent).toContain("开课 · 7 步走完 · 4 个操作");
    expect(container.querySelector(".bear-turn-steps")).toBeNull();
    if (!button) throw new Error("no turn button");
    await userEvent.click(button);
    expect(container.querySelector(".bear-turn-steps")).not.toBeNull();
  });
});

describe("Bear Thread 问不了时", () => {
  const askCard: AskCardData = {
    toolCallId: "ask-1",
    view: { question: "先学哪一个？", options: [{ label: "甲" }, { label: "乙" }] },
    state: "waiting",
    answer: null,
  };
  const messages: ChatMessage[] = [
    { id: "a1", role: "assistant", markdown: "", streaming: false, toolCalls: [] },
  ];

  function renderAsk(noModels: boolean): void {
    render(
      <Thread
        termReader={null}
        header={null}
        older={null}
        messages={messages}
        thinking={false}
        noModels={noModels}
        modelsReason={null}
        intro={null}
        systemNotes={[]}
        activity={null}
        pin={null}
        renderMessage={() => (
          <AskCard slot={{ card: askCard, onPick: vi.fn(), onSend: vi.fn() }} />
        )}
      />,
    );
  }

  it("自由提问和课程会话里的「问你一下」卡一起变灰，好了恢复", () => {
    renderAsk(true);
    const options = [...document.querySelectorAll<HTMLButtonElement>(".bear-ask-opt")];
    expect(options.every((option) => option.disabled)).toBe(true);
    cleanup();
    renderAsk(false);
    const ready = [...document.querySelectorAll<HTMLButtonElement>(".bear-ask-opt")];
    expect(ready.every((option) => !option.disabled)).toBe(true);
  });
});
