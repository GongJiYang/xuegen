import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { CanvasColor, NoteShape } from "@shared/lesson-canvas.js";
import type { ArticleCard } from "../../core/lesson-article/cards.js";
import type { CanvasNodeView } from "../../core/lesson-canvas/graph.js";
import { canvasStrings } from "../../core/lesson-canvas/strings.js";
import { CanvasNodeTool } from "./canvas-node-tool.js";

afterEach(cleanup);

function cardOf(n: number): ArticleCard {
  return {
    toolCallId: `t${n}`,
    messageId: "m1",
    status: "success",
    card: {
      n,
      title: `第 ${n} 张的标题`,
      covers: [],
      paragraphs: ["一段正文"],
      terms: [],
    },
  };
}

function cardNode(n = 1): CanvasNodeView {
  return { id: `card:${n}`, kind: "card", card: cardOf(n) };
}

function noteNode(shape: NoteShape = "box"): CanvasNodeView {
  return {
    id: "note:n1",
    kind: "note",
    note: {
      id: "note:n1",
      parent: "card:1",
      paragraph: null,
      quote: null,
      text: "",
      shape,
    },
  };
}

function renderTool({
  node = cardNode(),
  color = null as CanvasColor | null,
  pinned = false,
  handlers = {},
}: {
  node?: CanvasNodeView;
  color?: CanvasColor | null;
  pinned?: boolean;
  handlers?: Partial<{
    onColor: (color: CanvasColor | null) => void;
    onShape: (shape: NoteShape) => void;
    onRemove: () => void;
    onAddChild: () => void;
    onUnpin: () => void;
  }>;
} = {}) {
  const props = {
    node,
    color,
    pinned,
    anchor: { left: 200, top: 100 },
    onColor: vi.fn(),
    onShape: vi.fn(),
    onRemove: vi.fn(),
    onAddChild: vi.fn(),
    onUnpin: vi.fn(),
    ...handlers,
  };
  return { ...render(<CanvasNodeTool {...props} />), props };
}

describe("CanvasNodeTool", () => {
  it("学习卡显示 7 个色块和「由这节新建节点」，没有删除", () => {
    const { container, props } = renderTool({ node: cardNode(), color: "2" });
    const swatches = container.querySelectorAll<HTMLButtonElement>(".bear-canvas-sw");
    expect(swatches).toHaveLength(7);
    const labels = [...swatches].map((button) => button.getAttribute("aria-label"));
    expect(labels).toEqual([
      canvasStrings.colorNames["1"],
      canvasStrings.colorNames["2"],
      canvasStrings.colorNames["3"],
      canvasStrings.colorNames["4"],
      canvasStrings.colorNames["5"],
      canvasStrings.colorNames["6"],
      canvasStrings.noColor,
    ]);
    expect(
      screen.getByRole("button", { name: canvasStrings.colorNames["2"] }).getAttribute("aria-pressed"),
    ).toBe("true");
    expect(
      screen.getByRole("button", { name: canvasStrings.colorNames["1"] }).getAttribute("aria-pressed"),
    ).toBe("false");
    expect(
      screen.getByRole("button", { name: canvasStrings.noColor }).getAttribute("aria-pressed"),
    ).toBe("false");
    expect(screen.getByRole("button", { name: canvasStrings.addChild })).not.toBeNull();
    expect(screen.queryByRole("button", { name: canvasStrings.remove })).toBeNull();
    expect(screen.queryByRole("button", { name: canvasStrings.shapeBox })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: canvasStrings.addChild }));
    expect(props.onAddChild).toHaveBeenCalledTimes(1);
  });

  it("不上色在无颜色时按下，点色块和不上色都回调颜色", () => {
    const { props, rerender } = renderTool({ node: cardNode(), color: null });
    expect(
      screen.getByRole("button", { name: canvasStrings.noColor }).getAttribute("aria-pressed"),
    ).toBe("true");
    fireEvent.click(screen.getByRole("button", { name: canvasStrings.colorNames["4"] }));
    expect(props.onColor).toHaveBeenCalledWith("4");
    fireEvent.click(screen.getByRole("button", { name: canvasStrings.noColor }));
    expect(props.onColor).toHaveBeenCalledWith(null);
    rerender(
      <CanvasNodeTool
        node={cardNode()}
        color="5"
        pinned={false}
        anchor={{ left: 200, top: 100 }}
        onColor={props.onColor}
        onShape={props.onShape}
        onRemove={props.onRemove}
        onAddChild={props.onAddChild}
        onUnpin={props.onUnpin}
      />,
    );
    expect(
      screen.getByRole("button", { name: canvasStrings.colorNames["5"] }).getAttribute("aria-pressed"),
    ).toBe("true");
  });

  it("笔记显示三个形状按钮和删除，按下的形状正确", () => {
    const { props } = renderTool({ node: noteNode("pill"), color: "3" });
    const box = screen.getByRole("button", { name: canvasStrings.shapeBox });
    const pill = screen.getByRole("button", { name: canvasStrings.shapePill });
    const sticky = screen.getByRole("button", { name: canvasStrings.shapeSticky });
    expect(box.getAttribute("aria-pressed")).toBe("false");
    expect(pill.getAttribute("aria-pressed")).toBe("true");
    expect(sticky.getAttribute("aria-pressed")).toBe("false");
    fireEvent.click(sticky);
    expect(props.onShape).toHaveBeenCalledWith("sticky");
    fireEvent.click(box);
    expect(props.onShape).toHaveBeenCalledWith("box");
    fireEvent.click(screen.getByRole("button", { name: canvasStrings.remove }));
    expect(props.onRemove).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("button", { name: canvasStrings.addChild })).toBeNull();
  });

  it("有手动位置才出「放回自动排」，点了回调", () => {
    const auto = renderTool({ node: noteNode(), pinned: false });
    expect(screen.queryByRole("button", { name: canvasStrings.unpin })).toBeNull();
    auto.unmount();
    const pinned = renderTool({ node: noteNode(), pinned: true });
    const unpin = screen.getByRole("button", { name: canvasStrings.unpin });
    fireEvent.click(unpin);
    expect(pinned.props.onUnpin).toHaveBeenCalledTimes(1);
  });

  it("色块、形状、删除、放回自动排接上 dispatch 后各发对应动作", () => {
    const dispatch = vi.fn();
    render(
      <CanvasNodeTool
        node={noteNode("box")}
        color={null}
        pinned
        anchor={{ left: 200, top: 100 }}
        onColor={(color) => dispatch({ type: "color", id: "note:n1", color })}
        onShape={(shape) => dispatch({ type: "shape", id: "note:n1", shape })}
        onRemove={() => dispatch({ type: "remove", id: "note:n1" })}
        onAddChild={() => dispatch({ type: "add-note" })}
        onUnpin={() => dispatch({ type: "unpin", id: "note:n1" })}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: canvasStrings.colorNames["1"] }));
    fireEvent.click(screen.getByRole("button", { name: canvasStrings.noColor }));
    fireEvent.click(screen.getByRole("button", { name: canvasStrings.shapePill }));
    fireEvent.click(screen.getByRole("button", { name: canvasStrings.unpin }));
    fireEvent.click(screen.getByRole("button", { name: canvasStrings.remove }));
    expect(dispatch.mock.calls.map(([action]) => action)).toEqual([
      { type: "color", id: "note:n1", color: "1" },
      { type: "color", id: "note:n1", color: null },
      { type: "shape", id: "note:n1", shape: "pill" },
      { type: "unpin", id: "note:n1" },
      { type: "remove", id: "note:n1" },
    ]);
  });

  it("用分隔线分组", () => {
    const { container } = renderTool({ node: noteNode(), pinned: true });
    expect(container.querySelectorAll(".bear-float-sep")).toHaveLength(3);
  });

  it("容器同时挂基础浮条类", () => {
    const { container } = renderTool({ node: noteNode() });
    expect(container.querySelector(".bear-float.bear-canvas-float")).not.toBeNull();
  });

  it("选中的卡片工具碰到画布顶上按钮时挪到那排下面 8，不碰时不动", () => {
    const rectOf = (left: number, top: number, width: number, height: number) =>
      ({
        left,
        top,
        right: left + width,
        bottom: top + height,
        width,
        height,
        x: left,
        y: top,
        toJSON: () => ({}),
      }) as DOMRect;
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
      if (this.classList.contains("bear-canvas")) return rectOf(0, 0, 900, 600);
      if (this.classList.contains("bear-canvas-node-tool")) return rectOf(470, 12, 260, 40);
      if (this.classList.contains("bear-canvas-tools")) return rectOf(580, 12, 304, 28);
      if (this.classList.contains("bear-canvas-ol-btn")) return rectOf(16, 12, 80, 28);
      return rectOf(0, 0, 0, 0);
    });
    const { container } = render(
      <div className="bear-canvas">
        <div className="bear-canvas-tools" />
        <button type="button" className="bear-canvas-ol-btn">目录</button>
        <CanvasNodeTool
          node={cardNode()}
          color={null}
          pinned={false}
          anchor={{ left: 600, top: 60 }}
          onColor={vi.fn()}
          onAddChild={vi.fn()}
        />
      </div>,
    );
    const tool = container.querySelector<HTMLElement>(".bear-canvas-node-tool")!;
    expect(tool.style.top).toBe("48px");
    expect(tool.style.transform).toBe("translateX(-50%)");
    cleanup();
    vi.restoreAllMocks();
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
      if (this.classList.contains("bear-canvas")) return rectOf(0, 0, 900, 600);
      if (this.classList.contains("bear-canvas-node-tool")) return rectOf(270, 60, 260, 40);
      if (this.classList.contains("bear-canvas-tools")) return rectOf(580, 12, 304, 28);
      if (this.classList.contains("bear-canvas-ol-btn")) return rectOf(16, 12, 80, 28);
      return rectOf(0, 0, 0, 0);
    });
    const clear = render(
      <div className="bear-canvas">
        <div className="bear-canvas-tools" />
        <button type="button" className="bear-canvas-ol-btn">目录</button>
        <CanvasNodeTool
          node={cardNode()}
          color={null}
          pinned={false}
          anchor={{ left: 400, top: 200 }}
          onColor={vi.fn()}
          onAddChild={vi.fn()}
        />
      </div>,
    );
    const clearTool = clear.container.querySelector<HTMLElement>(".bear-canvas-node-tool")!;
    expect(clearTool.style.top).toBe("200px");
    expect(clearTool.style.transform).toBe("");
  });
});

describe("CanvasNodeTool 画布页找资料", () => {
  it("画布页选中讲解卡、回答卡、笔记、资料卡时在删除前面有找资料", () => {
    for (const kind of ["card", "answer", "note", "material"]) {
      const onFind = vi.fn();
      const { unmount } = render(
        <CanvasNodeTool
          mode="page"
          node={{ id: `n-${kind}`, kind }}
          color={null}
          pinned={false}
          anchor={{ left: 200, top: 100 }}
          onColor={vi.fn()}
          onRemove={vi.fn()}
          onFind={onFind}
        />,
      );
      const buttons = [...document.querySelectorAll(".bear-canvas-node-tool button")].map(
        (button) => button.textContent ?? "",
      );
      expect(buttons.indexOf("找资料")).toBeGreaterThan(-1);
      expect(buttons.indexOf("删除")).toBeGreaterThan(buttons.indexOf("找资料"));
      fireEvent.click(screen.getByRole("button", { name: "找资料" }));
      expect(onFind).toHaveBeenCalledTimes(1);
      unmount();
    }
  });

  it("非画布页不显示找资料", () => {
    renderTool({ node: cardNode(), handlers: {} });
    expect(screen.queryByRole("button", { name: "找资料" })).toBeNull();
  });
});
