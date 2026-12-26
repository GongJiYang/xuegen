import type { ReactElement } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { canvasStrings } from "../../core/canvas/strings.js";
import { CanvasAskBox } from "./canvas-ask-box.js";

class TestPointerEvent extends MouseEvent {
  readonly pointerId: number;
  constructor(type: string, init: PointerEventInit = {}) {
    super(type, init);
    this.pointerId = init.pointerId ?? 0;
  }
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function view({
  focusRequest = 0,
  context = { kind: "all" as const },
  onHeight,
  onSend = vi.fn(),
  onFind = vi.fn(),
}: {
  focusRequest?: number;
  context?: { kind: "all" } | { kind: "node"; title: string } | { kind: "quote"; quote: string };
  onHeight?: (height: number) => void;
  onSend?: (question: string, quote: string | null) => void;
  onFind?: (text: string) => void;
} = {}): ReactElement {
  return (
    <div className="bear-canvas">
      <div className="bear-node">
        <p>卡片文字</p>
      </div>
      <CanvasAskBox
        canvasId="a"
        context={context}
        onClearContext={vi.fn()}
        onSend={onSend}
        onFind={onFind}
        focusRequest={focusRequest}
        onHeight={onHeight}
      />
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

describe("CanvasAskBox folding", () => {
  it("starts folded with only 问学根 and reports zero height", () => {
    const onHeight = vi.fn();
    const { container } = render(view({ onHeight }));
    const box = container.querySelector(".bear-canvas-ask");
    expect(box?.hasAttribute("data-folded")).toBe(true);
    expect(screen.queryByPlaceholderText(canvasStrings.askPlaceholder)).toBeNull();
    const button = screen.getByRole("button", { name: canvasStrings.askXuegen });
    expect(button.getAttribute("title")).toBe(canvasStrings.foldTitle);
    expect(onHeight).toHaveBeenLastCalledWith(0);
  });

  it("expands by button or ⌘J with focus, folds by ⌘J or Esc when empty, and reports real height while open", () => {
    vi.stubGlobal("PointerEvent", TestPointerEvent);
    vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockReturnValue(80);
    const onHeight = vi.fn();
    const { container } = render(view({ onHeight }));
    fireEvent.click(screen.getByRole("button", { name: canvasStrings.askXuegen }));
    const area = screen.getByPlaceholderText(canvasStrings.askPlaceholder);
    expect(document.activeElement).toBe(area);
    expect(onHeight).toHaveBeenLastCalledWith(80);
    expect(screen.queryByRole("button", { name: canvasStrings.askCollapse })).toBeTruthy();

    fireEvent.keyDown(window, { key: "j", metaKey: true });
    expect(container.querySelector(".bear-canvas-ask")?.hasAttribute("data-folded")).toBe(true);
    expect(onHeight).toHaveBeenLastCalledWith(0);

    fireEvent.keyDown(window, { key: "j", metaKey: true });
    expect(screen.getByPlaceholderText(canvasStrings.askPlaceholder)).toBe(document.activeElement);
    fireEvent.keyDown(window, { key: "Escape" });
    expect(container.querySelector(".bear-canvas-ask")?.hasAttribute("data-folded")).toBe(true);
  });

  it("direct typing opens and focuses without preventing the key; space, shortcut, arrow and backspace do not", () => {
    vi.stubGlobal("PointerEvent", TestPointerEvent);
    const first = render(view());
    const canvas = canvasOf(first.container);
    canvas.focus();
    const event = new KeyboardEvent("keydown", { key: "a", bubbles: true, cancelable: true });
    act(() => {
      canvas.dispatchEvent(event);
    });
    expect(event.defaultPrevented).toBe(false);
    expect(screen.getByPlaceholderText(canvasStrings.askPlaceholder)).toBe(document.activeElement);
    first.unmount();

    for (const init of [{ key: " " }, { key: "c", metaKey: true }, { key: "ArrowLeft" }, { key: "Backspace" }]) {
      const scene = render(view());
      const target = canvasOf(scene.container);
      target.focus();
      fireEvent.keyDown(target, init);
      expect(scene.container.querySelector(".bear-canvas-ask")?.hasAttribute("data-folded")).toBe(true);
      scene.unmount();
    }

    const note = document.createElement("textarea");
    document.body.append(note);
    const noteScene = render(view());
    note.focus();
    fireEvent.keyDown(note, { key: "a" });
    expect(noteScene.container.querySelector(".bear-canvas-ask")?.hasAttribute("data-folded")).toBe(true);
    note.remove();
  });

  it("folds on a canvas click but not on a drag; selecting a card does not expand it", () => {
    vi.stubGlobal("PointerEvent", TestPointerEvent);
    const { container } = render(view());
    const canvas = canvasOf(container);
    const node = container.querySelector<HTMLElement>(".bear-node")!;
    fireEvent.pointerDown(node, { button: 0, pointerId: 1, clientX: 5, clientY: 5 });
    fireEvent.pointerUp(node, { pointerId: 1, clientX: 5, clientY: 5 });
    expect(container.querySelector(".bear-canvas-ask")?.hasAttribute("data-folded")).toBe(true);

    fireEvent.click(screen.getByRole("button", { name: canvasStrings.askXuegen }));
    fireEvent.pointerDown(canvas, { button: 0, pointerId: 2, clientX: 10, clientY: 10 });
    fireEvent.pointerMove(canvas, { pointerId: 2, clientX: 80, clientY: 40 });
    fireEvent.pointerUp(canvas, { pointerId: 2, clientX: 80, clientY: 40 });
    expect(container.querySelector(".bear-canvas-ask")?.hasAttribute("data-folded")).toBe(false);
    clickCanvas(canvas);
    expect(container.querySelector(".bear-canvas-ask")?.hasAttribute("data-folded")).toBe(true);
  });

  it("does not fold while there is text; clearing lets a canvas click fold", () => {
    vi.stubGlobal("PointerEvent", TestPointerEvent);
    const { container } = render(view());
    fireEvent.click(screen.getByRole("button", { name: canvasStrings.askXuegen }));
    const area = screen.getByPlaceholderText(canvasStrings.askPlaceholder) as HTMLTextAreaElement;
    fireEvent.change(area, { target: { value: "abc" } });
    expect(screen.queryByRole("button", { name: canvasStrings.askCollapse })).toBeNull();
    const canvas = canvasOf(container);
    clickCanvas(canvas);
    fireEvent.keyDown(window, { key: "Escape" });
    fireEvent.keyDown(window, { key: "j", metaKey: true });
    expect(container.querySelector(".bear-canvas-ask")?.hasAttribute("data-folded")).toBe(false);
    expect(area.value).toBe("abc");
    fireEvent.change(area, { target: { value: "" } });
    clickCanvas(canvas);
    expect(container.querySelector(".bear-canvas-ask")?.hasAttribute("data-folded")).toBe(true);
  });

  it("sends with Enter, clears and folds; focusRequest opens with the quote and focuses", async () => {
    const onSend = vi.fn();
    const scene = render(view({ context: { kind: "quote", quote: "这句话" }, onSend }));
    scene.rerender(view({ context: { kind: "quote", quote: "这句话" }, onSend, focusRequest: 1 }));
    const area = screen.getByPlaceholderText(canvasStrings.askPlaceholder) as HTMLTextAreaElement;
    expect(document.activeElement).toBe(area);
    expect(scene.container.querySelector(".bear-canvas-ask-ctx-text")?.textContent).toBe(
      canvasStrings.askQuote("这句话"),
    );
    fireEvent.change(area, { target: { value: "什么意思" } });
    fireEvent.keyDown(area, { key: "Enter" });
    expect(onSend).toHaveBeenCalledWith("什么意思", "这句话");
    expect(scene.container.querySelector(".bear-canvas-ask")?.hasAttribute("data-folded")).toBe(true);
    await waitFor(() => expect(scene.container.querySelector(".bear-canvas-ask")?.hasAttribute("data-folded")).toBe(true));
  });
});
