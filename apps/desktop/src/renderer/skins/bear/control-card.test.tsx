import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { ControlCardProps } from "../contract.js";
import type { ControlCardRow } from "../../core/board/control-card.js";
import { strings } from "../../core/strings.js";
import { ControlCard } from "./control-card.js";

afterEach(cleanup);

const card = strings.control.card;

const today: ControlCardRow = {
  group: "lesson",
  mark: "now",
  text: "离散 D5 · §2.1",
  button: "开课 →",
  action: { kind: "study", slug: "epp" },
  hint: null,
  lessons: [{ slug: "epp", name: "离散", id: "D5", content: "§2.1", date: "2026-11-15" }],
};

const missedC: ControlCardRow = {
  group: "lesson",
  mark: "plan",
  missed: true,
  text: "导读课 · C 语言 D1 · Ch1",
  sub: "原排 11-11",
  button: "开课 →",
  action: { kind: "study", slug: "c" },
  hint: null,
  lessons: [{ slug: "c", name: "C 语言", id: "D1", content: "Ch1", date: "2026-11-11" }],
};

const missedCtm: ControlCardRow = {
  group: "lesson",
  mark: "plan",
  missed: true,
  text: "CTM 2 节",
  sub: "原排 11-12",
  button: "开课 →",
  action: { kind: "study", slug: "ctm" },
  hint: null,
  lessons: [
    { slug: "ctm", name: "CTM", id: "D3", content: "Ch3", date: "2026-11-12" },
    { slug: "ctm", name: "CTM", id: "D4", content: "Ch4", date: "2026-11-14" },
  ],
};

const missedDs: ControlCardRow = {
  group: "lesson",
  mark: "plan",
  missed: true,
  text: "数据结构 D7 · §2.1",
  sub: "原排 11-13",
  button: "开课 →",
  action: { kind: "study", slug: "ds" },
  hint: null,
  lessons: [{ slug: "ds", name: "数据结构", id: "D7", content: "§2.1", date: "2026-11-13" }],
};

function props(rows: ControlCardRow[]): ControlCardProps {
  return {
    view: { headline: "C1 · 第 2 周", rows },
    onAction: vi.fn(),
    onAskBrief: vi.fn(),
    busy: false,
    error: null,
    extract: null,
    older: null,
  };
}

const accompany: ControlCardRow = {
  mark: "now",
  text: "陪读一段",
  button: null,
  action: null,
  hint: null,
  side: { label: "陪读 →", action: { kind: "accompany", prompt: "陪我读", book: null } },
};

/** The fold line's button, by class: its text mixes the label, the names and 展开. */
function foldButton(): HTMLButtonElement | null {
  return document.querySelector<HTMLButtonElement>(".bear-cc-fold-btn");
}

describe("Bear 今日卡 · 每日必做", () => {
  it("已勾的行勾选框可点，点了触发 routineUncheck", () => {
    const onAction = vi.fn();
    const row: ControlCardRow = {
      group: "review",
      mark: "done",
      text: "背单词 30 个",
      button: null,
      action: { kind: "routineUncheck", name: "背单词 30 个" },
      hint: null,
    };
    render(<ControlCard {...{ ...props([row]), onAction }} />);
    const box = screen.getByRole("checkbox");
    expect((box as HTMLButtonElement).disabled).toBe(false);
    fireEvent.click(box);
    expect(onAction).toHaveBeenCalledWith(row);
  });
});

describe("Bear 今日卡 · 不能发时按钮变灰", () => {
  it("greys 让总控说说今天 / 开课 / 陪读 while busy and enables them again", () => {
    const onAction = vi.fn();
    const onAskBrief = vi.fn();
    const base = props([today, accompany]);
    const view = render(<ControlCard {...base} onAction={onAction} onAskBrief={onAskBrief} busy />);
    const ask = screen.getByRole("button", { name: card.askBrief }) as HTMLButtonElement;
    const start = screen.getByRole("button", { name: card.study }) as HTMLButtonElement;
    const side = screen.getByRole("button", { name: "陪读 →" }) as HTMLButtonElement;
    expect(ask.disabled).toBe(true);
    expect(start.disabled).toBe(true);
    expect(side.disabled).toBe(true);
    fireEvent.click(ask);
    fireEvent.click(start);
    fireEvent.click(side);
    expect(onAskBrief).not.toHaveBeenCalled();
    expect(onAction).not.toHaveBeenCalled();
    view.rerender(<ControlCard {...base} onAction={onAction} onAskBrief={onAskBrief} busy={false} />);
    expect(ask.disabled).toBe(false);
    expect(start.disabled).toBe(false);
    expect(side.disabled).toBe(false);
  });
});

describe("Bear 今日卡 · 公式标题", () => {
  it("今日卡条目里的公式排成真公式，看得见的文字里没有 $", () => {
    const row: ControlCardRow = {
      ...today,
      text: String.raw`$\sqrt2$ 无理与素数无穷`,
    };
    const { container } = render(<ControlCard {...props([row])} />);
    const text = container.querySelector(".bear-cc-text");
    expect(text?.querySelector(".katex")).not.toBeNull();
    expect(text?.textContent).not.toContain("$");
  });
});

describe("Bear 今日卡 · 之前没上的 N 节", () => {
  it("keeps today's rows and folds the missed ones under one line", () => {
    render(<ControlCard {...props([today, missedC, missedCtm])} />);
    expect(screen.getByText("离散 D5 · §2.1")).toBeTruthy();
    expect(screen.queryByText("导读课 · C 语言 D1 · Ch1")).toBeNull();
    expect(screen.queryByText("CTM 2 节")).toBeNull();
    const button = foldButton();
    expect(button).not.toBeNull();
    expect(button!.textContent).toContain(card.missedFold(3));
    expect(button!.getAttribute("aria-expanded")).toBe("false");
  });

  it("opens and closes again on click", () => {
    render(<ControlCard {...props([today, missedC, missedCtm])} />);
    fireEvent.click(foldButton()!);
    expect(screen.getByText("导读课 · C 语言 D1 · Ch1")).toBeTruthy();
    expect(screen.getByText("CTM 2 节")).toBeTruthy();
    expect(foldButton()!.getAttribute("aria-expanded")).toBe("true");
    expect(foldButton()!.textContent).toContain(card.missedClose);
    fireEvent.click(foldButton()!);
    expect(screen.queryByText("导读课 · C 语言 D1 · Ch1")).toBeNull();
    expect(foldButton()!.getAttribute("aria-expanded")).toBe("false");
  });

  it("starts open when today has no other 上课 row", () => {
    render(<ControlCard {...props([missedC])} />);
    expect(screen.getByText("导读课 · C 语言 D1 · Ch1")).toBeTruthy();
    const button = foldButton();
    expect(button).not.toBeNull();
    expect(button!.getAttribute("aria-expanded")).toBe("true");
    expect(button!.textContent).toContain(card.missedClose);
  });

  it("draws no fold line when nothing is missed", () => {
    render(<ControlCard {...props([today])} />);
    expect(screen.getByText("离散 D5 · §2.1")).toBeTruthy();
    expect(foldButton()).toBeNull();
  });

  it("CTM 三节没学各占一行时，折叠行仍写 3 节，展开后有 D6、D7、D8 三行", () => {
    const missed = ["D6", "D7", "D8"].map((id, index): ControlCardRow => ({
      group: "lesson",
      mark: "plan",
      missed: true,
      text: card.missedRow("CTM", id, `第 ${id} 课`),
      sub: card.missedSub(`2026-11-1${index}`),
      button: card.study,
      action: { kind: "study", slug: "ctm", lesson: id },
      hint: null,
      lessons: [{ slug: "ctm", name: "CTM", id, content: `第 ${id} 课`, date: `2026-11-1${index}` }],
    }));
    render(<ControlCard {...props([today, ...missed])} />);
    expect(foldButton()!.textContent).toContain(card.missedFold(3));
    fireEvent.click(foldButton()!);
    expect(screen.getByText(card.missedRow("CTM", "D8", "第 D8 课"))).toBeTruthy();
    expect(screen.getAllByRole("button", { name: card.study })).toHaveLength(4);
  });

  it("names at most three lessons in the fold line", () => {
    render(<ControlCard {...props([today, missedC, missedCtm])} />);
    expect(foldButton()!.textContent).toContain("C 语言 D1、CTM D3、CTM D4");
    expect(foldButton()!.textContent).not.toContain("…");
    cleanup();
    render(<ControlCard {...props([today, missedC, missedCtm, missedDs])} />);
    expect(foldButton()!.textContent).toContain("C 语言 D1、CTM D3、CTM D4…");
    expect(foldButton()!.textContent).not.toContain("数据结构 D7");
  });
});
