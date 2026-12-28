import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { AskCard } from "./ask-card.js";
import type { AskCardSlot } from "../../core/chat/ask-context.js";
import type { AskOption } from "../../../shared/ask.js";
import type { AskCard as AskCardData } from "../../core/chat/ask.js";
import { askStrings } from "../../core/chat/ask-strings.js";
import { AskDisabledContext } from "../../core/lesson-canvas/ask-availability.js";

afterEach(cleanup);

const view = {
  question: "离散改到周二、周四会和编程范式撞，怎么改？",
  why: "离散还剩 D6、D7 两节；范式还剩 D5–D14。",
  options: [
    { label: "两门对调", detail: "离散周二周四，范式周一周三", recommended: true },
    { label: "只改离散，两门同一天" },
    { label: "先不改" },
  ],
};

function slot(card: AskCardData, handlers: { onPick?: (option: AskOption) => void; onSend?: (text: string) => void } = {}): AskCardSlot {
  return {
    card,
    onPick: handlers.onPick ?? vi.fn(),
    onSend: handlers.onSend ?? vi.fn(),
  };
}

describe("AskCard waiting", () => {
  it("渲染问题、为什么和每个选项，推荐项带 data-rec 与「（推荐）」", () => {
    const { container } = render(<AskCard slot={slot({ toolCallId: "t1", view, state: "waiting", answer: null })} />);
    expect(screen.getByText(view.question)).toBeTruthy();
    expect(screen.getByText(view.why)).toBeTruthy();
    const options = [...container.querySelectorAll<HTMLButtonElement>(".bear-ask-opt")];
    expect(options).toHaveLength(3);
    expect(options[0]?.hasAttribute("data-rec")).toBe(true);
    expect(options.every((option) => option.classList.contains("bear-card--pick"))).toBe(true);
    expect(container.querySelector("section.bear-ask")?.classList.contains("bear-card")).toBe(true);
    expect(options[0]?.textContent).toContain(askStrings.recommended);
    expect(options[0]?.textContent).toContain("离散周二周四，范式周一周三");
    expect(options[1]?.hasAttribute("data-rec")).toBe(false);
    expect(container.querySelector(".bear-ask-foot")?.textContent).toBe(askStrings.foot);
  });

  it("点选项把那一项交给 onPick", async () => {
    const onPick = vi.fn();
    const { container } = render(
      <AskCard slot={slot({ toolCallId: "t1", view, state: "waiting", answer: null }, { onPick })} />,
    );
    const options = container.querySelectorAll(".bear-ask-opt");
    await userEvent.click(options[2] as Element);
    expect(onPick).toHaveBeenCalledWith(view.options[2]);
  });

  it("在输入框回车把去掉首尾空白的回答交给 onSend", async () => {
    const onSend = vi.fn();
    render(<AskCard slot={slot({ toolCallId: "t1", view, state: "waiting", answer: null }, { onSend })} />);
    const input = screen.getByPlaceholderText(askStrings.ownPlaceholder);
    await userEvent.type(input, "  换个时间  {Enter}");
    expect(onSend).toHaveBeenCalledWith("换个时间");
  });

  it("dock 时不画卡里自带的输入框，脚注换成 dockFoot", () => {
    const { container } = render(
      <AskCard slot={slot({ toolCallId: "t1", view, state: "waiting", answer: null })} dock />,
    );
    expect(container.querySelector(".bear-ask-own")).toBeNull();
    expect(screen.queryByPlaceholderText(askStrings.ownPlaceholder)).toBeNull();
    expect(container.querySelector(".bear-ask-foot")?.textContent).toBe(askStrings.dockFoot);
    expect(container.querySelectorAll(".bear-ask-opt")).toHaveLength(3);
  });

  it("输入框只有空白时回车不调 onSend", async () => {
    const onSend = vi.fn();
    render(<AskCard slot={slot({ toolCallId: "t1", view, state: "waiting", answer: null }, { onSend })} />);
    const input = screen.getByPlaceholderText(askStrings.ownPlaceholder);
    await userEvent.type(input, "   {Enter}");
    expect(onSend).not.toHaveBeenCalled();
  });

  it("问不了时选项和输入框都发不出去", async () => {
    const onPick = vi.fn();
    const onSend = vi.fn();
    render(
      <AskDisabledContext.Provider value={true}>
        <AskCard slot={slot({ toolCallId: "t1", view, state: "waiting", answer: null }, { onPick, onSend })} />
      </AskDisabledContext.Provider>,
    );
    const options = [...document.querySelectorAll<HTMLButtonElement>(".bear-ask-opt")];
    expect(options.every((option) => option.disabled)).toBe(true);
    await userEvent.click(options[0] as HTMLButtonElement);
    expect(onPick).not.toHaveBeenCalled();
    const input = screen.getByPlaceholderText(askStrings.ownPlaceholder);
    await userEvent.type(input, "换个时间{Enter}");
    expect(onSend).not.toHaveBeenCalled();
  });
});

describe("AskCard answered", () => {
  it("折成一行「问你一下 · 问题 → 答案」，答案里的「我选：」前缀去掉", () => {
    render(
      <AskCard
        slot={slot({ toolCallId: "t1", view, state: "answered", answer: "我选：两门对调" })}
      />,
    );
    const done = document.querySelector(".bear-ask-done");
    expect(done?.classList.contains("bear-card")).toBe(true);
    expect(done?.textContent).toContain(askStrings.answered);
    expect(done?.textContent).toContain(view.question);
    expect(done?.querySelector("b")?.textContent).toBe("两门对调");
    expect(done?.textContent).not.toContain(askStrings.answerPrefix);
  });

  it("自己写的答案没有前缀时原样显示", () => {
    render(
      <AskCard
        slot={slot({ toolCallId: "t1", view, state: "answered", answer: "换个时间" })}
      />,
    );
    const done = document.querySelector(".bear-ask-done");
    expect(done?.querySelector("b")?.textContent).toBe("换个时间");
  });

  it("答案为空时只显示问题", () => {
    render(
      <AskCard slot={slot({ toolCallId: "t1", view, state: "answered", answer: "" })} />,
    );
    const done = document.querySelector(".bear-ask-done");
    expect(done?.textContent).toContain(view.question);
    expect(done?.querySelector("b")).toBeNull();
    expect(done?.textContent).not.toContain("→");
  });
});
