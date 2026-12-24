import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { CanvasDocNode } from "@shared/canvas-doc.js";
import { resetGradeStore } from "../../core/canvas/grade-store.js";
import { canvasStrings } from "../../core/canvas/strings.js";
import { CanvasThinkAnswer } from "./canvas-think-answer.js";

const NOW = "2026-12-22T10:00:00.000Z";

vi.mock("../../core/client.js", () => ({
  data: vi.fn(),
  send: vi.fn(),
  subscribe: vi.fn(() => () => undefined),
}));

class ManualResizeObserver {
  static instances: ManualResizeObserver[] = [];
  private readonly targets = new Set<Element>();
  constructor(private readonly callback: ResizeObserverCallback) {
    ManualResizeObserver.instances.push(this);
  }
  observe(target: Element): void {
    this.targets.add(target);
  }
  unobserve(target: Element): void {
    this.targets.delete(target);
  }
  disconnect(): void {
    this.targets.clear();
  }
  takeRecords(): ResizeObserverEntry[] {
    return [];
  }
  trigger(target: Element): void {
    if (!this.targets.has(target)) return;
    this.callback([{ target } as ResizeObserverEntry], this as unknown as ResizeObserver);
  }
}

let height = 80;
let frames: FrameRequestCallback[] = [];

function cardNode(tries: unknown[] = []): CanvasDocNode {
  return {
    id: "c1",
    type: "text",
    x: 480,
    y: 0,
    width: 480,
    height: 200,
    text: "## 卡一",
    xuegen: {
      kind: "card",
      card: { n: 1, total: 1, title: "卡一", paragraphs: ["正文"], check: "为什么？", terms: [] },
      summary: "小结",
      source: { material: "m1", section: "s1", title: "节" },
      at: NOW,
      tries,
    },
  };
}

beforeEach(() => {
  resetGradeStore();
  height = 80;
  frames = [];
  ManualResizeObserver.instances = [];
  vi.stubGlobal("ResizeObserver", ManualResizeObserver);
  vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) => {
    frames.push(callback);
    return frames.length;
  });
  vi.stubGlobal("cancelAnimationFrame", vi.fn());
  vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockImplementation(() => height);
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function gradeOf(container: HTMLElement): HTMLElement {
  const element = container.querySelector<HTMLElement>(".bear-grade");
  if (element === null) throw new Error("no grade");
  return element;
}

function flushFrames(): void {
  const pending = frames;
  frames = [];
  act(() => {
    for (const callback of pending) callback(0);
  });
}

describe("CanvasThinkAnswer", () => {
  it("首次挂载不动，只有变高才在一帧里最多露一次，变矮不动", () => {
    const onRevealBlock = vi.fn();
    const { container } = render(
      <CanvasThinkAnswer
        canvasId="a"
        node={cardNode([{ answer: "旧答", verdict: "wrong", text: "再想想", at: NOW }])}
        onRevealBlock={onRevealBlock}
      />,
    );
    const grade = gradeOf(container);
    const observer = ManualResizeObserver.instances.at(-1)!;
    observer.trigger(grade);
    flushFrames();
    expect(onRevealBlock).not.toHaveBeenCalled();

    height = 140;
    observer.trigger(grade);
    height = 180;
    observer.trigger(grade);
    expect(frames).toHaveLength(1);
    flushFrames();
    expect(onRevealBlock).toHaveBeenCalledTimes(1);
    expect(onRevealBlock).toHaveBeenCalledWith("c1");

    height = 120;
    observer.trigger(grade);
    flushFrames();
    expect(onRevealBlock).toHaveBeenCalledTimes(1);
  });

  it("输入中变高自动露出时不丢焦点、不打断输入法", () => {
    const onRevealBlock = vi.fn();
    const { container } = render(
      <CanvasThinkAnswer canvasId="a" node={cardNode()} onRevealBlock={onRevealBlock} />,
    );
    fireEvent.click(screen.getByRole("button", { name: canvasStrings.thinkWriteAnswer }));
    const area = screen.getByPlaceholderText(canvasStrings.thinkAnswerPlaceholder) as HTMLTextAreaElement;
    area.focus();
    fireEvent.change(area, { target: { value: "因为定义。" } });
    const compositionEnded = vi.fn();
    const blurred = vi.fn();
    area.addEventListener("compositionend", compositionEnded);
    area.addEventListener("blur", blurred);
    fireEvent.compositionStart(area);
    const grade = gradeOf(container);
    const observer = ManualResizeObserver.instances.at(-1)!;
    height = 160;
    act(() => observer.trigger(grade));
    flushFrames();
    expect(onRevealBlock).toHaveBeenCalledWith("c1");
    expect(document.activeElement).toBe(area);
    expect(area.value).toBe("因为定义。");
    expect(compositionEnded).not.toHaveBeenCalled();
    expect(blurred).not.toHaveBeenCalled();
  });
});
