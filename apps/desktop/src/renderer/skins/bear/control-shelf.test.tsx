/**
 * Bear 书房块的「加一本书」小框（设计稿 shelf-pacing-1130 ②）：只填三样——
 * 书（书名或 PDF 路径）、读法、目标日期——点「让学根排一下」交给总控排草稿。
 *
 * 这里只验小框本身：开、关、校验、PDF 路径变成建议文件名、导读写进要
 * 总控照做的那段话。草稿卡另在 `draft-card.test.tsx`。
 */

import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { strings } from "../../core/strings.js";
import { shelfDraftStrings } from "../../core/shelf-draft/strings.js";
import { shelfReadingStrings } from "../../core/shelf-reading/strings.js";
import type { ControlPanelProps } from "../contract.js";
import type { CourseShelfRow, ShelfRow } from "../../core/board/panel.js";
import { ShelfTabs } from "./control-shelf-tabs.js";
import { AddBook, ShelfList } from "./control-shelf.js";

afterEach(cleanup);

const f = shelfDraftStrings.form;

function open(): { onAsk: ReturnType<typeof vi.fn> } {
  const onAsk = vi.fn();
  render(<AddBook onAsk={onAsk} />);
  return { onAsk };
}

describe("Bear 加一本书：三样", () => {
  it("opens a dialog named 加一本书 with 书 / 读法 / 目标日期", async () => {
    open();
    await userEvent.click(screen.getByRole("button", { name: strings.panel.shelfAdd }));
    const dialog = screen.getByRole("dialog", { name: f.title });
    expect(dialog.textContent).toContain(f.book);
    expect(dialog.textContent).toContain(f.mode);
    expect(dialog.textContent).toContain(f.target);
    expect(dialog.textContent).toContain(shelfReadingStrings.formHintSelf);
  });

  it("读法两个按钮是「自己读」「代读」，选代读后小字跟着变", async () => {
    open();
    await userEvent.click(screen.getByRole("button", { name: strings.panel.shelfAdd }));
    expect(screen.getByRole("button", { name: s.modes.self })).toBeTruthy();
    expect(screen.getByRole("button", { name: s.modes.proxy })).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: s.modes.proxy }));
    expect(screen.getByText(shelfReadingStrings.formHintProxy)).toBeTruthy();
    expect(screen.queryByText(shelfReadingStrings.formHintSelf)).toBeNull();
  });

  it("「做卡」默认「关」被按下", async () => {
    open();
    await userEvent.click(screen.getByRole("button", { name: strings.panel.shelfAdd }));
    expect(screen.getByText(shelfReadingStrings.formCards)).toBeTruthy();
    const off = screen.getByRole("button", { name: shelfReadingStrings.cardsWords.off });
    expect(off.getAttribute("aria-pressed")).toBe("true");
    expect(
      screen.getByRole("button", { name: shelfReadingStrings.cardsWords.on }).getAttribute("aria-pressed"),
    ).toBe("false");
  });

  it("选代读 + 开提交 → 话里含代读、mode: proxy、cards: on", async () => {
    const { onAsk } = open();
    await userEvent.click(screen.getByRole("button", { name: strings.panel.shelfAdd }));
    await userEvent.type(screen.getByLabelText(f.book), "~/Downloads/the-mom-test.pdf");
    await userEvent.click(screen.getByRole("button", { name: s.modes.proxy }));
    await userEvent.click(screen.getByRole("button", { name: shelfReadingStrings.cardsWords.on }));
    await userEvent.click(screen.getByRole("button", { name: shelfReadingStrings.formSendBook }));
    expect(onAsk).toHaveBeenCalledTimes(1);
    const text = String(onAsk.mock.calls[0]?.[0] ?? "");
    expect(text).toContain("the-mom-test");
    expect(text).toContain("代读");
    expect(text).toContain("mode: proxy");
    expect(text).toContain("cards: on");
  });

  it("默认提交：mode: self、cards: off，不含 slot: guided", async () => {
    const { onAsk } = open();
    await userEvent.click(screen.getByRole("button", { name: strings.panel.shelfAdd }));
    await userEvent.type(screen.getByLabelText(f.book), "Discrete Mathematics");
    await userEvent.click(screen.getByRole("button", { name: shelfReadingStrings.formSendBook }));
    expect(onAsk).toHaveBeenCalledTimes(1);
    const text = String(onAsk.mock.calls[0]?.[0] ?? "");
    expect(text).toContain("mode: self");
    expect(text).toContain("cards: off");
    expect(text).not.toContain("slot: guided");
  });

  it("asks for a title before sending anything", async () => {
    const { onAsk } = open();
    await userEvent.click(screen.getByRole("button", { name: strings.panel.shelfAdd }));
    await userEvent.click(screen.getByRole("button", { name: shelfReadingStrings.formSendBook }));
    expect(screen.getByRole("alert").textContent).toBe(strings.panel.addTitleMissing);
    expect(onAsk).not.toHaveBeenCalled();
  });

  it("Escape closes the form again", async () => {
    open();
    await userEvent.click(screen.getByRole("button", { name: strings.panel.shelfAdd }));
    await userEvent.type(screen.getByLabelText(f.book), "The Mom Test{Escape}");
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.getByRole("button", { name: strings.panel.shelfAdd })).toBeTruthy();
  });
});

const EPP_ROW: ShelfRow = {
  kind: "book",
  slug: "models-mark-manson",
  short: "Models",
  title: "Models",
  mode: "self",
  done: 3,
  total: 81,
  unit: "段",
  meta: "每天约 10 页 · 做卡 开",
  warn: false,
  status: "reading",
  target: null,
  readMode: "self",
  cards: "on",
  progress: "3 / 81 段",
  lastDigest: null,
};

const PROXY_ROW: ShelfRow = {
  ...EPP_ROW,
  slug: "thinking-in-systems",
  short: "Systems",
  readMode: "proxy",
  cards: "on",
  progress: "要点 2 / 12 段",
  meta: "每天一段 · 预计 12-13 读完 · 做卡 开",
  lastDigest: 2,
};

const s = shelfReadingStrings;

function renderList(
  row: ShelfRow = EPP_ROW,
  over: { shelfCourse?: CourseShelfRow[] | null } = {},
): {
  onAsk: ReturnType<typeof vi.fn>;
  onSetMode: ReturnType<typeof vi.fn>;
  onSetCards: ReturnType<typeof vi.fn>;
  onViewDigest: ReturnType<typeof vi.fn>;
} {
  const onAsk = vi.fn();
  const onSetMode = vi.fn();
  const onSetCards = vi.fn();
  const onViewDigest = vi.fn();
  render(
    <ShelfList
      rows={[row]}
      shelfCourse={over.shelfCourse ?? null}
      onAsk={onAsk}
      onSetMode={onSetMode}
      onSetCards={onSetCards}
      onViewDigest={onViewDigest}
    />,
  );
  return { onAsk, onSetMode, onSetCards, onViewDigest };
}

describe("Bear 书房代读行：看要点（读书重设计 ①）", () => {
  it("代读行有「看要点」，是操作行第一个按钮，点了 onViewDigest(slug, short, lastDigest)", async () => {
    const { onViewDigest } = renderList(PROXY_ROW);
    const acts = document.querySelector(".bear-cp-acts");
    const first = acts?.querySelector("button");
    expect(first?.textContent).toBe(s.digestView);
    await userEvent.click(screen.getByRole("button", { name: s.digestView }));
    expect(onViewDigest).toHaveBeenCalledWith("thinking-in-systems", "Systems", 2);
  });

  it("lastDigest 为 null 的代读行没有「看要点」", () => {
    renderList({ ...PROXY_ROW, lastDigest: null });
    expect(screen.queryByRole("button", { name: s.digestView })).toBeNull();
  });

  it("自己读的行没有「看要点」", () => {
    renderList(EPP_ROW);
    expect(screen.queryByRole("button", { name: s.digestView })).toBeNull();
  });
});

describe("Bear 改读法：就地展开的三选一（读书重设计 ①）", () => {
  it("点「改读法」出三选一，默认选中当前读法", async () => {
    renderList();
    await userEvent.click(screen.getByRole("button", { name: strings.panel.bookMode }));
    const group = screen.getByRole("radiogroup", { name: s.modeTitle });
    expect(group).toBeTruthy();
    expect(screen.getAllByRole("radio")).toHaveLength(3);
    expect(
      (screen.getByRole("radio", { name: new RegExp(s.modes.self) }) as HTMLElement).dataset.state,
    ).toBe("checked");
  });

  it("代读那本默认选中代读", async () => {
    renderList(PROXY_ROW);
    await userEvent.click(screen.getByRole("button", { name: strings.panel.bookMode }));
    expect(
      (screen.getByRole("radio", { name: new RegExp(s.modes.proxy) }) as HTMLElement).dataset.state,
    ).toBe("checked");
  });

  it("选「代读」点「好」→ onSetMode，不发 onAsk，选单收起", async () => {
    const { onAsk, onSetMode } = renderList();
    await userEvent.click(screen.getByRole("button", { name: strings.panel.bookMode }));
    await userEvent.click(screen.getByRole("radio", { name: new RegExp(s.modes.proxy) }));
    await userEvent.click(screen.getByRole("button", { name: s.ok }));
    expect(onSetMode).toHaveBeenCalledWith("models-mark-manson", "proxy");
    expect(onAsk).not.toHaveBeenCalled();
    expect(screen.queryByRole("radiogroup")).toBeNull();
  });

  it("选当前读法点「好」不调用", async () => {
    const { onAsk, onSetMode } = renderList();
    await userEvent.click(screen.getByRole("button", { name: strings.panel.bookMode }));
    await userEvent.click(screen.getByRole("button", { name: s.ok }));
    expect(onSetMode).not.toHaveBeenCalled();
    expect(onAsk).not.toHaveBeenCalled();
  });

  it("「换个节奏」→ onAsk 收到含 /skill:reading 的话", async () => {
    const { onAsk, onSetMode } = renderList();
    await userEvent.click(screen.getByRole("button", { name: strings.panel.bookMode }));
    await userEvent.click(screen.getByRole("button", { name: s.repace }));
    expect(onSetMode).not.toHaveBeenCalled();
    expect(onAsk).toHaveBeenCalledTimes(1);
    expect(String(onAsk.mock.calls[0]?.[0] ?? "")).toContain("/skill:reading");
  });

  it("点「取消」不发话，选单收起", async () => {
    const { onAsk, onSetMode } = renderList();
    await userEvent.click(screen.getByRole("button", { name: strings.panel.bookMode }));
    await userEvent.click(screen.getByRole("button", { name: s.cancel }));
    expect(onAsk).not.toHaveBeenCalled();
    expect(onSetMode).not.toHaveBeenCalled();
    expect(screen.queryByRole("radiogroup")).toBeNull();
  });
});

describe("Bear 书房行：标签、进度、做卡、目标日期", () => {
  it("代读行标签带 is-proxy、文字「代读」，进度「要点 2 / 12 段」", () => {
    renderList(PROXY_ROW);
    const tag = document.querySelector(".bear-cp-tag");
    expect(tag?.classList.contains("is-proxy")).toBe(true);
    expect(tag?.textContent).toBe("代读");
    expect(document.querySelector(".bear-cp-num")?.textContent).toBe("要点 2 / 12 段");
  });

  it("自己读行有「设目标日期」，代读行没有", () => {
    const self = renderList();
    expect(screen.getByRole("button", { name: strings.panel.bookTarget })).toBeTruthy();
    expect(self.onAsk).not.toHaveBeenCalled();
    cleanup();
    renderList(PROXY_ROW);
    expect(screen.queryByRole("button", { name: strings.panel.bookTarget })).toBeNull();
  });

  it("「做卡：关」点一下 → onSetCards(slug, off)；aria-pressed 随 cards", async () => {
    const { onSetCards } = renderList({ ...EPP_ROW, cards: "on" });
    const button = screen.getByRole("button", { name: s.cardsToggle(true) });
    expect(button.getAttribute("aria-pressed")).toBe("true");
    await userEvent.click(button);
    expect(onSetCards).toHaveBeenCalledWith("models-mark-manson", "off");
  });

  it("shelfCourse 两行在主课教材小标题下，没有暂停 / 改读法", () => {
    renderList(EPP_ROW, {
      shelfCourse: [
        { slug: "epp", short: "Epp", title: "Epp", unread: 2, meta: "课后读 2 条没读" },
        { slug: "ctm", short: "CTM", title: "CTM", unread: 1, meta: "课后读 1 条没读" },
      ],
    });
    expect(screen.getByText(s.courseHeading)).toBeTruthy();
    expect(screen.getByText("课后读 2 条没读")).toBeTruthy();
    expect(screen.getByText("课后读 1 条没读")).toBeTruthy();
    expect(screen.getAllByRole("button", { name: strings.panel.bookPause })).toHaveLength(1);
    expect(screen.getAllByRole("button", { name: strings.panel.bookMode })).toHaveLength(1);
  });

  it("没有在读的书时，主课教材仍然显示", () => {
    render(
      <ShelfList
        rows={[]}
        shelfCourse={[{ slug: "epp", short: "Epp", title: "Epp", unread: 2, meta: "课后读 2 条没读" }]}
        onAsk={vi.fn()}
        onSetMode={vi.fn()}
        onSetCards={vi.fn()}
      />,
    );
    expect(screen.queryByText(strings.panel.shelfEmpty)).toBeNull();
    expect(screen.getByText(s.courseHeading)).toBeTruthy();
    expect(screen.getByText("课后读 2 条没读")).toBeTruthy();
  });

  it("给了 onOpenBook 时主课教材书名是按钮，点了以 slug 调用（shelf-dialog-1204 ⑤）", async () => {
    const onOpenBook = vi.fn();
    render(
      <ShelfList
        rows={[]}
        shelfCourse={[{ slug: "ctm", short: "CTM", title: "CTM", unread: 1, meta: "课后读 1 条没读" }]}
        onAsk={vi.fn()}
        onSetMode={vi.fn()}
        onSetCards={vi.fn()}
        onOpenBook={onOpenBook}
      />,
    );
    await userEvent.click(screen.getByRole("button", { name: "CTM" }));
    expect(onOpenBook).toHaveBeenCalledWith("ctm");
  });

  it("不给 onOpenBook 时主课教材书名还是纯文字", () => {
    renderList(EPP_ROW, {
      shelfCourse: [{ slug: "ctm", short: "CTM", title: "CTM", unread: 1, meta: "课后读 1 条没读" }],
    });
    expect(screen.queryByRole("button", { name: "CTM" })).toBeNull();
    expect(screen.getByText("CTM")).toBeTruthy();
  });
});

describe("Bear 书房块：书 / 论文两个 tab", () => {
  const base = (over: Partial<ControlPanelProps> = {}): ControlPanelProps =>
    ({
      shelf: [EPP_ROW, PROXY_ROW],
      shelfCourse: null,
      unplanned: null,
      papers: { inbox: [], done: [] },
      shelfWeek: null,
      onAsk: vi.fn(),
      onSetMode: vi.fn(),
      onSetCards: vi.fn(),
      onPaperPriority: vi.fn(),
      onPaperDrop: vi.fn(),
      ...over,
    }) as ControlPanelProps;

  it("两个 tab，「书」默认选中", () => {
    render(<ShelfTabs {...base()} />);
    const tabs = screen.getAllByRole("tab");
    expect(tabs).toHaveLength(2);
    expect(tabs[0]?.getAttribute("aria-selected")).toBe("true");
    expect(tabs[1]?.getAttribute("aria-selected")).toBe("false");
  });

  it("点「论文 2」看到待读 / 读完，书栏的「加一本书」不见", async () => {
    render(
      <ShelfTabs
        {...base({
          papers: {
            inbox: [
              {
                slug: "a",
                title: "A",
                authors: "",
                year: "",
                url: "",
                file: "",
                pages: 1,
                priority: "high",
                cards: "off",
                mode: "",
                added: "2026-12-03",
                read: "",
              },
            ],
            done: [],
          },
        })}
      />,
    );
    expect(screen.getByRole("button", { name: strings.panel.shelfAdd })).toBeTruthy();
    await userEvent.click(screen.getByRole("tab", { name: s.tabPapers(1) }));
    expect(screen.getByText(s.inbox)).toBeTruthy();
    expect(screen.getByText(s.done)).toBeTruthy();
    expect(screen.queryByRole("button", { name: strings.panel.shelfAdd })).toBeNull();
  });

  it("左右方向键在两个 tab 间切换", async () => {
    render(<ShelfTabs {...base()} />);
    const booksTab = screen.getByRole("tab", { name: s.tabBooks });
    booksTab.focus();
    await userEvent.keyboard("{ArrowRight}");
    expect(screen.getByRole("tab", { name: s.tabPapers(0) }).getAttribute("aria-selected")).toBe("true");
  });
});
