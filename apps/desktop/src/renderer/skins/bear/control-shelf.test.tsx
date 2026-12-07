/**
 * Bear 书房块（shelf-1206 ①）：书单按科目分组，一本书一行——书名、一行状态、
 * 读法下拉、做卡开关；没排的资料并进分组；「科目页 →」「和总控说 →」两个跳转。
 * 排期类动作（暂停 / 恢复 / 设目标日期）不再画在这里，改成「跟总控说」。
 *
 * 「加一本书」小框照旧（设计稿 shelf-pacing-1130 ②）：书、读法、做卡、目标日期。
 */

import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { strings } from "../../core/strings.js";
import { shelfDraftStrings } from "../../core/shelf-draft/strings.js";
import { shelfReadingStrings } from "../../core/shelf-reading/strings.js";
import { bookStrings } from "../../core/shelf-book/strings.js";
import type { ControlPanelProps } from "../contract.js";
import type { CourseShelfRow, ShelfRow, UnplannedMaterial } from "../../core/board/panel.js";
import { ShelfTabs } from "./control-shelf-tabs.js";
import { AddBook, ShelfList } from "./control-shelf.js";
import { ShellNavContext, type ShellNav } from "./tiles-context.js";

afterEach(cleanup);

const f = shelfDraftStrings.form;
const s = shelfReadingStrings;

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

function bookRow(over: Partial<ShelfRow> & { slug: string; subject: string | null }): ShelfRow {
  return {
    kind: "book",
    short: over.slug,
    title: over.slug,
    mode: "self",
    done: 0,
    total: 14,
    unit: "节",
    meta: "",
    warn: false,
    status: "reading",
    target: null,
    readMode: "self",
    cards: "off",
    progress: "0 / 14 节",
    lastDigest: null,
    line: "周一、三 · 0 / 14 节 · 预计 01-20 读完",
    ...over,
  };
}

function courseRow(over: Partial<CourseShelfRow> & { slug: string; subject: string | null }): CourseShelfRow {
  return { short: over.slug, title: over.slug, unread: 1, meta: "课后读 1 条没读", ...over };
}

const CTM = courseRow({ slug: "CTM", subject: "programming-paradigms", unread: 3 });
const EPP = courseRow({ slug: "Epp", subject: "discrete-math", unread: 5 });
const EFFECTIVE_C = bookRow({
  slug: "effective-c",
  short: "Effective C",
  title: "Effective C（第 2 版）",
  subject: "c-systems-programming",
  cards: "on",
});
const MODELS = bookRow({
  slug: "models-mark-manson",
  short: "Models",
  title: "Models（Mark Manson）",
  subject: null,
  readMode: "proxy",
  cards: "on",
  progress: "要点 1 / 26 段",
  line: "周一、五、六 · 要点 1 / 26 段",
  lastDigest: 2,
});
const DAVIES: UnplannedMaterial = {
  subject: "discrete-math",
  subjectTitle: "离散数学",
  title: "Davies《A Cool Brisk Walk》",
  type: "书籍",
  role: "预习",
};

const DOMAINS = [
  { id: "discrete-math", title: "离散数学", pages: 0, terms: 0, fresh: 0 },
  { id: "programming-paradigms", title: "编程语言与编程范式", pages: 0, terms: 0, fresh: 0 },
  { id: "c-systems-programming", title: "C 与系统编程", pages: 0, terms: 0, fresh: 0 },
];

interface Handles {
  onAsk: ReturnType<typeof vi.fn>;
  onSetMode: ReturnType<typeof vi.fn>;
  onSetCards: ReturnType<typeof vi.fn>;
  onViewDigest: ReturnType<typeof vi.fn>;
  nav: ShellNav;
}

function panelProps(over: Partial<ControlPanelProps> = {}): ControlPanelProps {
  return {
    shelf: [EFFECTIVE_C, MODELS],
    shelfCourse: [CTM, EPP],
    unplanned: [DAVIES],
    domains: DOMAINS,
    papers: { inbox: [], done: [] },
    shelfWeek: null,
    onAsk: vi.fn(),
    onSetMode: vi.fn(),
    onSetCards: vi.fn(),
    onPaperPriority: vi.fn(),
    onPaperDrop: vi.fn(),
    ...over,
  } as ControlPanelProps;
}

/** 书页签整块（带外壳的跳转），用来验分组与两个链接。 */
function renderTabs(over: Partial<ControlPanelProps> = {}): Handles {
  const props = panelProps(over);
  const nav: ShellNav = { openSubject: vi.fn(), openChat: vi.fn() };
  render(
    <ShellNavContext.Provider value={nav}>
      <ShelfTabs {...props} />
    </ShellNavContext.Provider>,
  );
  return {
    onAsk: props.onAsk as ReturnType<typeof vi.fn>,
    onSetMode: props.onSetMode as ReturnType<typeof vi.fn>,
    onSetCards: props.onSetCards as ReturnType<typeof vi.fn>,
    onViewDigest: (props.onViewDigest ?? vi.fn()) as ReturnType<typeof vi.fn>,
    nav,
  };
}

function groupTitles(): string[] {
  return [...document.querySelectorAll(".bear-shelf-group-h b")].map((node) => node.textContent ?? "");
}

function lineOf(name: string): HTMLElement {
  const line = [...document.querySelectorAll<HTMLElement>(".bear-shelf-line")].find((node) =>
    (node.querySelector(".bear-shelf-nm")?.textContent ?? "").startsWith(name),
  );
  if (line === undefined) throw new Error(`没有 ${name} 这一行`);
  return line;
}

describe("Bear 书房书单：按科目分组（shelf-1206 ①）", () => {
  it("四组按科目顺序排，「不属于科目」在最后且没有「科目页 →」", () => {
    renderTabs();
    expect(document.querySelectorAll(".bear-shelf-group")).toHaveLength(4);
    expect(groupTitles()).toEqual(["离散数学", "编程语言与编程范式", "C 与系统编程", "不属于科目"]);
    const orphan = document.querySelectorAll(".bear-shelf-group")[3];
    expect(orphan?.querySelector(".bear-shelf-group-h")?.textContent).not.toContain(s.subjectLink);
    // 组内顺序：跟课读 → 书 → 没排的资料。
    expect(
      [...(lineOf("Epp").parentElement?.children ?? [])].map(
        (node) => node.querySelector(".bear-shelf-nm")?.firstChild?.textContent,
      ),
    ).toEqual(["Epp", "Davies《A Cool Brisk Walk》"]);
  });

  it("点「科目页 →」打开那一科；点「和总控说 →」回到总控对话", async () => {
    const { nav } = renderTabs();
    await userEvent.click(screen.getAllByRole("button", { name: s.subjectLink })[0]!);
    expect(nav.openSubject).toHaveBeenCalledWith("discrete-math");
    await userEvent.click(screen.getByRole("button", { name: s.askControlLink }));
    expect(nav.openChat).toHaveBeenCalledTimes(1);
    expect(document.querySelector(".bear-shelf-askline")?.textContent).toContain(s.askControl);
  });

  it("没有外壳跳转时两个链接都不画", () => {
    render(<ShelfTabs {...panelProps()} />);
    expect(screen.queryByRole("button", { name: s.subjectLink })).toBeNull();
    expect(screen.queryByRole("button", { name: s.askControlLink })).toBeNull();
  });

  it("自己读那行：读法下拉三选一、做卡开关随 cards、行内没有暂停 / 设目标日期", async () => {
    const { onSetCards } = renderTabs();
    const line = lineOf("Effective C");
    expect(line.querySelector(".bear-shelf-nm small")?.textContent).toBe(
      "周一、三 · 0 / 14 节 · 预计 01-20 读完",
    );
    expect(line.textContent).not.toContain(strings.panel.bookPause);
    expect(line.textContent).not.toContain(strings.panel.bookTarget);

    await userEvent.click(screen.getByRole("button", { name: s.modeTrigger(s.modes.self) }));
    expect(screen.getByRole("radiogroup", { name: s.modeTitle })).toBeTruthy();
    expect(screen.getAllByRole("radio")).toHaveLength(3);
    expect((screen.getByRole("radio", { name: new RegExp(s.modes.self) }) as HTMLElement).dataset.state).toBe(
      "checked",
    );
    await userEvent.click(screen.getByRole("button", { name: s.cancel }));

    const cards = within(line).getByRole("button", { name: s.cardsState(true) });
    expect(cards.getAttribute("aria-pressed")).toBe("true");
    await userEvent.click(cards);
    expect(onSetCards).toHaveBeenCalledWith("effective-c", "off");
  });

  it("主课教材行：状态写课后读，「跟课读」是标签不是按钮", () => {
    renderTabs();
    const line = lineOf("Epp");
    expect(line.querySelector(".bear-shelf-nm small")?.textContent).toBe(s.courseLine(5));
    expect(line.querySelector(".bear-cp-tag.is-course")?.textContent).toBe(s.modes.course);
    expect(line.querySelectorAll("button")).toHaveLength(0);
  });

  it("没排的资料行：状态「没排 · 预习」，行内没有按钮", () => {
    renderTabs();
    const line = lineOf("Davies");
    expect(line.querySelector(".bear-shelf-nm small")?.textContent).toBe(s.unplannedLine("预习"));
    expect(line.querySelectorAll("button")).toHaveLength(0);
  });

  it("导读课行：右边是「导读」标签，没有读法下拉", () => {
    render(
      <ShelfList
        rows={[
          bookRow({
            slug: "ds-guide",
            subject: "data-structures",
            kind: "guide",
            line: "2 / 10 节 · 周二、周四",
          }),
        ]}
        shelfCourse={null}
        unplanned={[]}
        subjects={[{ id: "data-structures", title: "数据结构与算法" }]}
        onAsk={vi.fn()}
        onSetMode={vi.fn()}
        onSetCards={vi.fn()}
      />,
    );
    const line = lineOf("ds-guide");
    expect(line.querySelector(".bear-cp-tag")?.textContent).toBe(strings.cycle.auxTag);
    expect(line.querySelectorAll("button")).toHaveLength(0);
  });

  it("代读行有「看要点」，点了 onViewDigest(slug, short, lastDigest)", async () => {
    const { onViewDigest } = renderTabs({ onViewDigest: vi.fn() });
    await userEvent.click(screen.getByRole("button", { name: s.digestView }));
    expect(onViewDigest).toHaveBeenCalledWith("models-mark-manson", "Models", 2);
  });

  it("有外壳跳转时书和主课教材行有「打开 →」，导读 / 没排的资料行没有", async () => {
    const openBook = vi.fn();
    render(
      <ShellNavContext.Provider value={{ openSubject: vi.fn(), openChat: vi.fn(), openBook }}>
        <ShelfTabs {...panelProps()} />
      </ShellNavContext.Provider>,
    );
    const bookLine = lineOf("Effective C");
    const courseLine = lineOf("Epp");
    expect(within(bookLine).getByRole("button", { name: bookStrings.open })).toBeTruthy();
    expect(within(courseLine).getByRole("button", { name: bookStrings.open })).toBeTruthy();
    expect(within(lineOf("Davies")).queryByRole("button", { name: bookStrings.open })).toBeNull();

    await userEvent.click(within(bookLine).getByRole("button", { name: bookStrings.open }));
    expect(openBook).toHaveBeenCalledWith("effective-c", "Effective C");
    await userEvent.click(within(courseLine).getByRole("button", { name: bookStrings.open }));
    expect(openBook).toHaveBeenCalledWith("Epp", "Epp");
  });

  it("导读课行：有 openBook 时也不画「打开 →」", () => {
    render(
      <ShellNavContext.Provider
        value={{ openSubject: vi.fn(), openChat: vi.fn(), openBook: vi.fn() }}
      >
        <ShelfList
          rows={[
            bookRow({
              slug: "ds-guide",
              subject: "data-structures",
              kind: "guide",
              line: "2 / 10 节 · 周二、周四",
            }),
          ]}
          shelfCourse={null}
          unplanned={[]}
          subjects={[{ id: "data-structures", title: "数据结构与算法" }]}
          onAsk={vi.fn()}
          onSetMode={vi.fn()}
          onSetCards={vi.fn()}
        />
      </ShellNavContext.Provider>,
    );
    expect(within(lineOf("ds-guide")).queryByRole("button", { name: bookStrings.open })).toBeNull();
  });

  it("rows 或 unplanned 还在读时显示「正在读…」", () => {
    render(
      <ShelfList
        rows={null}
        shelfCourse={null}
        unplanned={null}
        subjects={null}
        onAsk={vi.fn()}
        onSetMode={vi.fn()}
        onSetCards={vi.fn()}
      />,
    );
    expect(screen.getByText(strings.panel.blockLoading)).toBeTruthy();
  });
});

describe("Bear 改读法：就地展开的三选一（读书重设计 ①）", () => {
  it("选「代读」点「好」→ onSetMode，不发 onAsk，选单收起", async () => {
    const { onAsk, onSetMode } = renderTabs();
    await userEvent.click(screen.getByRole("button", { name: s.modeTrigger(s.modes.self) }));
    await userEvent.click(screen.getByRole("radio", { name: new RegExp(s.modes.proxy) }));
    await userEvent.click(screen.getByRole("button", { name: s.ok }));
    expect(onSetMode).toHaveBeenCalledWith("effective-c", "proxy");
    expect(onAsk).not.toHaveBeenCalled();
    expect(screen.queryByRole("radiogroup")).toBeNull();
  });

  it("选当前读法点「好」不调用", async () => {
    const { onAsk, onSetMode } = renderTabs();
    await userEvent.click(screen.getByRole("button", { name: s.modeTrigger(s.modes.self) }));
    await userEvent.click(screen.getByRole("button", { name: s.ok }));
    expect(onSetMode).not.toHaveBeenCalled();
    expect(onAsk).not.toHaveBeenCalled();
  });

  it("「换个节奏」→ onAsk 收到含 /skill:reading 的话", async () => {
    const { onAsk, onSetMode } = renderTabs();
    await userEvent.click(screen.getByRole("button", { name: s.modeTrigger(s.modes.self) }));
    await userEvent.click(screen.getByRole("button", { name: s.repace }));
    expect(onSetMode).not.toHaveBeenCalled();
    expect(onAsk).toHaveBeenCalledTimes(1);
    expect(String(onAsk.mock.calls[0]?.[0] ?? "")).toContain("/skill:reading");
  });

  it("展开的选单是这一行的直接子元素，排在书名之后（真机 12-06：不换行时书名被挤成竖排）", async () => {
    renderTabs();
    const line = lineOf("Effective C");
    await userEvent.click(screen.getByRole("button", { name: s.modeTrigger(s.modes.self) }));
    const menu = line.querySelector(":scope > .bear-cp-mode");
    expect(menu).not.toBeNull();
    const name = line.querySelector(".bear-shelf-nm");
    expect(name?.compareDocumentPosition(menu as Node)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
  });

  it("代读那本的下拉默认选中代读", async () => {
    renderTabs();
    await userEvent.click(screen.getByRole("button", { name: s.modeTrigger(s.modes.proxy) }));
    expect(
      (screen.getByRole("radio", { name: new RegExp(s.modes.proxy) }) as HTMLElement).dataset.state,
    ).toBe("checked");
  });
});

describe("Bear 书房块：书 / 论文两个 tab", () => {
  it("两个 tab，「书」默认选中", () => {
    render(<ShelfTabs {...panelProps()} />);
    const tabs = screen.getAllByRole("tab");
    expect(tabs).toHaveLength(2);
    expect(tabs[0]?.getAttribute("aria-selected")).toBe("true");
    expect(tabs[1]?.getAttribute("aria-selected")).toBe("false");
  });

  it("点「论文 2」看到待读 / 读完，书栏的「加一本书」不见", async () => {
    render(
      <ShelfTabs
        {...panelProps({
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
    render(<ShelfTabs {...panelProps()} />);
    const booksTab = screen.getByRole("tab", { name: s.tabBooks });
    booksTab.focus();
    await userEvent.keyboard("{ArrowRight}");
    expect(screen.getByRole("tab", { name: s.tabPapers(0) }).getAttribute("aria-selected")).toBe("true");
  });
});
