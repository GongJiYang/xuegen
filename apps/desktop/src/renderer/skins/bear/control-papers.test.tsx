/** Bear 总控「书房」论文栏（读书重设计 ①）：待读 / 读完、代读 / 自己读、改优先级、不读了。 */

import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { Paper, PaperList } from "@shared/shelf-reading.js";
import { shelfReadingStrings } from "../../core/shelf-reading/strings.js";
import { ShelfPapers } from "./control-papers.js";

afterEach(cleanup);

const s = shelfReadingStrings;

const ATTENTION: Paper = {
  slug: "attention-is-all-you-need",
  title: "Attention Is All You Need",
  authors: "Vaswani et al.",
  year: "2017",
  url: "https://arxiv.org/abs/1706.03762",
  file: "raw/papers/attention-is-all-you-need.pdf",
  pages: 15,
  priority: "high",
  cards: "off",
  mode: "",
  added: "2026-12-03",
  read: "",
};

const TAR_PIT: Paper = {
  ...ATTENTION,
  slug: "out-of-the-tar-pit",
  title: "Out of the Tar Pit",
  url: "",
  pages: 66,
  priority: "medium",
  added: "2026-12-02",
};

const DONE: Paper = {
  ...ATTENTION,
  slug: "why-functional-programming-matters",
  title: "Why Functional Programming Matters",
  url: "",
  priority: "medium",
  mode: "proxy",
  cards: "off",
  added: "2026-11-24",
  read: "2026-12-01",
};

const PAPERS: PaperList = { inbox: [ATTENTION, TAR_PIT], done: [DONE] };

function renderPapers(over: { papers?: PaperList | null; } = {}): {
  onAsk: ReturnType<typeof vi.fn>;
  onPaperPriority: ReturnType<typeof vi.fn>;
  onPaperDrop: ReturnType<typeof vi.fn>;
  onViewPaper: ReturnType<typeof vi.fn>;
} {
  const onAsk = vi.fn();
  const onPaperPriority = vi.fn();
  const onPaperDrop = vi.fn();
  const onViewPaper = vi.fn();
  render(
    <ShelfPapers
      papers={over.papers === undefined ? PAPERS : over.papers}
      onAsk={onAsk}
      onPaperPriority={onPaperPriority}
      onPaperDrop={onPaperDrop}
      onViewPaper={onViewPaper}
    />,
  );
  return { onAsk, onPaperPriority, onPaperDrop, onViewPaper };
}

describe("Bear 论文栏：待读 / 读完", () => {
  it("待读按传入顺序，meta 认 arXiv 与 PDF", () => {
    renderPapers();
    expect(screen.getByText(ATTENTION.title)).toBeTruthy();
    expect(screen.getByText(TAR_PIT.title)).toBeTruthy();
    expect(screen.getByText("arXiv 1706.03762 · 15 页 · 12-03 收进来")).toBeTruthy();
    expect(screen.getByText("PDF · 66 页 · 12-02 收进来")).toBeTruthy();
    const names = [...document.querySelectorAll(".bear-cp-name")].map((el) => el.textContent ?? "");
    expect(names.findIndex((text) => text.includes(ATTENTION.title))).toBeLessThan(
      names.findIndex((text) => text.includes(TAR_PIT.title)),
    );
  });

  it("「代读」「自己读」各调 onAsk 一次且话里含论文 slug", async () => {
    const { onAsk } = renderPapers();
    await userEvent.click(screen.getAllByRole("button", { name: s.actProxy })[0]!);
    expect(onAsk).toHaveBeenCalledTimes(1);
    expect(String(onAsk.mock.calls[0]?.[0] ?? "")).toContain(ATTENTION.slug);
    await userEvent.click(screen.getAllByRole("button", { name: s.actSelf })[0]!);
    expect(onAsk).toHaveBeenCalledTimes(2);
    expect(String(onAsk.mock.calls[1]?.[0] ?? "")).toContain(ATTENTION.slug);
  });

  it("「改优先级」→ 点「低」→ onPaperPriority(slug, \"low\") 并收起", async () => {
    const { onPaperPriority } = renderPapers();
    await userEvent.click(screen.getAllByRole("button", { name: s.actPriority })[0]!);
    await userEvent.click(screen.getByRole("button", { name: s.priority.low }));
    expect(onPaperPriority).toHaveBeenCalledWith(ATTENTION.slug, "low");
    expect(screen.queryByRole("button", { name: s.priority.low })).toBeNull();
  });

  it("「不读了」第一次不调用、文字变「确定不读了？」，再点调用 onPaperDrop", async () => {
    const { onPaperDrop } = renderPapers();
    await userEvent.click(screen.getAllByRole("button", { name: s.actDrop })[0]!);
    expect(onPaperDrop).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole("button", { name: s.actDropConfirm }));
    expect(onPaperDrop).toHaveBeenCalledWith(ATTENTION.slug);
  });

  it("papers === null 显示「加载中…」，底部仍有「加论文」「找论文」", () => {
    renderPapers({ papers: null });
    expect(screen.getByText(s.papersLoading)).toBeTruthy();
    expect(screen.getByRole("button", { name: s.addPaper })).toBeTruthy();
    expect(screen.getByRole("button", { name: s.findPaper })).toBeTruthy();
  });

  it("读完行有读法标签，meta「12-01 · 做卡 关」", () => {
    renderPapers();
    expect(screen.getByText(DONE.title)).toBeTruthy();
    expect(screen.getByText("12-01 · 做卡 关")).toBeTruthy();
    expect(screen.getAllByText(s.modes.proxy).length).toBeGreaterThan(0);
  });

  it("读完的论文有「看要点」，点了 onViewPaper(slug, title)；待读的没有", async () => {
    const { onViewPaper } = renderPapers();
    expect(screen.getAllByRole("button", { name: s.digestView })).toHaveLength(1);
    await userEvent.click(screen.getByRole("button", { name: s.digestView }));
    expect(onViewPaper).toHaveBeenCalledWith(DONE.slug, DONE.title);
  });
});

describe("Bear 加论文表单（读书重设计 ②）", () => {
  it("展开的表单挂在前一块的底部行 .bear-cp-foot 里，向上弹", async () => {
    renderPapers();
    await userEvent.click(screen.getByRole("button", { name: s.addPaper }));
    const dialog = screen.getByRole("dialog", { name: s.formPaperTitle });
    expect(dialog.closest(".bear-cp-foot")).not.toBeNull();
  });

  it("点「加论文」出 dialog，空链接点「收进来」出 alert 且不发", async () => {
    const { onAsk } = renderPapers();
    await userEvent.click(screen.getByRole("button", { name: s.addPaper }));
    const dialog = screen.getByRole("dialog", { name: s.formPaperTitle });
    expect(dialog).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: s.formPaperSend }));
    expect(screen.getByRole("alert").textContent).toBe(s.formPaperMissing);
    expect(onAsk).not.toHaveBeenCalled();
  });

  it("填 arXiv、选「高」「开」→ onAsk 含链接、优先级 高、做卡 开", async () => {
    const { onAsk } = renderPapers();
    await userEvent.click(screen.getByRole("button", { name: s.addPaper }));
    await userEvent.type(
      screen.getByLabelText(s.formPaperLink),
      "https://arxiv.org/abs/1706.03762",
    );
    await userEvent.click(screen.getByRole("button", { name: s.priority.high }));
    await userEvent.click(screen.getByRole("button", { name: s.cardsWords.on }));
    await userEvent.click(screen.getByRole("button", { name: s.formPaperSend }));
    expect(onAsk).toHaveBeenCalledTimes(1);
    const text = String(onAsk.mock.calls[0]?.[0] ?? "");
    expect(text).toContain("https://arxiv.org/abs/1706.03762");
    expect(text).toContain("优先级 高");
    expect(text).toContain("做卡 开");
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("Esc 收起表单", async () => {
    renderPapers();
    await userEvent.click(screen.getByRole("button", { name: s.addPaper }));
    await userEvent.type(screen.getByLabelText(s.formPaperLink), "{Escape}");
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.getByRole("button", { name: s.addPaper })).toBeTruthy();
  });
});
