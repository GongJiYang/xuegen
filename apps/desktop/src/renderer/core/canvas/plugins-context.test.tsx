import { createElement, useContext } from "react";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { CanvasPluginsContext, CanvasPluginsProvider, useCanvasPlugin, type CanvasPluginsValue } from "./plugins-context.js";

afterEach(cleanup);

function Probe({ onValue }: { onValue?: (value: CanvasPluginsValue) => void }): React.ReactElement {
  const value = useContext(CanvasPluginsContext);
  onValue?.(value);
  return createElement(
    "div",
    null,
    createElement("span", { "data-testid": "course" }, String(useCanvasPlugin("course"))),
    createElement("span", { "data-testid": "teach" }, String(useCanvasPlugin("teach"))),
    createElement("span", { "data-testid": "ask" }, String(useCanvasPlugin("ask"))),
    createElement("span", { "data-testid": "link" }, String(useCanvasPlugin("link"))),
    createElement("span", { "data-testid": "find" }, String(useCanvasPlugin("find"))),
  );
}

describe("CanvasPluginsContext", () => {
  it("没有 Provider 时四个老插件都算开着，课程进度算关着", () => {
    render(createElement(Probe));
    expect(screen.getByTestId("course").textContent).toBe("false");
    expect(screen.getByTestId("teach").textContent).toBe("true");
    expect(screen.getByTestId("ask").textContent).toBe("true");
    expect(screen.getByTestId("link").textContent).toBe("true");
    expect(screen.getByTestId("find").textContent).toBe("true");
  });

  it("科目画布没改过课程进度默认开，自己建的默认关", () => {
    const { rerender } = render(
      createElement(CanvasPluginsProvider, {
        home: true,
        children: createElement(Probe),
      }),
    );
    expect(screen.getByTestId("course").textContent).toBe("true");
    expect(screen.getByTestId("teach").textContent).toBe("true");
    expect(screen.getByTestId("ask").textContent).toBe("true");
    expect(screen.getByTestId("link").textContent).toBe("true");
    expect(screen.getByTestId("find").textContent).toBe("true");
    rerender(
      createElement(CanvasPluginsProvider, {
        home: false,
        children: createElement(Probe),
      }),
    );
    expect(screen.getByTestId("course").textContent).toBe("false");
    expect(screen.getByTestId("teach").textContent).toBe("true");
  });

  it("type: note 没有 plugins 时五个都关，home: true 也一样", () => {
    render(
      createElement(CanvasPluginsProvider, {
        type: "note",
        home: true,
        children: createElement(Probe),
      }),
    );
    expect(screen.getByTestId("course").textContent).toBe("false");
    expect(screen.getByTestId("teach").textContent).toBe("false");
    expect(screen.getByTestId("ask").textContent).toBe("false");
    expect(screen.getByTestId("link").textContent).toBe("false");
    expect(screen.getByTestId("find").textContent).toBe("false");
  });

  it("type: book 没有 plugins 时五个都开，没有 home 也一样", () => {
    render(
      createElement(CanvasPluginsProvider, {
        type: "book",
        children: createElement(Probe),
      }),
    );
    expect(screen.getByTestId("course").textContent).toBe("true");
    expect(screen.getByTestId("teach").textContent).toBe("true");
    expect(screen.getByTestId("ask").textContent).toBe("true");
    expect(screen.getByTestId("link").textContent).toBe("true");
    expect(screen.getByTestId("find").textContent).toBe("true");
  });

  it("值从 plugins 用 canvasPluginOn 算，五个结果", () => {
    render(
      createElement(CanvasPluginsProvider, {
        plugins: { course: false, teach: false, ask: false, link: true },
        home: true,
        children: createElement(Probe),
      }),
    );
    expect(screen.getByTestId("course").textContent).toBe("false");
    expect(screen.getByTestId("teach").textContent).toBe("false");
    expect(screen.getByTestId("ask").textContent).toBe("false");
    expect(screen.getByTestId("link").textContent).toBe("true");
    expect(screen.getByTestId("find").textContent).toBe("true");
  });

  it("拖卡或换一个相同结果的 plugins 对象时 context 引用不变", () => {
    const values: CanvasPluginsValue[] = [];
    const { rerender } = render(
      createElement(CanvasPluginsProvider, {
        plugins: { teach: true, ask: false },
        children: createElement(Probe, { onValue: (value) => values.push(value) }),
      }),
    );
    const first = values.at(-1);
    rerender(
      createElement(CanvasPluginsProvider, {
        plugins: { teach: true, ask: false },
        children: createElement(Probe, { onValue: (value) => values.push(value) }),
      }),
    );
    expect(values.at(-1)).toBe(first);
    rerender(
      createElement(CanvasPluginsProvider, {
        plugins: { teach: true, ask: false, find: true },
        children: createElement(Probe, { onValue: (value) => values.push(value) }),
      }),
    );
    expect(values.at(-1)).toBe(first);
    rerender(
      createElement(CanvasPluginsProvider, {
        plugins: { teach: false, ask: false },
        children: createElement(Probe, { onValue: (value) => values.push(value) }),
      }),
    );
    expect(values.at(-1)).not.toBe(first);
  });
});
