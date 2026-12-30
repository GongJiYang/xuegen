/**
 * Bear composer behaviour — same contract as Chicago's.
 *
 * The 发送/停止 button follows the field's contents (not merely the streaming
 * flag), a double-click must not fire two sends, an Enter that only picks an IME
 * candidate never sends, Escape stops a running answer even with a draft in the
 * field (and puts withdrawn queued messages back into an empty field), the `/` menu
 * takes arrows/Enter, and the focusRequest wiring works.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ChatMessage } from "@shared/protocol.js";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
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
import { endStrings } from "../../core/chat/end-strings.js";
import { askStrings } from "../../core/chat/ask-strings.js";
import { AskContext } from "../../core/chat/ask-context.js";
import { LessonViewContext, type LessonViewControl } from "../../core/lesson-views/context.js";
import { lessonCanvasEntry, readLessonViewPrefs } from "../../core/lesson-views/registry.js";
import { SAMPLE_MODELS } from "../../test-fixtures/samples.js";
import { clearComposerNote, publishComposerNote, type ComposerNote } from "../../core/lesson-canvas/composer-note.js";
import { CanvasOutline } from "./canvas-outline.js";
import { StudyRouteContext, type StudyRouteView } from "./study-route.js";
import { useState } from "react";

let activeNote: ComposerNote | null = null;

function publishNote(hint: string, endCard: boolean): void {
  activeNote = publishComposerNote(hint, endCard);
}

beforeEach(() => {
  lessonCanvasEntry.on = true;
});

afterEach(() => {
  lessonCanvasEntry.on = false;
  cleanup();
  if (activeNote !== null) {
    act(() => {
      clearComposerNote(activeNote!);
    });
    activeNote = null;
  }
});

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


function openComposer(container: HTMLElement): void {
  const button = container.querySelector<HTMLButtonElement>(".bear-fold-btn");
  if (button === null) throw new Error("no fold button");
  fireEvent.click(button);
}

function baseProps(overrides: Partial<ComposerProps> = {}): ComposerProps {
  return {
    streaming: false,
    disabled: false,
    onSend: vi.fn(),
    onStop: vi.fn(),
    onRetract: vi.fn(),
    restoreDraft: null,
    onRestoreDraftTaken: vi.fn(),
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

  it("disabled 时能打字、Enter 和命令和上课按钮都不发，好了以后同一段字能发出去", async () => {
    const onSend = vi.fn();
    const onRunCommand = vi.fn();
    const run = vi.fn();
    const lessonActions = [{ label: "总结", hint: "总结这一节", run, options: [] }];
    const { rerender } = render(
      <Composer {...baseProps({ disabled: true, onSend, onRunCommand, lessonActions })} />,
    );
    const field = screen.getByRole("textbox") as HTMLTextAreaElement;
    expect(field.hasAttribute("disabled")).toBe(false);
    expect(field.getAttribute("placeholder")).toBe(strings.input.placeholderShort);
    await userEvent.type(field, "先打字");
    expect(field.value).toBe("先打字");
    await userEvent.type(field, "{Enter}");
    expect(onSend).not.toHaveBeenCalled();
    expect(field.value).toBe("先打字");
    expect((screen.getByRole("button", { name: strings.input.send }) as HTMLButtonElement).disabled).toBe(true);
    await userEvent.click(screen.getByRole("button", { name: "总结" }));
    expect(run).not.toHaveBeenCalled();
    rerender(
      <Composer
        {...baseProps({
          disabled: true,
          onSend,
          onRunCommand,
          lessonActions,
          commandsOpen: true,
          commands: [MAKE_CARDS],
          commandGroups: [{ group: "上课", commands: [MAKE_CARDS] }],
          selectedCommand: 0,
        })}
      />,
    );
    await userEvent.keyboard("{Enter}");
    expect(onRunCommand).not.toHaveBeenCalled();
    expect(field.value).toBe("先打字");
    rerender(<Composer {...baseProps({ disabled: false, onSend, onRunCommand, lessonActions })} />);
    await userEvent.type(field, "{Enter}");
    expect(onSend).toHaveBeenCalledWith("先打字");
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

  it("does not retract on an Escape that cancels an IME composition", async () => {
    const onRetract = vi.fn(() => "hello");
    render(<Composer {...baseProps({ streaming: true, onRetract })} />);
    const field = screen.getByRole("textbox");
    fireEvent.keyDown(field, { key: "Escape", isComposing: true });
    fireEvent.keyDown(field, { key: "Escape", keyCode: 229 });
    expect(onRetract).not.toHaveBeenCalled();
    expect((field as HTMLTextAreaElement).value).toBe("");
  });

  it("takes back on Escape even when the field has text", async () => {
    const onRetract = vi.fn(() => null);
    const onStop = vi.fn(() => null);
    render(<Composer {...baseProps({ streaming: true, onRetract, onStop })} />);
    await userEvent.type(screen.getByRole("textbox"), "还在写");
    await userEvent.keyboard("{Escape}");
    expect(onRetract).toHaveBeenCalledTimes(1);
    expect(onStop).not.toHaveBeenCalled();
    // Nothing to put back, so the draft stays in the field.
    expect((screen.getByRole("textbox") as HTMLTextAreaElement).value).toBe("还在写");
  });

  it("puts what a retract hands back into an empty field", async () => {
    const onRetract = vi.fn(() => "排队话");
    render(<Composer {...baseProps({ streaming: true, onRetract })} />);
    const field = screen.getByRole("textbox");
    field.focus();
    await userEvent.keyboard("{Escape}");
    expect((field as HTMLTextAreaElement).value).toBe("排队话");
  });

  it("does not retract on Escape while idle", async () => {
    const onRetract = vi.fn(() => null);
    render(<Composer {...baseProps({ onRetract })} />);
    screen.getByRole("textbox").focus();
    await userEvent.keyboard("{Escape}");
    expect(onRetract).not.toHaveBeenCalled();
  });

  it("puts what a retract hands back into an empty field too", async () => {
    const onInput = vi.fn();
    const onRetract = vi.fn(() => "hello");
    render(<Composer {...baseProps({ streaming: true, onRetract, onInput })} />);
    const field = screen.getByRole("textbox");
    field.focus();
    await userEvent.keyboard("{Escape}");
    expect((field as HTMLTextAreaElement).value).toBe("hello");
    expect(onInput).toHaveBeenCalledWith("hello");
    expect((field as HTMLTextAreaElement).selectionStart).toBe("hello".length);
  });

  it("puts what a stop hands back from the ■ button too", async () => {
    const onStop = vi.fn(() => "hello");
    const onRetract = vi.fn(() => null);
    render(<Composer {...baseProps({ streaming: true, onStop, onRetract })} />);
    const stop = screen.getByRole("button", { name: strings.input.stop });
    expect(stop.getAttribute("title")).toBe(strings.input.stopTitle);
    await userEvent.click(stop);
    expect(onStop).toHaveBeenCalledTimes(1);
    expect(onRetract).not.toHaveBeenCalled();
    expect((screen.getByRole("textbox") as HTMLTextAreaElement).value).toBe("hello");
  });

  it("puts a withdrawn message in front of a draft the field already has", async () => {
    const onInput = vi.fn();
    const onRetract = vi.fn(() => "B");
    render(<Composer {...baseProps({ streaming: true, onRetract, onInput })} />);
    const field = screen.getByRole("textbox") as HTMLTextAreaElement;
    await userEvent.type(field, "新写的");
    await userEvent.keyboard("{Escape}");
    expect(onRetract).toHaveBeenCalledTimes(1);
    // The withdrawn message was already removed from the transcript, so dropping
    // it would lose it: it goes in front of the draft instead.
    expect(field.value).toBe("B\n新写的");
    expect(onInput).toHaveBeenLastCalledWith("B\n新写的");
    // The caret moves once React has committed the value (next animation frame).
    await waitFor(() => expect(field.selectionStart).toBe("B".length));
  });

  it("puts words handed back by core in front of the draft, once", async () => {
    const onInput = vi.fn();
    const onRestoreDraftTaken = vi.fn();
    const { rerender } = render(<Composer {...baseProps({ restoreDraft: null, onRestoreDraftTaken })} />);
    const field = screen.getByRole("textbox") as HTMLTextAreaElement;
    await userEvent.type(field, "草稿");
    expect(onRestoreDraftTaken).not.toHaveBeenCalled();
    rerender(<Composer {...baseProps({ restoreDraft: "原话", onInput, onRestoreDraftTaken })} />);
    await waitFor(() => expect(field.value).toBe("原话\n草稿"));
    expect(onInput).toHaveBeenLastCalledWith("原话\n草稿");
    expect(onRestoreDraftTaken).toHaveBeenCalledTimes(1);
    // Core clears the value after taking it: a re-render must not put it in again.
    rerender(<Composer {...baseProps({ restoreDraft: null, onInput, onRestoreDraftTaken })} />);
    expect(field.value).toBe("原话\n草稿");
    expect(onRestoreDraftTaken).toHaveBeenCalledTimes(1);
  });

  it("let Escape close the / menu instead of stopping", async () => {
    const onStop = vi.fn();
    const onRetract = vi.fn(() => null);
    const onCloseCommands = vi.fn();
    render(<Composer {...baseProps({ streaming: true, onStop, onRetract, commandsOpen: true, onCloseCommands })} />);
    screen.getByRole("textbox").focus();
    await userEvent.keyboard("{Escape}");
    expect(onCloseCommands).toHaveBeenCalledTimes(1);
    expect(onStop).not.toHaveBeenCalled();
    expect(onRetract).not.toHaveBeenCalled();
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

  it("marks the selected / row with the shared menu item class", () => {
    render(
      <Composer
        {...baseProps({
          commandsOpen: true,
          commands: [MAKE_CARDS],
          commandGroups: [{ group: "上课", commands: [MAKE_CARDS] }],
          selectedCommand: 0,
        })}
      />,
    );
    const row = screen.getByRole("option");
    expect(row.classList.contains("bear-menu-item")).toBe(true);
    expect(row.getAttribute("data-selected")).toBe("true");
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

  it("has no style radios and no Enter hint over the field", () => {
    render(<Composer {...baseProps()} />);
    for (const label of ["默认", "大白话", "细讲", "深度"]) {
      expect(screen.queryByRole("radio", { name: label })).toBeNull();
    }
    // A tooltip on the field would cover the words being typed (composer-1207).
    expect(screen.getByRole("textbox").hasAttribute("title")).toBe(false);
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

  it("puts lesson chips before the send button in the button row", () => {
    const run = vi.fn();
    const { container } = render(
      <Composer {...baseProps({ lessonActions: [{ label: "总结", hint: "总结这一节", run, options: [] }] })} />,
    );
    const bar = container.querySelector(".bear-cbar");
    expect(bar).not.toBeNull();
    const chip = screen.getByRole("button", { name: "总结" });
    const send = screen.getByRole("button", { name: strings.input.send });
    expect(bar?.contains(chip)).toBe(true);
    expect(bar?.contains(send)).toBe(true);
    expect(chip.compareDocumentPosition(send) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("gives the field the whole first row and puts the buttons on a second one", () => {
    const { container } = render(<Composer {...baseProps()} />);
    const card = container.querySelector(".bear-ccard");
    const children = [...(card?.children ?? [])].map((child) => child.tagName.toLowerCase());
    expect(children).toEqual(["textarea", "div"]);
    expect(card?.querySelector("textarea")?.className).toBe("bear-cinput");
    expect(card?.querySelector("div")?.className).toBe("bear-cbar");
  });

  it("keeps ＋, the lesson chips, the model chip and 发送 in that order on the button row", () => {
    const run = vi.fn();
    const { container } = render(
      <ComposerModelContext.Provider value={{ models: SAMPLE_MODELS, current: SAMPLE_MODELS[0] ?? null, onSelect: vi.fn(), menuRequest: 0, requestMenu: vi.fn() }}>
        <Composer {...baseProps({ lessonActions: [{ label: "总结", hint: "总结这一节", run, options: [] }] })} />
      </ComposerModelContext.Provider>,
    );
    const bar = container.querySelector(".bear-cbar");
    const ordered = [
      screen.getByRole("button", { name: composerStrings.commands }),
      screen.getByRole("button", { name: "总结" }),
      screen.getByRole("button", { name: SAMPLE_MODELS[0]!.name }),
      screen.getByRole("button", { name: strings.input.send }),
    ];
    for (const control of ordered) expect(bar?.contains(control)).toBe(true);
    for (let i = 1; i < ordered.length; i += 1) {
      const before = ordered[i - 1];
      const after = ordered[i];
      if (before === undefined || after === undefined) throw new Error("missing control");
      expect(before.compareDocumentPosition(after) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    }
  });

  it("leaves the field without a title, so a hover never covers what is being typed", () => {
    render(<Composer {...baseProps()} />);
    expect(screen.getByRole("textbox").hasAttribute("title")).toBe(false);
  });

  it("marks 接着学 as the link-coloured chip and leaves 制卡 plain", () => {
    const run = vi.fn();
    render(
      <Composer
        {...baseProps({
          lessonActions: [
            { label: compactStrings.ahead("D6"), hint: compactStrings.aheadHint, run, options: [] },
            { label: "制卡", hint: "起草卡片", run, options: [] },
          ],
        })}
      />,
    );
    expect(screen.getByRole("button", { name: compactStrings.ahead("D6") }).className).toContain("is-go");
    expect(screen.getByRole("button", { name: "制卡" }).className).not.toContain("is-go");
  });

  it("接着学先去画布讲下一节，不在对话里发消息", async () => {
    const run = vi.fn();
    const study = vi.fn(() => true);
    const route = {
      pending: null,
      consume: vi.fn(),
      study,
      openCanvas: vi.fn(() => true),
      routeOf: vi.fn(),
      labelOf: vi.fn(),
    } as unknown as StudyRouteView;
    render(
      <StudyRouteContext.Provider value={route}>
        <Composer
          {...baseProps({
            lessonActions: [
              {
                label: compactStrings.ahead("D6"),
                hint: compactStrings.aheadHint,
                run,
                options: [],
                ahead: { slug: "ctm", id: "D6" },
              },
            ],
          })}
        />
      </StudyRouteContext.Provider>,
    );
    await userEvent.click(screen.getByRole("button", { name: compactStrings.ahead("D6") }));
    expect(study).toHaveBeenCalledWith("ctm", "D6");
    expect(run).not.toHaveBeenCalled();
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
      <ComposerModelContext.Provider value={{ models: SAMPLE_MODELS, current: SAMPLE_MODELS[0] ?? null, onSelect, menuRequest: 0, requestMenu: vi.fn() }}>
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

  it("draws 下课 as a main button and a separate ▾ menu button", () => {
    const run = vi.fn();
    render(
      <Composer
        {...baseProps({
          lessonActions: [
            {
              label: endStrings.end,
              hint: endStrings.endHint,
              run,
              options: [{ label: endStrings.onlySummary, run: vi.fn() }],
            },
          ],
        })}
      />,
    );
    const main = screen.getByRole("button", { name: endStrings.end });
    const more = screen.getByRole("button", { name: endStrings.more(endStrings.end) });
    expect(main.className).toContain("bear-clesson");
    expect(main.className).toContain("is-main");
    expect(more.className).toContain("bear-clesson");
    expect(more.className).toContain("is-more");
    expect(main.getAttribute("title")).toBe(endStrings.endHint);
    expect(more.getAttribute("title")).toBe(endStrings.endHint);
    const split = main.parentElement;
    expect(split?.className).toContain("bear-csplit");
    expect(split?.className).toContain("bear-chip-group");
    expect(more.parentElement).toBe(split);
    expect(main.compareDocumentPosition(more) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("ends the lesson from the 下课 main button without opening the menu", async () => {
    const run = vi.fn();
    const onlySummary = vi.fn();
    render(
      <Composer
        {...baseProps({
          lessonActions: [
            { label: endStrings.end, hint: endStrings.endHint, run, options: [{ label: endStrings.onlySummary, run: onlySummary }] },
          ],
        })}
      />,
    );
    await userEvent.click(screen.getByRole("button", { name: endStrings.end }));
    expect(run).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("menuitem", { name: endStrings.onlySummary })).toBeNull();
    expect(onlySummary).not.toHaveBeenCalled();
  });

  it("opens the option menu from ▾ and runs the picked option", async () => {
    const run = vi.fn();
    const onlySummary = vi.fn();
    render(
      <Composer
        {...baseProps({
          lessonActions: [
            { label: endStrings.end, hint: endStrings.endHint, run, options: [{ label: endStrings.onlySummary, run: onlySummary }] },
          ],
        })}
      />,
    );
    const more = screen.getByRole("button", { name: endStrings.more(endStrings.end) });
    await userEvent.click(more);
    const item = await screen.findByRole("menuitem", { name: endStrings.onlySummary });
    expect(run).not.toHaveBeenCalled();
    await userEvent.click(item);
    expect(onlySummary).toHaveBeenCalledTimes(1);
  });

  it("disables both halves of the 下课 split while 学根 answers", () => {
    const run = vi.fn();
    render(
      <Composer
        {...baseProps({
          streaming: true,
          lessonActions: [
            { label: endStrings.end, hint: endStrings.endHint, run, options: [{ label: endStrings.onlySummary, run: vi.fn() }] },
          ],
        })}
      />,
    );
    expect((screen.getByRole("button", { name: endStrings.end }) as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByRole("button", { name: endStrings.more(endStrings.end) }) as HTMLButtonElement).disabled).toBe(true);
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


describe("Bear composer 画布提示和下课卡按钮", () => {
  it("画布提示画在文字框上面，有画布时不显示下面的 queueHint", () => {
    publishNote("贴在第 3 节旁", false);
    const { container } = render(<Composer {...baseProps({ streaming: true })} />);
    openComposer(container);
    const note = container.querySelector(".bear-cnote");
    const field = container.querySelector("textarea");
    if (note === null || field === null) throw new Error("missing note or field");
    expect(note.textContent).toBe("贴在第 3 节旁");
    expect(note.compareDocumentPosition(field) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(container.querySelector(".bear-cstatus")).toBeNull();
  });

  it("没有画布时 queueHint 照旧显示在输入框下面", () => {
    const { container } = render(<Composer {...baseProps({ streaming: true })} />);
    expect(container.querySelector(".bear-cnote")).toBeNull();
    expect(container.querySelector(".bear-cstatus")?.textContent).toBe(strings.input.queueHint);
  });

  it("画布上有下课卡时，输入框里不画带 onEndCard 的撤销和接着学，制卡照常", () => {
    publishNote("贴在第 3 节旁", true);
    const run = vi.fn();
    const { container } = render(
      <Composer
        {...baseProps({
          lessonActions: [
            { label: compactStrings.ahead("D6"), hint: compactStrings.aheadHint, run, options: [], onEndCard: true },
            { label: endStrings.undo, hint: strings.lesson.undoCloseHint, run, options: [], onEndCard: true },
            { label: strings.lesson.cards, hint: strings.lesson.cardsHint, run, options: [] },
          ],
        })}
      />,
    );
    openComposer(container);
    expect(screen.queryByRole("button", { name: compactStrings.ahead("D6") })).toBeNull();
    expect(screen.queryByRole("button", { name: endStrings.undo })).toBeNull();
    expect(screen.getByRole("button", { name: strings.lesson.cards })).toBeTruthy();
  });

  it("画布上没有下课卡时，手动收课的撤销和接着学留在输入框里", () => {
    publishNote("贴在第 3 节旁", false);
    const run = vi.fn();
    const { container } = render(
      <Composer
        {...baseProps({
          lessonActions: [
            { label: compactStrings.ahead("D6"), hint: compactStrings.aheadHint, run, options: [], onEndCard: true },
            { label: strings.lesson.undoClose, hint: strings.lesson.undoCloseHint, run, options: [], onEndCard: true },
            { label: strings.lesson.cards, hint: strings.lesson.cardsHint, run, options: [] },
          ],
        })}
      />,
    );
    openComposer(container);
    expect(screen.getByRole("button", { name: compactStrings.ahead("D6") })).toBeTruthy();
    expect(screen.getByRole("button", { name: strings.lesson.undoClose })).toBeTruthy();
  });

  it("对话式没有画布提示时，带 onEndCard 的按钮照旧都在输入框里", () => {
    const run = vi.fn();
    render(
      <Composer
        {...baseProps({
          lessonActions: [
            { label: compactStrings.ahead("D6"), hint: compactStrings.aheadHint, run, options: [], onEndCard: true },
            { label: endStrings.undo, hint: strings.lesson.undoCloseHint, run, options: [], onEndCard: true },
          ],
        })}
      />,
    );
    expect(screen.getByRole("button", { name: compactStrings.ahead("D6") })).toBeTruthy();
    expect(screen.getByRole("button", { name: endStrings.undo })).toBeTruthy();
  });

  it("学根在回答时在输入框里按 Esc 停止回答，点开的目录还在；再按一次目录收回", async () => {
    const onRetract = vi.fn(() => null);
    function Scenario() {
      const [streaming, setStreaming] = useState(true);
      const [open, setOpen] = useState(true);
      return (
        <>
          <Composer
            {...baseProps({
              streaming,
              onRetract: () => {
                const result = onRetract();
                setStreaming(false);
                return result;
              },
            })}
          />
          <CanvasOutline
            nodes={[]}
            total={null}
            selected={null}
            focusN={null}
            onGo={vi.fn()}
            open={open}
            onToggle={vi.fn()}
            onClose={() => setOpen(false)}
          />
        </>
      );
    }
    const { container } = render(<Scenario />);
    expect(container.querySelector(".bear-canvas-outline")).not.toBeNull();
    screen.getByRole("textbox").focus();
    await userEvent.keyboard("{Escape}");
    expect(onRetract).toHaveBeenCalledTimes(1);
    expect(container.querySelector(".bear-canvas-outline")).not.toBeNull();
    await userEvent.keyboard("{Escape}");
    expect(container.querySelector(".bear-canvas-outline")).toBeNull();
  });
});

function lessonControl(options: Record<string, string>): LessonViewControl {
  return {
    prefs: readLessonViewPrefs(options),
    setView: vi.fn(),
    setLayout: vi.fn(),
    setEnabled: vi.fn(),
  };
}

function askThreadMessages(withAsk: boolean): ChatMessage[] {
  const card = {
    n: 1,
    title: "卡 1",
    covers: [],
    paragraphs: ["…"],
    terms: [],
  };
  const lesson: ChatMessage = {
    id: "a1",
    role: "assistant",
    markdown: "讲解",
    streaming: false,
    toolCalls: [{ toolCallId: "t1", toolName: "lesson_card", argsSummary: "", status: "success", card }],
  };
  if (!withAsk) return [lesson];
  const ask: ChatMessage = {
    id: "a2",
    role: "assistant",
    markdown: "",
    streaming: false,
    toolCalls: [
      {
        toolCallId: "t2",
        toolName: "ask_user",
        argsSummary: "",
        status: "success",
        ask: { question: "要收课写库吗？", options: [{ label: "全部写入" }, { label: "这次不写" }] },
      },
    ],
  };
  return [lesson, ask];
}

function renderWithMode(mode: Record<string, string>, messages: ChatMessage[], hint?: string) {
  return render(
    <LessonViewContext.Provider value={lessonControl(mode)}>
      <AskContext.Provider value={{ messages, answer: vi.fn(), send: vi.fn() }}>
        <Composer {...baseProps(hint === undefined ? {} : { placeholder: hint })} />
      </AskContext.Provider>
    </LessonViewContext.Provider>,
  );
}

describe("Composer placeholder 画布确认框", () => {
  it("画布模式并且有等回答的问题时用 askStrings.ownPlaceholder", () => {
    renderWithMode({}, askThreadMessages(true));
    expect(screen.getByRole("textbox").getAttribute("placeholder")).toBe(askStrings.ownPlaceholder);
  });

  it("对话式时不换占位字", () => {
    renderWithMode({ lessonView: "chat" }, askThreadMessages(true));
    expect(screen.getByRole("textbox").getAttribute("placeholder")).toBe(strings.input.placeholderShort);
  });

  it("画布模式但没有等回答的问题时不换占位字", () => {
    renderWithMode({}, askThreadMessages(false));
    expect(screen.getByRole("textbox").getAttribute("placeholder")).toBe(strings.input.placeholderShort);
  });

  it("原来传进来的占位字在没有等回答时保持原样", () => {
    renderWithMode({ lessonView: "chat" }, askThreadMessages(true), "问《小王子》…");
    expect(screen.getByRole("textbox").getAttribute("placeholder")).toBe("问《小王子》…");
  });
});
