/**
 * 总控改版 3/7 ①（今天页一列对话）：Thread 在 TodayCardContext 提供时，
 * 有 feed 也画普通消息而不是动态卡；最上面是今日卡，改了计划的消息后跟一行
 * 折叠的「改了计划：…」；不提供 context 时仍画 ControlFeed。
 */

import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ChatMessage } from "@shared/protocol.js";
import type { ControlFeedView } from "../contract.js";
import type { ActivityCard } from "../../core/board/activity-feed.js";
import { navStrings } from "../../core/nav/strings.js";
import { Thread } from "./slots.js";
import { TodayCardContext } from "./today-context.js";

afterEach(cleanup);

const USER: ChatMessage = {
  id: "u1",
  role: "user",
  markdown: "把离散 D6 挪到下周一",
  streaming: false,
  toolCalls: [],
};
const ANSWER: ChatMessage = {
  id: "a1",
  role: "assistant",
  markdown: "可以，已经挪好了。",
  streaming: false,
  toolCalls: [],
};

function card(overrides: Partial<ActivityCard>): ActivityCard {
  return {
    id: "turn-1",
    ask: "",
    summary: null,
    changes: null,
    undo: null,
    steps: 0,
    doing: null,
    busy: false,
    failed: false,
    messages: [],
    ...overrides,
  };
}

function feed(cards: ActivityCard[], onUndo = vi.fn()): ControlFeedView {
  return {
    cards,
    caption: "",
    onShowAnswer: vi.fn(),
    onShowInWeek: vi.fn(),
    onUndo,
    reader: null,
    readerNav: null,
    onCloseReader: vi.fn(),
  };
}

function renderThread(controlFeed: ControlFeedView, today: boolean): ReturnType<typeof render> {
  const thread = (
    <Thread
      termReader={null}
      header={null}
      older={null}
      messages={[USER, ANSWER]}
      thinking={false}
      noModels={false}
      modelsReason={null}
      intro={null}
      systemNotes={[]}
      activity={null}
      pin={null}
      feed={controlFeed}
      renderMessage={(message) => <p data-testid="message">{message.id}</p>}
    />
  );
  return render(
    today ? (
      <TodayCardContext.Provider value={<p data-testid="today-card">今日卡</p>}>{thread}</TodayCardContext.Provider>
    ) : (
      thread
    ),
  );
}

describe("Bear Thread 今天页", () => {
  it("提供今日卡时，有 feed 也画普通消息并以今日卡开头", () => {
    const { container } = renderThread(feed([card({ messages: [USER, ANSWER] })]), true);
    expect(container.querySelector(".bear-feed")).toBeNull();
    expect(container.querySelector(".bear-today-card")).not.toBeNull();
    expect(screen.getByTestId("today-card")).toBeTruthy();
    expect(container.querySelectorAll('[data-testid="message"]')).toHaveLength(2);
  });

  it("改了计划的卡，在它最后一条消息之后画折叠行，撤销调 feed.onUndo", async () => {
    const onUndo = vi.fn();
    const changes = ["离散 D6 11-18 → 11-21"];
    const { container } = renderThread(
      feed([card({ id: "turn-9", changes, undo: { status: "available", error: null }, messages: [USER, ANSWER] })], onUndo),
      true,
    );
    const row = container.querySelector(".bear-change-row");
    if (row === null) throw new Error("no change row");
    expect(row.querySelector("summary")?.textContent).toBe(navStrings.changesFold(changes.length));
    const last = [...container.querySelectorAll("[data-message-id]")].at(-1);
    if (last === null || last === undefined) throw new Error("no message");
    expect(last.getAttribute("data-message-id")).toBe(ANSWER.id);
    expect(last.compareDocumentPosition(row) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    await userEvent.click(row.querySelector(".bear-change-undo")!);
    expect(onUndo).toHaveBeenCalledWith("turn-9");
  });

  it("没有今日卡 context 时仍画动态卡", () => {
    const { container } = renderThread(feed([card({ messages: [USER, ANSWER] })]), false);
    expect(container.querySelector(".bear-feed")).not.toBeNull();
    expect(container.querySelector(".bear-today-card")).toBeNull();
  });
});
