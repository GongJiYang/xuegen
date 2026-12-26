import type { ReactElement } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ChatMessage } from "@shared/protocol.js";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ComposerProps } from "../contract.js";
import { AskContext } from "../../core/chat/ask-context.js";
import { composerStrings } from "../../core/chat/composer-strings.js";
import { strings } from "../../core/strings.js";
import { clearComposerNote, publishComposerNote, type ComposerNote } from "../../core/lesson-canvas/composer-note.js";
import { SAMPLE_MODELS } from "../../test-fixtures/samples.js";
import { Composer } from "./composer.js";
import { ComposerModelContext } from "./composer-model.js";
import { Composer as BareComposer } from "../bare/messages.js";
import { Composer as ChicagoComposer } from "../chicago/composer.js";

class TestPointerEvent extends MouseEvent {
  readonly pointerId: number;
  constructor(type: string, init: PointerEventInit = {}) {
    super(type, init);
    this.pointerId = init.pointerId ?? 0;
  }
}

let activeNote: ComposerNote | null = null;

function publishNote(hint = "贴在第 3 节旁", endCard = false): void {
  activeNote = publishComposerNote(hint, endCard);
}

afterEach(() => {
  cleanup();
  if (activeNote !== null) {
    act(() => {
      clearComposerNote(activeNote!);
    });
    activeNote = null;
  }
  vi.unstubAllGlobals();
});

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

function askMessage(): ChatMessage {
  return {
    id: "a-ask",
    role: "assistant",
    markdown: "",
    streaming: false,
    toolCalls: [
      {
        toolCallId: "ask-1",
        toolName: "ask_user",
        argsSummary: "",
        status: "success",
        ask: { question: "要收课写库吗？", options: [{ label: "写入" }, { label: "不写" }] },
      },
    ],
  };
}

function view({
  props = {},
  sessionId = "s1",
  messages = [],
  extras = false,
  note = false,
}: {
  props?: Partial<ComposerProps>;
  sessionId?: string | null;
  messages?: ChatMessage[];
  extras?: boolean;
  note?: boolean;
}): ReactElement {
  return (
    <div className="bear-column">
      <div className="bear-canvas" tabIndex={-1}>
        <div className="bear-canvas-world" style={{ transform: "translate(12px, 34px) scale(1)" }} />
        {note && <textarea data-testid="note" />}
        <div className="bear-canvas-outline">
          <button type="button">目录</button>
        </div>
        {extras && (
          <>
            <div role="dialog">
              <button type="button">弹框</button>
            </div>
            <div role="menu">
              <button type="button" role="menuitem">
                菜单
              </button>
            </div>
          </>
        )}
      </div>
      <AskContext.Provider value={{ messages, answer: vi.fn(), send: vi.fn(), sessionId }}>
        <ComposerModelContext.Provider
          value={{ models: SAMPLE_MODELS, current: SAMPLE_MODELS[0] ?? null, onSelect: vi.fn() }}
        >
          <Composer {...baseProps(props)} />
        </ComposerModelContext.Provider>
      </AskContext.Provider>
    </div>
  );
}

function canvasOf(container: HTMLElement): HTMLElement {
  const canvas = container.querySelector<HTMLElement>(".bear-canvas");
  if (canvas === null) throw new Error("no canvas");
  return canvas;
}

function clickCanvas(canvas: HTMLElement): void {
  fireEvent.pointerDown(canvas, { button: 0, pointerId: 1, clientX: 10, clientY: 10 });
  fireEvent.pointerUp(canvas, { pointerId: 1, clientX: 10, clientY: 10 });
}

describe("Bear composer folding in lesson canvas", () => {
  it("opens folded with only 问学根, no field or model name; chat stays unchanged", () => {
    publishNote();
    const folded = render(view({}));
    const root = folded.container.querySelector(".bear-composer");
    expect(root?.hasAttribute("data-folded")).toBe(true);
    expect(screen.queryByRole("textbox")).toBeNull();
    expect(screen.queryByText(SAMPLE_MODELS[0]!.name)).toBeNull();
    const button = screen.getByRole("button", { name: composerStrings.ask });
    expect(button.getAttribute("title")).toBe(composerStrings.foldTitle);
    folded.unmount();
    if (activeNote !== null) {
      act(() => {
        clearComposerNote(activeNote!);
      });
      activeNote = null;
    }

    const plain = render(
      <AskContext.Provider value={{ messages: [], answer: vi.fn(), send: vi.fn() }}>
        <ComposerModelContext.Provider
          value={{ models: SAMPLE_MODELS, current: SAMPLE_MODELS[0] ?? null, onSelect: vi.fn() }}
        >
          <Composer {...baseProps()} />
        </ComposerModelContext.Provider>
      </AskContext.Provider>,
    );
    expect(plain.container.querySelector(".bear-composer")?.hasAttribute("data-folded")).toBe(false);
    expect(screen.getByRole("textbox")).toBeTruthy();
    expect(screen.getByRole("button", { name: SAMPLE_MODELS[0]!.name })).toBeTruthy();
  });

  it("opens with the small button or ⌘J and puts the caret in the field; ⌘J folds again", () => {
    publishNote();
    const { container } = render(view({}));
    fireEvent.click(screen.getByRole("button", { name: composerStrings.ask }));
    const field = screen.getByRole("textbox");
    expect(document.activeElement).toBe(field);
    expect(container.querySelector(".bear-composer")?.hasAttribute("data-folded")).toBe(false);

    fireEvent.keyDown(window, { key: "j", metaKey: true });
    expect(container.querySelector(".bear-composer")?.hasAttribute("data-folded")).toBe(true);
    expect(screen.queryByRole("textbox")).toBeNull();

    fireEvent.keyDown(window, { key: "j", metaKey: true });
    expect(screen.getByRole("textbox")).toBe(document.activeElement);
  });

  it("direct typing expands synchronously and focuses without preventing the key; spaces, shortcuts, arrows and backspace do not expand", () => {
    vi.stubGlobal("PointerEvent", TestPointerEvent);
    publishNote();
    const first = render(view({}));
    const canvas = canvasOf(first.container);
    canvas.focus();
    const event = new KeyboardEvent("keydown", { key: "a", bubbles: true, cancelable: true });
    act(() => {
      canvas.dispatchEvent(event);
    });
    expect(event.defaultPrevented).toBe(false);
    const field = screen.getByRole("textbox");
    expect(document.activeElement).toBe(field);
    expect(first.container.querySelector(".bear-composer")?.hasAttribute("data-folded")).toBe(false);
    first.unmount();

    for (const init of [
      { key: " " },
      { key: "c", metaKey: true },
      { key: "ArrowLeft" },
      { key: "Backspace" },
    ]) {
      const scene = render(view({}));
      const target = canvasOf(scene.container);
      target.focus();
      fireEvent.keyDown(target, init);
      expect(scene.container.querySelector(".bear-composer")?.hasAttribute("data-folded")).toBe(true);
      scene.unmount();
    }

    const noteScene = render(view({ note: true }));
    const note = screen.getByTestId("note");
    note.focus();
    fireEvent.keyDown(note, { key: "a" });
    expect(noteScene.container.querySelector(".bear-composer")?.hasAttribute("data-folded")).toBe(true);
    noteScene.unmount();

    const outlineScene = render(view({}));
    const outlineButton = outlineScene.container.querySelector<HTMLButtonElement>(".bear-canvas-outline button")!;
    outlineButton.focus();
    fireEvent.keyDown(outlineButton, { key: "a" });
    expect(outlineScene.container.querySelector(".bear-composer")?.hasAttribute("data-folded")).toBe(true);
    outlineScene.unmount();

    const dialogScene = render(view({ extras: true }));
    const dialogButton = screen.getByRole("button", { name: "弹框" });
    dialogButton.focus();
    fireEvent.keyDown(dialogButton, { key: "a" });
    expect(dialogScene.container.querySelector(".bear-composer")?.hasAttribute("data-folded")).toBe(true);
    dialogScene.unmount();

    const menuScene = render(view({ extras: true }));
    const menuItem = screen.getByRole("menuitem", { name: "菜单" });
    menuItem.focus();
    fireEvent.keyDown(menuItem, { key: "a" });
    expect(menuScene.container.querySelector(".bear-composer")?.hasAttribute("data-folded")).toBe(true);
  });

  it("folds after send; while answering it says 回答中 and stops with the same action, restoring returned words", async () => {
    publishNote();
    const onSend = vi.fn();
    const first = render(view({ props: { onSend } }));
    fireEvent.click(screen.getByRole("button", { name: composerStrings.ask }));
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "问题" } });
    fireEvent.keyDown(screen.getByRole("textbox"), { key: "Enter" });
    expect(onSend).toHaveBeenCalledWith("问题");
    expect(first.container.querySelector(".bear-composer")?.hasAttribute("data-folded")).toBe(true);
    first.unmount();

    const onStop = vi.fn(() => "排队的话");
    const second = render(view({ props: { streaming: true, onStop } }));
    const busy = screen.getByRole("button", { name: composerStrings.answering });
    expect(busy.getAttribute("title")).toBe(composerStrings.foldTitle);
    const stop = screen.getByRole("button", { name: strings.input.stop });
    fireEvent.click(stop);
    expect(onStop).toHaveBeenCalledTimes(1);
    await waitFor(() =>
      expect((screen.getByRole("textbox") as HTMLTextAreaElement).value).toBe("排队的话"),
    );
    expect(second.container.querySelector(".bear-composer")?.hasAttribute("data-folded")).toBe(false);
  });

  it("does not fold while text is present; once cleared, a canvas click folds", () => {
    vi.stubGlobal("PointerEvent", TestPointerEvent);
    publishNote();
    const { container } = render(view({}));
    fireEvent.click(screen.getByRole("button", { name: composerStrings.ask }));
    const field = screen.getByRole("textbox") as HTMLTextAreaElement;
    fireEvent.change(field, { target: { value: "abc" } });
    const canvas = canvasOf(container);
    clickCanvas(canvas);
    expect(container.querySelector(".bear-composer")?.hasAttribute("data-folded")).toBe(false);
    expect(field.value).toBe("abc");
    fireEvent.keyDown(window, { key: "Escape" });
    expect(container.querySelector(".bear-composer")?.hasAttribute("data-folded")).toBe(false);
    expect(field.value).toBe("abc");
    fireEvent.keyDown(window, { key: "j", metaKey: true });
    expect(container.querySelector(".bear-composer")?.hasAttribute("data-folded")).toBe(false);
    expect(field.value).toBe("abc");
    fireEvent.change(field, { target: { value: "" } });
    clickCanvas(canvas);
    expect(container.querySelector(".bear-composer")?.hasAttribute("data-folded")).toBe(true);
  });

  it("dragging the canvas does not fold; a click folds", () => {
    vi.stubGlobal("PointerEvent", TestPointerEvent);
    publishNote();
    const { container } = render(view({}));
    fireEvent.click(screen.getByRole("button", { name: composerStrings.ask }));
    const canvas = canvasOf(container);
    fireEvent.pointerDown(canvas, { button: 0, pointerId: 2, clientX: 10, clientY: 10 });
    fireEvent.pointerMove(canvas, { pointerId: 2, clientX: 80, clientY: 40 });
    fireEvent.pointerUp(canvas, { pointerId: 2, clientX: 80, clientY: 40 });
    expect(container.querySelector(".bear-composer")?.hasAttribute("data-folded")).toBe(false);
    clickCanvas(canvas);
    expect(container.querySelector(".bear-composer")?.hasAttribute("data-folded")).toBe(true);
  });

  it("waiting ask opens it without 收起 and folds after the answer; text keeps it open", () => {
    publishNote();
    const waiting = [askMessage()];
    const answered: ChatMessage[] = [
      ...waiting,
      { id: "u-answer", role: "user", markdown: "写入", streaming: false, toolCalls: [] },
    ];
    const scene = render(view({ messages: [] }));
    expect(scene.container.querySelector(".bear-composer")?.hasAttribute("data-folded")).toBe(true);
    scene.rerender(view({ messages: waiting }));
    expect(scene.container.querySelector(".bear-composer")?.hasAttribute("data-folded")).toBe(false);
    expect(screen.queryByRole("button", { name: composerStrings.collapse })).toBeNull();
    scene.rerender(view({ messages: answered }));
    expect(scene.container.querySelector(".bear-composer")?.hasAttribute("data-folded")).toBe(true);
    scene.unmount();

    const typed = render(view({ messages: waiting }));
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "我的回答" } });
    typed.rerender(view({ messages: answered }));
    expect(typed.container.querySelector(".bear-composer")?.hasAttribute("data-folded")).toBe(false);
    expect((screen.getByRole("textbox") as HTMLTextAreaElement).value).toBe("我的回答");
  });

  it("shows the lesson error by opening the composer", () => {
    publishNote();
    const scene = render(view({}));
    expect(scene.container.querySelector(".bear-composer")?.hasAttribute("data-folded")).toBe(true);
    scene.rerender(view({ props: { lessonError: "没写成" } }));
    expect(scene.container.querySelector(".bear-composer")?.hasAttribute("data-folded")).toBe(false);
    expect(screen.getByRole("alert").textContent).toContain("没写成");
  });

  it("folds when the lesson session changes", () => {
    publishNote();
    const scene = render(view({ sessionId: "s1" }));
    fireEvent.click(screen.getByRole("button", { name: composerStrings.ask }));
    expect(scene.container.querySelector(".bear-composer")?.hasAttribute("data-folded")).toBe(false);
    scene.rerender(view({ sessionId: "s2" }));
    expect(scene.container.querySelector(".bear-composer")?.hasAttribute("data-folded")).toBe(true);
  });

  it("keeps the canvas transform unchanged when folding and opening", () => {
    publishNote();
    const { container } = render(view({}));
    const world = container.querySelector<HTMLElement>(".bear-canvas-world")!;
    const before = world.style.transform;
    fireEvent.click(screen.getByRole("button", { name: composerStrings.ask }));
    expect(world.style.transform).toBe(before);
    fireEvent.keyDown(window, { key: "j", metaKey: true });
    expect(world.style.transform).toBe(before);
  });

  it("shows 收起 on the note line when expanded and hides it with text or a waiting ask", () => {
    publishNote();
    const { container } = render(view({}));
    fireEvent.click(screen.getByRole("button", { name: composerStrings.ask }));
    const collapse = screen.getByRole("button", { name: composerStrings.collapse });
    expect(collapse.getAttribute("title")).toBe(composerStrings.foldTitle);
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "abc" } });
    expect(screen.queryByRole("button", { name: composerStrings.collapse })).toBeNull();
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "" } });
    expect(screen.getByRole("button", { name: composerStrings.collapse })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: composerStrings.collapse }));
    expect(container.querySelector(".bear-composer")?.hasAttribute("data-folded")).toBe(true);
  });

  it("leaves bare and chicago composers unchanged", () => {
    publishNote();
    const bare = render(<BareComposer {...baseProps()} />);
    expect(screen.getByRole("textbox")).toBeTruthy();
    expect(bare.container.querySelector("[data-folded]")).toBeNull();
    bare.unmount();

    const chicago = render(<ChicagoComposer {...baseProps()} />);
    expect(screen.getByRole("textbox")).toBeTruthy();
    expect(chicago.container.querySelector("[data-folded]")).toBeNull();
  });
});
