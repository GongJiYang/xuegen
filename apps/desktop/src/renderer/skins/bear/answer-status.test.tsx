/**
 * The stop / error status at the end of an answer (retry-line mockup, user 11-16).
 *
 * A stop reads as one thin line with a 重新回答 link; a real failure shows the
 * translated summary in red, a 重试 link and an expandable raw detail.
 */

import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { AnswerStatus } from "./answer-status.js";
import { AssistantMessage } from "./slots.js";
import type { AssistantMessageProps } from "../contract.js";
import { ComposerModelContext, type ComposerModel } from "./composer-model.js";
import { ShellNavContext } from "./tiles-context.js";
import { MODEL_ERROR_SUMMARIES } from "../../core/chat/model-error.js";
import { strings } from "../../core/strings.js";
import { AskDisabledContext } from "../../core/lesson-canvas/ask-availability.js";

afterEach(cleanup);

function modelContext(over: Partial<ComposerModel> = {}): ComposerModel {
  return {
    models: [],
    current: null,
    onSelect: vi.fn(),
    menuRequest: 0,
    requestMenu: vi.fn(),
    ...over,
  };
}

function renderWithContexts(raw: string, provider?: string) {
  const openKeys = vi.fn();
  const requestMenu = vi.fn();
  const view = render(
    <ShellNavContext.Provider value={{ openSubject: vi.fn(), openChat: vi.fn(), openKeys }}>
      <ComposerModelContext.Provider value={modelContext({ requestMenu })}>
        <AnswerStatus raw={raw} provider={provider} hasText onRetry={vi.fn()} />
      </ComposerModelContext.Provider>
    </ShellNavContext.Provider>,
  );
  return { ...view, openKeys, requestMenu };
}

function buttonNames(): string[] {
  return within(screen.getByRole("alert"))
    .getAllByRole("button")
    .map((button) =>
      button.getAttribute("aria-expanded") !== null
        ? strings.chat.errorDetail
        : (button.textContent ?? "").trim(),
    );
}

describe("AnswerStatus", () => {
  it("renders a stop with an answer above as one line with 重新回答", () => {
    const onRetry = vi.fn();
    const { container } = render(
      <AnswerStatus raw="Request was aborted" hasText onRetry={onRetry} />,
    );

    expect(screen.getByText("已停止")).toBeTruthy();
    expect(screen.getByText("或直接接着问")).toBeTruthy();
    const again = screen.getByRole("button", { name: "重新回答" });
    expect(again.getAttribute("title")).toBe("重发上一条提问");
    fireEvent.click(again);
    expect(onRetry).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("button", { name: "重试" })).toBeNull();
    expect(screen.queryByRole("alert")).toBeNull();

    const root = container.firstElementChild as HTMLElement;
    expect(root.className).toContain("bear-answer-status");
    expect(root.getAttribute("data-kind")).toBe("stopped");
    expect(root.hasAttribute("data-has-text")).toBe(true);
    expect(container.querySelector(".bear-trouble")).toBeNull();
  });

  it("offers 撤回这句 after 重新回答 when a retract handler is given", () => {
    const onRetract = vi.fn();
    render(<AnswerStatus raw="Request was aborted" hasText onRetry={vi.fn()} onRetract={onRetract} />);

    const again = screen.getByRole("button", { name: "重新回答" });
    const retract = screen.getByRole("button", { name: strings.chat.retract });
    expect(retract.getAttribute("title")).toBe(strings.chat.retractTitle);
    const ask = screen.getByText("或直接接着问");
    expect(again.compareDocumentPosition(retract) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(retract.compareDocumentPosition(ask) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    fireEvent.click(retract);
    expect(onRetract).toHaveBeenCalledTimes(1);
  });

  it("offers no 撤回这句 without a retract handler", () => {
    render(<AnswerStatus raw="Request was aborted" hasText onRetry={vi.fn()} />);
    expect(screen.queryByRole("button", { name: strings.chat.retract })).toBeNull();
  });

  it("offers no 撤回这句 on a failure even with a retract handler", () => {
    render(
      <AnswerStatus
        raw={'401 {"type":"error","error":{"type":"authentication_error","message":"invalid x-api-key"}}'}
        hasText
        onRetry={vi.fn()}
        onRetract={vi.fn()}
      />,
    );
    expect(screen.queryByRole("button", { name: strings.chat.retract })).toBeNull();
  });

  it("renders a stop with no answer above without the divider attribute", () => {
    const { container } = render(
      <AnswerStatus raw="Request was aborted" hasText={false} onRetry={vi.fn()} />,
    );

    const root = container.firstElementChild as HTMLElement;
    expect(root.getAttribute("data-kind")).toBe("stopped");
    expect(root.hasAttribute("data-has-text")).toBe(false);
  });

  it("renders an auth failure with 重试 and an expandable detail", () => {
    const raw = '401 {"type":"error","error":{"type":"authentication_error","message":"invalid x-api-key"}}';
    const onRetry = vi.fn();
    const { container } = render(<AnswerStatus raw={raw} hasText onRetry={onRetry} />);

    expect(screen.getByRole("alert").textContent).toContain(MODEL_ERROR_SUMMARIES.auth);
    const retry = screen.getByRole("button", { name: "重试" });
    expect(retry.getAttribute("title")).toBe("重发上一条提问");
    fireEvent.click(retry);
    expect(onRetry).toHaveBeenCalledTimes(1);

    const detail = screen.getByRole("button", { name: "详情" });
    expect(detail.getAttribute("aria-expanded")).toBe("false");
    expect(container.querySelector("pre")).toBeNull();
    fireEvent.click(detail);
    expect(detail.getAttribute("aria-expanded")).toBe("true");
    expect(container.querySelector("pre")?.textContent).toBe(raw);
    expect(screen.queryByRole("button", { name: "重新回答" })).toBeNull();
  });

  it("renders a failure with no detail without the 详情 button", () => {
    render(<AnswerStatus raw="" hasText onRetry={vi.fn()} />);

    expect(screen.getByRole("button", { name: "重试" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "详情" })).toBeNull();
  });

  it("shows the action buttons in the table order for each kind", () => {
    const cases: [string, string[]][] = [
      ["401 invalid x-api-key", [strings.chat.fixKeys, strings.chat.retry, strings.chat.errorDetail]],
      ["402 Insufficient Balance", [strings.chat.changeModel, strings.chat.retry, strings.chat.errorDetail]],
      ["429 Too Many Requests", [strings.chat.retry, strings.chat.changeModel, strings.chat.errorDetail]],
      ["fetch failed", [strings.chat.retry, strings.chat.errorDetail]],
      ["boom", [strings.chat.retry, strings.chat.changeModel, strings.chat.errorDetail]],
    ];
    for (const [raw, expected] of cases) {
      const view = renderWithContexts(raw, "deepseek");
      expect(buttonNames()).toEqual(expected);
      view.unmount();
    }
  });

  it("calls openKeys with the provider id from 去改密钥", () => {
    const { openKeys } = renderWithContexts("401 invalid x-api-key", "deepseek");
    fireEvent.click(screen.getByRole("button", { name: strings.chat.fixKeys }));
    expect(openKeys).toHaveBeenCalledWith({ kind: "source", id: "deepseek" });
  });

  it("calls openKeys for the models section when 去改密钥 has no provider", () => {
    const { openKeys } = renderWithContexts("401 invalid x-api-key");
    fireEvent.click(screen.getByRole("button", { name: strings.chat.fixKeys }));
    expect(openKeys).toHaveBeenCalledWith({ kind: "models" });
  });

  it("opens the model menu from 换个模型", () => {
    const { requestMenu } = renderWithContexts("402 Insufficient Balance", "deepseek");
    fireEvent.click(screen.getByRole("button", { name: strings.chat.changeModel }));
    expect(requestMenu).toHaveBeenCalledTimes(1);
  });

  it("leaves only 重试 and 详情 without the nav and model contexts", () => {
    render(<AnswerStatus raw="402 Insufficient Balance" hasText onRetry={vi.fn()} />);
    expect(buttonNames()).toEqual([strings.chat.retry, strings.chat.errorDetail]);
  });

  it("keeps the detail collapsed, then shows the raw text and a copy button", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText } });
    const raw = '402 {"message":"Insufficient Balance"}';
    const { container } = renderWithContexts(raw, "deepseek");
    const detail = screen.getByRole("button", { name: strings.chat.errorDetail });
    expect(detail.getAttribute("aria-expanded")).toBe("false");
    expect(container.querySelector("pre")).toBeNull();
    fireEvent.click(detail);
    expect(detail.getAttribute("aria-expanded")).toBe("true");
    expect(container.querySelector("pre")?.textContent).toBe(raw);
    const copy = screen.getByRole("button", { name: strings.chat.copyError });
    fireEvent.click(copy);
    await waitFor(() => expect(writeText).toHaveBeenCalledWith(raw));
    expect(await screen.findByRole("button", { name: strings.chat.copied })).toBeTruthy();
  });

  it("treats ECONNABORTED as a network error, not a manual stop", () => {
    const { container } = render(<AnswerStatus raw="ECONNABORTED" hasText onRetry={vi.fn()} />);
    const root = container.querySelector(".bear-answer-status") as HTMLElement;
    expect(root.getAttribute("data-kind")).toBe("error");
  });

  it("treats Connection error. as a dropped connection with the source name", () => {
    renderWithContexts("Connection error.", "deepseek");
    expect(screen.getByRole("alert").textContent).toContain("和「DeepSeek 官方」的连接断了");
    expect(buttonNames()).toEqual([strings.chat.retry, strings.chat.errorDetail]);
  });

  it("greys 重试 and 重新回答 while disabled and enables them again", () => {
    const onRetry = vi.fn();
    const view = render(<AnswerStatus raw="401 invalid x-api-key" hasText onRetry={onRetry} disabled />);
    const retry = screen.getByRole("button", { name: strings.chat.retry }) as HTMLButtonElement;
    expect(retry.disabled).toBe(true);
    fireEvent.click(retry);
    expect(onRetry).not.toHaveBeenCalled();
    view.rerender(<AnswerStatus raw="401 invalid x-api-key" hasText onRetry={onRetry} disabled={false} />);
    expect(retry.disabled).toBe(false);
    fireEvent.click(retry);
    expect(onRetry).toHaveBeenCalledTimes(1);
    view.unmount();

    const stopped = render(<AnswerStatus raw="Request was aborted" hasText onRetry={onRetry} disabled />);
    const again = screen.getByRole("button", { name: strings.chat.answerAgain }) as HTMLButtonElement;
    expect(again.disabled).toBe(true);
    stopped.rerender(<AnswerStatus raw="Request was aborted" hasText onRetry={onRetry} disabled={false} />);
    expect(again.disabled).toBe(false);
  });

  it("keeps Request was aborted as a manual stop", () => {
    const { container } = render(<AnswerStatus raw="Request was aborted" hasText onRetry={vi.fn()} />);
    const root = container.querySelector(".bear-answer-status") as HTMLElement;
    expect(root.getAttribute("data-kind")).toBe("stopped");
  });
});

function retryProps(): AssistantMessageProps {
  return {
    message: {
      id: "a1",
      role: "assistant",
      markdown: "",
      streaming: false,
      toolCalls: [],
      errorMessage: "Request was aborted",
    },
    thinking: false,
    activity: null,
    onCopy: vi.fn(),
    copied: false,
    onRetry: vi.fn(),
    nodes: [{} as never],
    streaming: false,
    renderContent: () => <p>正文</p>,
    renderToolCall: () => null,
  };
}

describe("AssistantMessage status line", () => {
  it("wires the stop into AnswerStatus", () => {
    const { container } = render(<AssistantMessage {...retryProps()} />);

    expect(screen.getByRole("button", { name: "重新回答" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "重试" })).toBeNull();
    const root = container.querySelector(".bear-answer-status") as HTMLElement;
    expect(root.hasAttribute("data-has-text")).toBe(true);
  });

  it("wires 撤回这句 through to the status line", () => {
    const onRetract = vi.fn();
    render(<AssistantMessage {...retryProps()} onRetract={onRetract} />);

    fireEvent.click(screen.getByRole("button", { name: strings.chat.retract }));
    expect(onRetract).toHaveBeenCalledTimes(1);
  });

  it("greys retry from the thread's disabled context", () => {
    render(
      <AskDisabledContext.Provider value={true}>
        <AssistantMessage {...retryProps()} />
      </AskDisabledContext.Provider>,
    );
    expect((screen.getByRole("button", { name: strings.chat.answerAgain }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("shows the source name of a failed answer", async () => {
    const props = retryProps();
    render(
      <AssistantMessage
        {...props}
        message={{
          ...props.message,
          provider: "deepseek",
          errorMessage: "401 invalid x-api-key",
        }}
      />,
    );
    expect(await screen.findByText("「DeepSeek 官方」没有接受这个密钥")).toBeTruthy();
  });
});
