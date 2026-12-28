import { useRef, type ReactElement } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ChatMessage } from "@shared/protocol.js";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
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
import type { CompactDialogView } from "../../core/course-compact/use-compact-preview.js";
import { conceptStrings } from "../../core/canvas/concept-strings.js";
import { CanvasOutline } from "./canvas-outline.js";
import { CanvasRelatedMenu } from "./canvas-related-menu.js";
import { CanvasSelectionBar } from "./canvas-selection-bar.js";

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

  it("typing on the canvas does not open it", () => {
    vi.stubGlobal("PointerEvent", TestPointerEvent);
    publishNote();
    const { container } = render(view({}));
    const canvas = canvasOf(container);
    canvas.focus();
    for (const init of [{ key: "a" }, { key: " " }, { key: "c", metaKey: true }, { key: "Backspace" }]) {
      fireEvent.keyDown(canvas, init);
      expect(container.querySelector(".bear-composer")?.hasAttribute("data-folded")).toBe(true);
    }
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

  it("收着输入框、焦点在 body 时按 Esc 撤回一次，原话回来后展开并显示原话", async () => {
    publishNote();
    const onRetract = vi.fn(() => null);
    const scene = render(view({ props: { streaming: true, onRetract } }));
    expect(scene.container.querySelector(".bear-composer")?.hasAttribute("data-folded")).toBe(true);
    act(() => (document.activeElement as HTMLElement | null)?.blur());
    expect(document.activeElement).toBe(document.body);
    fireEvent.keyDown(document.body, { key: "Escape" });
    expect(onRetract).toHaveBeenCalledTimes(1);
    scene.rerender(view({ props: { streaming: true, onRetract, restoreDraft: "原话" } }));
    await waitFor(() => expect(screen.getByRole("textbox")).toBeTruthy());
    expect(scene.container.querySelector(".bear-composer")?.hasAttribute("data-folded")).toBe(false);
    expect((screen.getByRole("textbox") as HTMLTextAreaElement).value).toBe("原话");
  });

  it("收着输入框、焦点在画布上时按 Esc 撤回一次，原话回来后展开并显示原话", async () => {
    publishNote();
    const onRetract = vi.fn(() => null);
    const scene = render(view({ props: { streaming: true, onRetract } }));
    const canvas = canvasOf(scene.container);
    canvas.focus();
    fireEvent.keyDown(canvas, { key: "Escape" });
    expect(onRetract).toHaveBeenCalledTimes(1);
    scene.rerender(view({ props: { streaming: true, onRetract, restoreDraft: "原话" } }));
    await waitFor(() => expect(screen.getByRole("textbox")).toBeTruthy());
    expect(scene.container.querySelector(".bear-composer")?.hasAttribute("data-folded")).toBe(false);
    expect((screen.getByRole("textbox") as HTMLTextAreaElement).value).toBe("原话");
  });

  it("展开输入框、焦点在画布上时按 Esc 撤回而不是只收起，有草稿时原话放在前面", async () => {
    publishNote();
    const onRetract = vi.fn(() => null);
    const scene = render(view({ props: { streaming: true, onRetract } }));
    fireEvent.click(scene.container.querySelector(".bear-fold-btn")!);
    const field = screen.getByRole("textbox") as HTMLTextAreaElement;
    fireEvent.change(field, { target: { value: "草稿" } });
    const canvas = canvasOf(scene.container);
    canvas.focus();
    fireEvent.keyDown(canvas, { key: "Escape" });
    expect(onRetract).toHaveBeenCalledTimes(1);
    expect(scene.container.querySelector(".bear-composer")?.hasAttribute("data-folded")).toBe(false);
    scene.rerender(view({ props: { streaming: true, onRetract, restoreDraft: "原话" } }));
    await waitFor(() => expect(field.value).toBe("原话\n草稿"));
    expect(onRetract).toHaveBeenCalledTimes(1);
  });

  it("文字框里按 Esc 仍然只撤回一次", () => {
    publishNote();
    const onRetract = vi.fn(() => null);
    const scene = render(view({ props: { streaming: true, onRetract } }));
    fireEvent.click(scene.container.querySelector(".bear-fold-btn")!);
    const field = screen.getByRole("textbox");
    field.focus();
    fireEvent.keyDown(field, { key: "Escape" });
    expect(onRetract).toHaveBeenCalledTimes(1);
    expect(scene.container.querySelector(".bear-composer")?.hasAttribute("data-folded")).toBe(true);
  });

  it("开着对话框时第一下 Esc 先关对话框，第二下才撤回", async () => {
    publishNote();
    const onRetract = vi.fn(() => null);
    const onCancel = vi.fn();
    const dialog: CompactDialogView = {
      sections: [],
      nothing: true,
      pending: false,
      error: null,
      onKeepDates: vi.fn(),
      onConfirm: vi.fn(),
      onCancel,
    };
    const scene = render(view({ props: { streaming: true, onRetract, compactDialog: dialog } }));
    await userEvent.keyboard("{Escape}");
    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(onRetract).not.toHaveBeenCalled();
    scene.rerender(view({ props: { streaming: true, onRetract } }));
    fireEvent.keyDown(window, { key: "Escape" });
    expect(onRetract).toHaveBeenCalledTimes(1);
  });

  it("开着菜单时第一下 Esc 先关菜单，第二下才撤回", () => {
    publishNote();
    const onRetract = vi.fn(() => null);
    render(
      <>
        {view({ props: { streaming: true, onRetract } })}
        <CanvasRelatedMenu items={[{ id: "b", title: "乙概念" }]} onGo={vi.fn()} />
      </>,
    );
    fireEvent.click(screen.getByRole("button", { name: conceptStrings.related(1) }));
    const item = screen.getByRole("menuitem", { name: "乙概念" });
    item.focus();
    fireEvent.keyDown(item, { key: "Escape" });
    expect(screen.queryByRole("menu")).toBeNull();
    expect(onRetract).not.toHaveBeenCalled();
    fireEvent.keyDown(window, { key: "Escape" });
    expect(onRetract).toHaveBeenCalledTimes(1);
  });

  it("开着选中文字浮条时第一下 Esc 先关浮条，第二下才撤回", () => {
    publishNote();
    const onRetract = vi.fn(() => null);
    function SelectionScene() {
      const viewportRef = useRef<HTMLDivElement | null>(null);
      return (
        <div className="bear-column">
          <div className="bear-canvas" ref={viewportRef} tabIndex={-1}>
            <div data-node-slot="card:1">
              <div className="bear-node" data-kind="card">
                <div className="bear-lesson-p">
                  <p>第一句讲清楚。</p>
                </div>
              </div>
            </div>
          </div>
          <Composer {...baseProps({ streaming: true, onRetract })} />
          <CanvasSelectionBar viewportRef={viewportRef} onAsk={vi.fn()} onNote={vi.fn()} />
        </div>
      );
    }
    const original = Object.getOwnPropertyDescriptor(Range.prototype, "getBoundingClientRect");
    Object.defineProperty(Range.prototype, "getBoundingClientRect", {
      configurable: true,
      value: () => ({
        left: 120,
        top: 80,
        right: 180,
        bottom: 100,
        width: 60,
        height: 20,
        x: 120,
        y: 80,
        toJSON: () => ({}),
      }),
    });
    try {
      const { container } = render(<SelectionScene />);
      const paragraph = container.querySelector(".bear-lesson-p p")!;
      const range = document.createRange();
      range.setStart(paragraph.firstChild!, 0);
      range.setEnd(paragraph.firstChild!, 2);
      const selection = window.getSelection()!;
      selection.removeAllRanges();
      selection.addRange(range);
      act(() => {
        document.dispatchEvent(new Event("selectionchange"));
      });
      expect(container.querySelector(".bear-canvas-sel-float")).not.toBeNull();
      fireEvent.keyDown(document, { key: "Escape" });
      expect(container.querySelector(".bear-canvas-sel-float")).toBeNull();
      expect(onRetract).not.toHaveBeenCalled();
      fireEvent.keyDown(window, { key: "Escape" });
      expect(onRetract).toHaveBeenCalledTimes(1);
    } finally {
      if (original === undefined) delete (Range.prototype as Partial<Range>).getBoundingClientRect;
      else Object.defineProperty(Range.prototype, "getBoundingClientRect", original);
    }
  });

  it("焦点在别的输入框、输入法组合中、keyCode 229 或按住不放时不撤回", () => {
    publishNote();
    const onRetract = vi.fn(() => null);
    const scene = render(view({ props: { streaming: true, onRetract }, note: true }));
    const other = screen.getByTestId("note");
    other.focus();
    fireEvent.keyDown(other, { key: "Escape" });
    const canvas = canvasOf(scene.container);
    canvas.focus();
    fireEvent.keyDown(canvas, { key: "Escape", isComposing: true });
    fireEvent.keyDown(canvas, { key: "Escape", keyCode: 229 });
    fireEvent.keyDown(canvas, { key: "Escape", repeat: true });
    expect(onRetract).not.toHaveBeenCalled();
    fireEvent.keyDown(canvas, { key: "Escape" });
    expect(onRetract).toHaveBeenCalledTimes(1);
  });

  it("没在回答时按 Esc 不撤回，原来的收起照旧", () => {
    publishNote();
    const onRetract = vi.fn(() => null);
    const scene = render(view({ props: { streaming: false, onRetract } }));
    fireEvent.click(screen.getByRole("button", { name: composerStrings.ask }));
    expect(scene.container.querySelector(".bear-composer")?.hasAttribute("data-folded")).toBe(false);
    const canvas = canvasOf(scene.container);
    canvas.focus();
    fireEvent.keyDown(canvas, { key: "Escape" });
    expect(onRetract).not.toHaveBeenCalled();
    expect(scene.container.querySelector(".bear-composer")?.hasAttribute("data-folded")).toBe(true);
  });

  it("对话式里焦点不在输入框时按 Esc 不撤回", () => {
    const onRetract = vi.fn(() => null);
    const scene = render(view({ props: { streaming: true, onRetract } }));
    const canvas = canvasOf(scene.container);
    canvas.focus();
    fireEvent.keyDown(canvas, { key: "Escape" });
    expect(onRetract).not.toHaveBeenCalled();
  });

  it("目录开着时按 Esc 撤回，目录还在", () => {
    publishNote();
    const onRetract = vi.fn(() => null);
    const onClose = vi.fn();
    const { container } = render(
      <>
        {view({ props: { streaming: true, onRetract } })}
        <CanvasOutline
          nodes={[]}
          total={null}
          selected={null}
          focusN={null}
          onGo={vi.fn()}
          open
          onToggle={vi.fn()}
          onClose={onClose}
        />
      </>,
    );
    expect(container.querySelector(".bear-canvas-outline")).not.toBeNull();
    const canvas = canvasOf(container);
    canvas.focus();
    fireEvent.keyDown(canvas, { key: "Escape" });
    expect(onRetract).toHaveBeenCalledTimes(1);
    expect(container.querySelector(".bear-canvas-outline")).not.toBeNull();
    expect(onClose).not.toHaveBeenCalled();
  });
});
