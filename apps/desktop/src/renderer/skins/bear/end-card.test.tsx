import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ChatMessage } from "@shared/protocol.js";
import type { CourseEndResult } from "@shared/course-end.js";
import { AskContext } from "../../core/chat/ask-context.js";
import { withActionMarker } from "../../core/chat/action-marker.js";
import { endStrings } from "../../core/chat/end-strings.js";
import { forgetEnds, rememberEnd } from "../../core/chat/end-results.js";
import { strings } from "../../core/strings.js";
import { EndCard } from "./end-card.js";

afterEach(cleanup);

const RESULT: CourseEndResult = {
  slug: "ctm",
  lesson: { id: "D5", content: "第 5 天" },
  heading: "2026-12-14-01（下课：D5 · 小结待写）",
  next: { id: "D6", date: "2026-12-16" },
};

const BODY = endStrings.prompt("D5", RESULT.heading);

function user(text: string): ChatMessage {
  return { id: "u1", role: "user", markdown: text, streaming: false, toolCalls: [] };
}

function answer(): ChatMessage {
  return { id: "a1", role: "assistant", markdown: "补完了", streaming: false, toolCalls: [] };
}

const CARD = user(withActionMarker(BODY, "close-finish", { slug: "ctm", title: "离散" }));

function draw(messages: ChatMessage[], send = vi.fn()) {
  return render(
    <AskContext.Provider value={{ messages, answer: vi.fn(), send }}>
      <EndCard message={CARD} body={BODY} />
    </AskContext.Provider>,
  );
}

beforeEach(forgetEnds);

describe("EndCard", () => {
  it("draws the title and the three ✓ rows once the end result is known", () => {
    rememberEnd(RESULT.heading, RESULT, "09:05");
    const { container } = draw([CARD, answer()]);
    expect(container.querySelector(".bear-end-card")?.textContent).toContain(endStrings.title("D5"));
    const rows = [...container.querySelectorAll(".bear-end-row")];
    expect(rows).toHaveLength(3);
    expect(rows[0]?.textContent).toBe(`✓ ${endStrings.recorded("09:05")}`);
    expect(rows[1]?.textContent).toBe(`✓ ${endStrings.next("D6", "2026-12-16")}`);
    expect(rows[2]?.textContent).toBe(`✓ ${endStrings.done}`);
    expect(rows[2]?.hasAttribute("data-ok")).toBe(true);
    expect(rows[2]?.hasAttribute("data-run")).toBe(false);
  });

  it("shows 学根 working while the answer has not arrived", () => {
    rememberEnd(RESULT.heading, RESULT, "09:05");
    const { container } = draw([CARD]);
    const row = container.querySelector(".bear-end-row:last-of-type");
    expect(row?.textContent).toBe(`◌ ${endStrings.working}`);
    expect(row?.hasAttribute("data-run")).toBe(true);
    expect(row?.hasAttribute("data-ok")).toBe(false);
  });

  it("sends 撤销下课 with the undo-close marker", async () => {
    const send = vi.fn();
    rememberEnd(RESULT.heading, RESULT, "09:05");
    draw([CARD, answer()], send);
    await userEvent.click(screen.getByRole("button", { name: endStrings.undo }));
    expect(send).toHaveBeenCalledTimes(1);
    expect(send).toHaveBeenCalledWith(withActionMarker(strings.lesson.undoClosePrompt, "undo-close"));
  });

  it("falls back to the title and the third row when the result is gone", () => {
    const { container } = draw([CARD]);
    expect(container.querySelector(".bear-end-card")?.textContent).toContain(endStrings.title("D5"));
    const rows = [...container.querySelectorAll(".bear-end-row")];
    expect(rows).toHaveLength(1);
    expect(rows[0]?.textContent).toBe(`◌ ${endStrings.working}`);
  });

  it("leaves out the next-lesson row when the course has no next lesson", () => {
    rememberEnd(RESULT.heading, { ...RESULT, next: null }, "09:05");
    const { container } = draw([CARD, answer()]);
    const rows = [...container.querySelectorAll(".bear-end-row")];
    expect(rows).toHaveLength(2);
    expect(rows[1]?.textContent).toBe(`✓ ${endStrings.done}`);
  });
});
