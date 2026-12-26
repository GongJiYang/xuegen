import { useRef } from "react";
import { act, cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useCanvasComposerBox } from "./canvas-composer-box.js";

class FakeResizeObserver {
  static instances: FakeResizeObserver[] = [];
  targets: Element[] = [];

  constructor(private readonly callback: ResizeObserverCallback) {
    FakeResizeObserver.instances.push(this);
  }

  observe(target: Element): void {
    this.targets.push(target);
  }

  unobserve(target: Element): void {
    this.targets = this.targets.filter((entry) => entry !== target);
  }

  disconnect(): void {
    this.targets = [];
  }

  takeRecords(): ResizeObserverEntry[] {
    return [];
  }

  fire(): void {
    const entries = this.targets.map((target) => ({ target }) as ResizeObserverEntry);
    this.callback(entries, this as unknown as ResizeObserver);
  }
}

function setBox(
  element: HTMLElement,
  box: { left: number; top: number; width: number; height: number },
): void {
  Object.defineProperty(element, "offsetWidth", { value: box.width, configurable: true });
  Object.defineProperty(element, "offsetHeight", { value: box.height, configurable: true });
  element.getBoundingClientRect = () =>
    ({
      left: box.left,
      top: box.top,
      right: box.left + box.width,
      bottom: box.top + box.height,
      width: box.width,
      height: box.height,
      x: box.left,
      y: box.top,
      toJSON: () => ({}),
    }) as DOMRect;
}

function Probe() {
  const canvasRef = useRef<HTMLDivElement | null>(null);
  const box = useCanvasComposerBox(canvasRef);
  return (
    <div className="bear-column">
      <div className="bear-canvas" ref={canvasRef} />
      <div className="bear-composer" />
      <span data-left={box === null ? "" : String(box.left)} />
      <span data-top={box === null ? "" : String(box.top)} />
      <span data-height={box === null ? "" : String(box.height)} />
    </div>
  );
}

beforeEach(() => {
  FakeResizeObserver.instances = [];
  vi.stubGlobal("ResizeObserver", FakeResizeObserver);
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("useCanvasComposerBox", () => {
  it("输入框左边挪了，重新量后给出新的 left", () => {
    const { container } = render(<Probe />);
    const canvas = container.querySelector<HTMLElement>(".bear-canvas")!;
    const composer = container.querySelector<HTMLElement>(".bear-composer")!;
    setBox(canvas, { left: 0, top: 0, width: 800, height: 600 });
    Object.defineProperty(canvas, "clientWidth", { value: 800, configurable: true });
    Object.defineProperty(canvas, "clientHeight", { value: 600, configurable: true });
    setBox(composer, { left: 100, top: 500, width: 500, height: 80 });
    act(() => {
      for (const observer of FakeResizeObserver.instances) observer.fire();
    });
    expect(container.querySelector("[data-left]")?.getAttribute("data-left")).toBe("100");
    setBox(composer, { left: 264, top: 500, width: 500, height: 80 });
    act(() => {
      for (const observer of FakeResizeObserver.instances) observer.fire();
    });
    expect(container.querySelector("[data-left]")?.getAttribute("data-left")).toBe("264");
  });

  it("收起时小按钮不算挡住画布，top 用画布高度；展开后照旧", () => {
    const { container } = render(<Probe />);
    const canvas = container.querySelector<HTMLElement>(".bear-canvas")!;
    const composer = container.querySelector<HTMLElement>(".bear-composer")!;
    setBox(canvas, { left: 0, top: 0, width: 800, height: 600 });
    Object.defineProperty(canvas, "clientWidth", { value: 800, configurable: true });
    Object.defineProperty(canvas, "clientHeight", { value: 600, configurable: true });
    composer.setAttribute("data-folded", "");
    act(() => {
      for (const observer of FakeResizeObserver.instances) observer.fire();
    });
    expect(container.querySelector("[data-top]")?.getAttribute("data-top")).toBe("600");
    expect(container.querySelector("[data-height]")?.getAttribute("data-height")).toBe("0");
    composer.removeAttribute("data-folded");
    setBox(composer, { left: 100, top: 500, width: 500, height: 80 });
    act(() => {
      for (const observer of FakeResizeObserver.instances) observer.fire();
    });
    expect(container.querySelector("[data-top]")?.getAttribute("data-top")).toBe("500");
    expect(container.querySelector("[data-height]")?.getAttribute("data-height")).toBe("80");
  });
});
