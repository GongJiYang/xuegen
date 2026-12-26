import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { conceptDetail, type ConceptDetail } from "../../core/structure/detail.js";
import { CONCEPTS, structureFixture } from "../../core/structure/structure-fixture.js";
import { structureStrings } from "../../core/structure/strings.js";
import { StructureDetail } from "./structure-detail.js";

function detailOf(path: string): ConceptDetail {
  const detail = conceptDetail(structureFixture(), path);
  if (detail === null) throw new Error(`no detail ${path}`);
  return detail;
}

function renderDetail(path: string, overrides: { onAsk?: (question: string) => void } = {}) {
  const onOpenPage = vi.fn();
  const onClose = vi.fn();
  const onAsk = overrides.onAsk ?? vi.fn();
  const rendered = render(
    <StructureDetail
      detail={detailOf(path)}
      onOpenPage={onOpenPage}
      onAsk={onAsk}
      onClose={onClose}
    />,
  );
  return { ...rendered, onOpenPage, onAsk, onClose };
}

function rows(container: HTMLElement): { label: string; value: string }[] {
  return [...container.querySelectorAll<HTMLElement>(".bear-mm-row")].map((row) => ({
    label: row.querySelector("b")?.textContent ?? "",
    value: row.children[1]?.textContent ?? "",
  }));
}

afterEach(cleanup);

describe("StructureDetail", () => {
  it("标题、层级路径，一行一项：是什么 / 术语 / 书上 / 学于 / 被用到 / 卡片", () => {
    const { container } = renderDetail(CONCEPTS.predicates);
    expect(container.querySelector("h4")?.textContent).toBe("谓词与量词");
    expect(container.querySelector(".bear-mm-path")?.textContent).toBe(
      structureStrings.path(["离散数学", "Ch3 量化命题", "§3.1 谓词与量词"]),
    );
    expect(rows(container)).toEqual([
      { label: structureStrings.detailWhat, value: "谓词说的是对象有什么性质。" },
      {
        label: structureStrings.detailTerms,
        value: "谓词（predicate）定义域（domain）真值集合（truth set）全称量词（universal quantifier）反例（counterexample）存在量词（existential quantifier）空真（vacuous truth）",
      },
      { label: structureStrings.detailBook, value: "pp.61–90" },
      { label: structureStrings.detailLearned, value: "D4 · 11-28" },
      { label: structureStrings.detailUsedBy, value: "反证与逆否" },
      { label: structureStrings.detailCard, value: structureStrings.detailCards(5) },
    ]);
  });

  it("依赖与仍待验证有内容时才画那一行", () => {
    const { container } = renderDetail(CONCEPTS.contrapositive);
    const list = rows(container);
    expect(list.map((row) => row.label)).toEqual([
      structureStrings.detailWhat,
      structureStrings.detailTerms,
      structureStrings.detailBook,
      structureStrings.detailDeps,
      structureStrings.detailCard,
      structureStrings.detailPending,
    ]);
    expect(list[3]?.value).toBe("复合命题逻辑、谓词与量词");
    expect(list[5]?.value).toBe("判真假前先清点定义域");
  });

  it("术语画成小标签", () => {
    const { container } = renderDetail(CONCEPTS.cases);
    const tags = [...container.querySelectorAll(".bear-mm-tags > span")].map((tag) => tag.textContent);
    expect(tags).toEqual(["商余定理（division algorithm）", "分类讨论"]);
  });

  it("「打开概念页」调 onOpenPage，「在这一科问」带着讲讲标题去问", async () => {
    const { onOpenPage, onAsk } = renderDetail(CONCEPTS.predicates);
    await userEvent.click(screen.getByRole("button", { name: structureStrings.openPage }));
    expect(onOpenPage).toHaveBeenCalledTimes(1);
    await userEvent.click(screen.getByRole("button", { name: structureStrings.ask }));
    expect(onAsk).toHaveBeenCalledWith(structureStrings.askAbout("谓词与量词"));
  });

  it("「打开概念页」用次要按钮，「在这一科问」用无边框按钮", () => {
    const { container } = renderDetail(CONCEPTS.predicates);
    const buttons = [...container.querySelectorAll(".bear-mm-btn")];
    expect(buttons).toHaveLength(2);
    for (const button of buttons) {
      expect(button.classList.contains("bear-btn")).toBe(true);
    }
    expect(buttons[0]?.classList.contains("bear-btn-secondary")).toBe(true);
    expect(buttons[1]?.classList.contains("bear-btn-ghost")).toBe(true);
    expect(buttons[1]?.classList.contains("is-quiet")).toBe(false);
  });

  it("名字里的公式排成真公式", () => {
    const detail: ConceptDetail = {
      ...detailOf(CONCEPTS.predicates),
      title: String.raw`$\sqrt2$ 无理与素数无穷`,
    };
    const { container } = render(<StructureDetail detail={detail} />);
    const heading = container.querySelector("h4");
    expect(heading?.querySelector(".katex")).not.toBeNull();
    expect(heading?.textContent).not.toContain("$");
  });

  it("右上角的 × 关掉详情", async () => {
    const { onClose } = renderDetail(CONCEPTS.predicates);
    await userEvent.click(screen.getByRole("button", { name: structureStrings.close }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
