import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { mindMapView, type MindMapOptions, type MindMapView } from "../../core/structure/mind-map.js";
import { CONCEPTS, structureFixture } from "../../core/structure/structure-fixture.js";
import { structureStrings } from "../../core/structure/strings.js";
import { StructureMap } from "./structure-map.js";

function view(overrides: Partial<MindMapOptions> = {}): MindMapView {
  return mindMapView(structureFixture(), { filter: "all", showDeps: true, ...overrides });
}

function card(container: HTMLElement, label: string): HTMLElement {
  const found = [...container.querySelectorAll<HTMLElement>(".bear-mm-card")].find(
    (node) => node.querySelector("b")?.textContent === label,
  );
  if (found === undefined) throw new Error(`no card ${label}`);
  return found;
}

afterEach(cleanup);

describe("StructureMap", () => {
  it("横向四列：科目、章、节、知识点", () => {
    const { container } = render(<StructureMap view={view()} onPick={vi.fn()} />);
    const columns = [...container.querySelectorAll(".bear-mm-col")];
    expect(columns).toHaveLength(4);
    expect(columns[0]?.textContent).toContain("离散数学");
    expect(columns[1]?.textContent).toContain("Ch4 证明方法");
    expect(columns[2]?.textContent).toContain("§4.5 分情况证明");
    expect(columns[3]?.textContent).toContain("分情况证明");
  });

  it("科目卡的副行写在 small 里：书 · 学过几课", () => {
    const { container } = render(<StructureMap view={view()} onPick={vi.fn()} />);
    const root = card(container, "离散数学");
    expect(root.querySelector("b")?.textContent).toBe("离散数学");
    expect(root.querySelector("small")?.textContent).toBe("Epp, 5th ed · 学过 4 课");
  });

  it("列带列名，节卡完整标题放 title", () => {
    const { container } = render(<StructureMap view={view()} onPick={vi.fn()} />);
    const columns = [...container.querySelectorAll<HTMLElement>(".bear-mm-col")];
    expect(columns[1]?.dataset.col).toBe("chapter");
    expect(columns[2]?.dataset.col).toBe("section");
    expect(columns[3]?.dataset.col).toBe("concept");
    expect(card(container, "§4.5 分情况证明").getAttribute("title")).toBe("§4.5 分情况证明");
  });

  it("卡上带状态：学过 done、今天 now、没学 todo；没聚焦的章 dim", () => {
    const { container } = render(<StructureMap view={view()} onPick={vi.fn()} />);
    expect(card(container, "Ch1 数学语言").getAttribute("data-state")).toBe("done");
    expect(card(container, "Ch4 证明方法").getAttribute("data-state")).toBe("now");
    expect(card(container, structureStrings.rest("Ch5", "Ch10")).getAttribute("data-state")).toBe("todo");
    expect(card(container, "Ch1 数学语言").hasAttribute("data-dim")).toBe(true);
    expect(card(container, "Ch4 证明方法").hasAttribute("data-dim")).toBe(false);
  });

  it("选中的卡和它的祖先章、节都亮起来", () => {
    const { container } = render(
      <StructureMap view={view({ selected: CONCEPTS.cases })} onPick={vi.fn()} />,
    );
    expect(card(container, "分情况证明").hasAttribute("data-selected")).toBe(true);
    expect(card(container, "Ch4 证明方法").hasAttribute("data-selected")).toBe(true);
    expect(card(container, "§4.5 分情况证明").hasAttribute("data-selected")).toBe(true);
    expect(card(container, "Ch1 数学语言").hasAttribute("data-selected")).toBe(false);
  });

  it("术语画成卡里的胶囊；超过 6 个折成 +n", () => {
    const { container } = render(
      <StructureMap view={view({ focusChapter: "Ch3" })} onPick={vi.fn()} />,
    );
    const chips = [...card(container, "谓词与量词").querySelectorAll(".bear-mm-chips > span")].map(
      (chip) => chip.textContent,
    );
    expect(chips).toHaveLength(6);
    expect(chips[0]).toBe("谓词");
    expect(chips[5]).toBe("+2");
  });

  it("点知识点带上它所在的列号", async () => {
    const onPick = vi.fn();
    const { container } = render(<StructureMap view={view()} onPick={onPick} />);
    await userEvent.click(card(container, "分情况证明"));
    expect(onPick).toHaveBeenCalledWith(expect.objectContaining({ key: `c-${CONCEPTS.cases}` }), 3);
  });

  it("点章带列 1，点节带列 2，点科目带列 0", async () => {
    const onPick = vi.fn();
    const { container } = render(<StructureMap view={view()} onPick={onPick} />);
    await userEvent.click(card(container, "Ch3 量化命题"));
    expect(onPick).toHaveBeenLastCalledWith(expect.objectContaining({ key: "ch-Ch3" }), 1);
    await userEvent.click(card(container, "§4.6 反证与逆否"));
    expect(onPick).toHaveBeenLastCalledWith(expect.objectContaining({ key: "sec-Ch4-§4.6" }), 2);
    await userEvent.click(card(container, "离散数学"));
    expect(onPick).toHaveBeenLastCalledWith(expect.objectContaining({ key: "root" }), 0);
  });

  it("卡片名字里的公式排成真公式，title 用普通字符", () => {
    const data = view();
    const label = String.raw`$\sqrt2$ 无理与素数无穷`;
    data.root.label = label;
    const { container } = render(<StructureMap view={data} onPick={vi.fn()} />);
    const root = container.querySelector<HTMLElement>('.bear-mm-col[data-col="root"] .bear-mm-card');
    expect(root?.querySelector("b .katex")).not.toBeNull();
    expect(root?.querySelector("b")?.textContent).not.toContain("$");
    expect(root?.getAttribute("title")).toBe("√2 无理与素数无穷");
  });

  it("量不到尺寸时不画线，只留一层盖在下面的空 svg", () => {
    const { container } = render(<StructureMap view={view()} onPick={vi.fn()} />);
    const lines = container.querySelector(".bear-mm-lines");
    expect(lines).not.toBeNull();
    expect(lines?.tagName.toLowerCase()).toBe("svg");
    expect(container.querySelectorAll(".bear-mm-lines path")).toHaveLength(0);
  });
});
