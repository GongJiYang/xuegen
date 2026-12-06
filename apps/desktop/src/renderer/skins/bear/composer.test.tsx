/**
 * Bear composer behaviour — same contract as Chicago's.
 *
 * The 发送/停止 button follows the field's contents (not merely the streaming
 * flag), a double-click must not fire two sends, an Enter that only picks an IME
 * candidate never sends, Escape stops a running answer even with a draft in the
 * field (and puts withdrawn queued messages back into an empty field), the `/` menu
 * takes arrows/Enter, and the focusRequest wiring works.
 */

import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Composer } from "./composer.js";
import { ComposerModelContext } from "./composer-model.js";
import type { ComposerProps } from "../contract.js";
import type { CompactDialogView } from "../../core/course-compact/use-compact-preview.js";
import { compactStrings } from "../../core/course-compact/strings.js";
import { strings } from "../../core/strings.js";
import { composerStrings } from "../../core/chat/composer-strings.js";
import type { SlashCommand } from "../../core/commands/commands.js";
import { clearBackToLatest, publishBackToLatest } from "./back-to-latest.js";
import { SAMPLE_MODELS } from "../../test-fixtures/samples.js";

afterEach(cleanup);

// jsdom has no Web Animations API; the dropdown's staggered rows call
// `element.animate` when the menu opens, so give it a cancellable stub.
if (typeof Element.prototype.animate !== "function") {
  Element.prototype.animate = vi.fn(() => ({
    cancel: vi.fn(),
    finish: vi.fn(),
    play: vi.fn(),
    pause: vi.fn(),
    finished: Promise.resolve(),
  })) as unknown as Element["animate"];
  Element.prototype.getAnimations = vi.fn(() => []) as unknown as Element["getAnimations"];
}

function baseProps(overrides: Partial<ComposerProps> = {}): ComposerProps {
  return {
    streaming: false,
    disabled: false,
    onSend: vi.fn(),
    onStop: vi.fn(),
    carriedDraft: null,
    onCarriedDraftTaken: vi.fn(),
    style: "default",
    onStyle: vi.fn(),
    commandsOpen: false,
    commandGroups: [],
    commands: [],
    selectedCommand: 0,
    onSelectCommand: vi.fn(),
    onRunCommand: vi.fn(),
    onCloseCommands: vi.fn(),
    onInput: vi.fn(),
    focusRequest: 0,
    lessonActions: [],
    defaultStyleLabel: "默认",
    ...overrides,
  };
}

const MAKE_CARDS: SlashCommand = { command: "/制卡", group: "上课", description: "起草卡片，确认后才写" };

describe("Bear composer", () => {
  it("sends on Enter, not on Shift+Enter", async () => {
    const onSend = vi.fn();
    render(<Composer {...baseProps({ onSend })} />);
    const field = screen.getByRole("textbox");
    await userEvent.type(field, "第一行{Shift>}{Enter}{/Shift}第二行");
    expect(onSend).not.toHaveBeenCalled();
    await userEvent.type(field, "{Enter}");
    expect(onSend).toHaveBeenCalledWith("第一行\n第二行");
  });

  it("shows 发送 and queues a follow-up when the field has content while streaming", async () => {
    const onSend = vi.fn();
    const onStop = vi.fn();
    render(<Composer {...baseProps({ streaming: true, onSend, onStop })} />);

    await userEvent.type(screen.getByRole("textbox"), "再讲讲边界");
    const send = screen.getByRole("button", { name: strings.input.send });
    expect(screen.queryByRole("button", { name: strings.input.stop })).toBeNull();

    await userEvent.click(send);
    expect(onSend).toHaveBeenCalledWith("再讲讲边界");
    expect(onStop).not.toHaveBeenCalled();
  });

  it("shows 停止 only when the field is empty during streaming", () => {
    render(<Composer {...baseProps({ streaming: true })} />);
    expect(screen.getByRole("button", { name: strings.input.stop })).toBeTruthy();
    expect(screen.queryByRole("button", { name: strings.input.send })).toBeNull();
  });

  it("ignores a second send within the debounce window", async () => {
    const onSend = vi.fn();
    render(<Composer {...baseProps({ onSend })} />);
    await userEvent.type(screen.getByRole("textbox"), "问题");
    await userEvent.click(screen.getByRole("button", { name: strings.input.send }));
    // The field is cleared by the first send, so re-fill and click again at once.
    await userEvent.type(screen.getByRole("textbox"), "第二问");
    await userEvent.click(screen.getByRole("button", { name: strings.input.send }));
    expect(onSend).toHaveBeenCalledTimes(1);
  });

  it("does not send an Enter that only picks an IME candidate", async () => {
    const onSend = vi.fn();
    render(<Composer {...baseProps({ onSend })} />);
    const field = screen.getByRole("textbox");
    await userEvent.type(field, "你好");
    // Chromium/Safari report the candidate Enter as composing; some IMEs only
    // leave `keyCode 229` behind, hence both cases.
    fireEvent.keyDown(field, { key: "Enter", isComposing: true });
    fireEvent.keyDown(field, { key: "Enter", keyCode: 229 });
    expect(onSend).not.toHaveBeenCalled();
    expect((field as HTMLTextAreaElement).value).toBe("你好");
  });

  it("does not stop on an Escape that cancels an IME composition", async () => {
    const onStop = vi.fn(() => "hello");
    render(<Composer {...baseProps({ streaming: true, onStop })} />);
    const field = screen.getByRole("textbox");
    fireEvent.keyDown(field, { key: "Escape", isComposing: true });
    fireEvent.keyDown(field, { key: "Escape", keyCode: 229 });
    expect(onStop).not.toHaveBeenCalled();
    expect((field as HTMLTextAreaElement).value).toBe("");
  });

  it("stops on Escape even when the field has text", async () => {
    const onStop = vi.fn(() => null);
    render(<Composer {...baseProps({ streaming: true, onStop })} />);
    await userEvent.type(screen.getByRole("textbox"), "还在写");
    await userEvent.keyboard("{Escape}");
    expect(onStop).toHaveBeenCalledTimes(1);
    // Nothing to put back, so the draft stays in the field.
    expect((screen.getByRole("textbox") as HTMLTextAreaElement).value).toBe("还在写");
  });

  it("puts what a stop hands back into an empty field", async () => {
    const onInput = vi.fn();
    const onStop = vi.fn(() => "hello");
    render(<Composer {...baseProps({ streaming: true, onStop, onInput })} />);
    const field = screen.getByRole("textbox");
    field.focus();
    await userEvent.keyboard("{Escape}");
    expect((field as HTMLTextAreaElement).value).toBe("hello");
    expect(onInput).toHaveBeenCalledWith("hello");
    expect((field as HTMLTextAreaElement).selectionStart).toBe("hello".length);
  });

  it("puts what a stop hands back from the ■ button too", async () => {
    const onStop = vi.fn(() => "hello");
    render(<Composer {...baseProps({ streaming: true, onStop })} />);
    await userEvent.click(screen.getByRole("button", { name: strings.input.stop }));
    expect((screen.getByRole("textbox") as HTMLTextAreaElement).value).toBe("hello");
  });

  it("puts a withdrawn message in front of a draft the field already has", async () => {
    const onInput = vi.fn();
    const onStop = vi.fn(() => "B");
    render(<Composer {...baseProps({ streaming: true, onStop, onInput })} />);
    const field = screen.getByRole("textbox") as HTMLTextAreaElement;
    await userEvent.type(field, "新写的");
    await userEvent.keyboard("{Escape}");
    expect(onStop).toHaveBeenCalledTimes(1);
    // The withdrawn message was already removed from the transcript, so dropping
    // it would lose it: it goes in front of the draft instead.
    expect(field.value).toBe("B\n新写的");
    expect(onInput).toHaveBeenLastCalledWith("B\n新写的");
    // The caret moves once React has committed the value (next animation frame).
    await waitFor(() => expect(field.selectionStart).toBe("B".length));
  });

  it("puts words carried over from a confirmed switch in front of the draft, once", async () => {
    const onInput = vi.fn();
    const onCarriedDraftTaken = vi.fn();
    const { rerender } = render(<Composer {...baseProps({ carriedDraft: null, onCarriedDraftTaken })} />);
    const field = screen.getByRole("textbox") as HTMLTextAreaElement;
    await userEvent.type(field, "草稿");
    expect(onCarriedDraftTaken).not.toHaveBeenCalled();
    rerender(<Composer {...baseProps({ carriedDraft: "排队那句", onInput, onCarriedDraftTaken })} />);
    await waitFor(() => expect(field.value).toBe("排队那句\n草稿"));
    expect(onInput).toHaveBeenLastCalledWith("排队那句\n草稿");
    expect(onCarriedDraftTaken).toHaveBeenCalledTimes(1);
    // Core clears the value after taking it: a re-render must not put it in again.
    rerender(<Composer {...baseProps({ carriedDraft: null, onInput, onCarriedDraftTaken })} />);
    expect(field.value).toBe("排队那句\n草稿");
    expect(onCarriedDraftTaken).toHaveBeenCalledTimes(1);
  });

  it("let Escape close the / menu instead of stopping", async () => {
    const onStop = vi.fn();
    const onCloseCommands = vi.fn();
    render(<Composer {...baseProps({ streaming: true, onStop, commandsOpen: true, onCloseCommands })} />);
    screen.getByRole("textbox").focus();
    await userEvent.keyboard("{Escape}");
    expect(onCloseCommands).toHaveBeenCalledTimes(1);
    expect(onStop).not.toHaveBeenCalled();
  });

  it("moves the / menu selection with arrows and runs it on Enter", async () => {
    const onSelectCommand = vi.fn();
    const onRunCommand = vi.fn();
    render(
      <Composer
        {...baseProps({
          commandsOpen: true,
          commands: [MAKE_CARDS],
          commandGroups: [{ group: "上课", commands: [MAKE_CARDS] }],
          selectedCommand: 0,
          onSelectCommand,
          onRunCommand,
        })}
      />,
    );
    const field = screen.getByRole("textbox");
    field.focus();
    await userEvent.keyboard("{ArrowDown}");
    expect(onSelectCommand).toHaveBeenCalledWith(0);
    await userEvent.keyboard("{Enter}");
    expect(onRunCommand).toHaveBeenCalledWith(MAKE_CARDS);
  });

  it("no longer renders the old answering banner", () => {
    const { container } = render(<Composer {...baseProps()} />);
    expect(container.querySelector(".bear-answering")).toBeNull();
  });

  it("focuses the field when core bumps focusRequest", () => {
    const { rerender } = render(<Composer {...baseProps({ focusRequest: 0 })} />);
    expect(document.activeElement).not.toBe(screen.getByRole("textbox"));

    rerender(<Composer {...baseProps({ focusRequest: 1 })} />);
    expect(document.activeElement).toBe(screen.getByRole("textbox"));
  });

  it("hides 「回到最新」 while the transcript is at its bottom", () => {
    const published = publishBackToLatest(true, vi.fn());
    render(<Composer {...baseProps()} />);
    expect(screen.queryByRole("button", { name: strings.chat.backToLatest })).toBeNull();
    clearBackToLatest(published);
  });

  it("draws 「回到最新」 inside the composer wrapper and jumps on click", async () => {
    const jump = vi.fn();
    const published = publishBackToLatest(false, jump);
    render(<Composer {...baseProps()} />);
    const button = screen.getByRole("button", { name: strings.chat.backToLatest });
    // A child of the composer wrapper, so it hangs on the card's top edge.
    expect(button.parentElement?.className).toBe("bear-composer");
    await userEvent.click(button);
    expect(jump).toHaveBeenCalledTimes(1);
    clearBackToLatest(published);
  });

  it("has no style radios and moves the Enter hint to the field's title", () => {
    render(<Composer {...baseProps()} />);
    for (const label of ["默认", "大白话", "细讲", "深度"]) {
      expect(screen.queryByRole("radio", { name: label })).toBeNull();
    }
    expect(screen.queryByText(strings.input.enterHint)).toBeNull();
    expect(screen.getByRole("textbox").getAttribute("title")).toBe(strings.input.enterHint);
  });

  it("opens the / menu with the ＋ button without overwriting a draft", async () => {
    const onInput = vi.fn();
    render(<Composer {...baseProps({ onInput })} />);
    const field = screen.getByRole("textbox") as HTMLTextAreaElement;

    await userEvent.click(screen.getByRole("button", { name: composerStrings.commands }));
    expect(onInput).toHaveBeenCalledWith("/");
    expect(field.value).toBe("/");
    expect(document.activeElement).toBe(field);

    await userEvent.clear(field);
    await userEvent.type(field, "已有文字");
    await userEvent.click(screen.getByRole("button", { name: composerStrings.commands }));
    expect(field.value).toBe("已有文字");
    expect(document.activeElement).toBe(field);
  });

  it("resets a leftover lesson style to default", async () => {
    const onStyle = vi.fn();
    render(<Composer {...baseProps({ style: "plain", onStyle })} />);
    await waitFor(() => expect(onStyle).toHaveBeenCalledWith("default"));
    expect(onStyle).toHaveBeenCalledTimes(1);
  });

  it("does not reset a style that is already default", () => {
    const onStyle = vi.fn();
    render(<Composer {...baseProps({ style: "default", onStyle })} />);
    expect(onStyle).not.toHaveBeenCalled();
  });

  it("puts lesson chips before the send button in the same row", () => {
    const run = vi.fn();
    const { container } = render(
      <Composer {...baseProps({ lessonActions: [{ label: "总结", hint: "总结这一节", run, options: [] }] })} />,
    );
    const row = container.querySelector(".bear-crow");
    expect(row).not.toBeNull();
    const chip = screen.getByRole("button", { name: "总结" });
    const send = screen.getByRole("button", { name: strings.input.send });
    expect(row?.contains(chip)).toBe(true);
    expect(row?.contains(send)).toBe(true);
    expect(chip.compareDocumentPosition(send) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("flags the card as multiline only when the field wraps past one line", async () => {
    const { container } = render(<Composer {...baseProps()} />);
    const field = screen.getByRole("textbox");
    const card = container.querySelector(".bear-ccard");
    expect(card?.hasAttribute("data-multiline")).toBe(false);

    Object.defineProperty(field, "scrollHeight", { configurable: true, value: 44 });
    fireEvent.change(field, { target: { value: "第一行\n第二行" } });
    await waitFor(() => expect(card?.hasAttribute("data-multiline")).toBe(true));

    Object.defineProperty(field, "scrollHeight", { configurable: true, value: 22 });
    fireEvent.change(field, { target: { value: "只有一行" } });
    await waitFor(() => expect(card?.hasAttribute("data-multiline")).toBe(false));
  });

  it("draws the current model chip and switches models from it", async () => {
    const onSelect = vi.fn();
    render(
      <ComposerModelContext.Provider value={{ models: SAMPLE_MODELS, current: SAMPLE_MODELS[0] ?? null, onSelect }}>
        <Composer {...baseProps()} />
      </ComposerModelContext.Provider>,
    );
    const trigger = screen.getByRole("button", { name: SAMPLE_MODELS[0]!.name });
    expect(trigger.className).toContain("bear-cmodel");
    expect(trigger.getAttribute("title")).toBe(SAMPLE_MODELS[0]!.name);

    await userEvent.click(trigger);
    await userEvent.click(await screen.findByRole("menuitemradio", { name: SAMPLE_MODELS[1]!.name }));
    expect(onSelect).toHaveBeenCalledWith(SAMPLE_MODELS[1]!.provider, SAMPLE_MODELS[1]!.id);
  });

  it("draws no model chip without the composer model context", () => {
    render(<Composer {...baseProps()} />);
    expect(screen.queryByRole("button", { name: SAMPLE_MODELS[0]!.name })).toBeNull();
  });

  it("keeps the lesson hint on the button title instead of a line below", () => {
    const run = vi.fn();
    const { container } = render(
      <Composer {...baseProps({ lessonActions: [{ label: "总结", hint: "总结这一节", run, options: [] }] })} />,
    );
    expect(container.querySelector(".bear-clesson-hint")).toBeNull();
    expect(screen.getByRole("button", { name: "总结" }).getAttribute("title")).toBe("总结这一节");
  });

  it("draws the compact dialog only when core opens one", () => {
    const view: CompactDialogView = {
      sections: [],
      nothing: true,
      pending: false,
      error: null,
      onKeepDates: vi.fn(),
      onConfirm: vi.fn(),
      onCancel: vi.fn(),
    };
    const { rerender } = render(<Composer {...baseProps()} />);
    expect(screen.queryByText(compactStrings.nothing)).toBeNull();

    rerender(<Composer {...baseProps({ compactDialog: view })} />);
    expect(screen.getByText(compactStrings.nothing)).toBeTruthy();
  });
});
