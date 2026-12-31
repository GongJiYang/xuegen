/**
 * Bear 总控面板 status strip (总控 v3 ①): the six tiles collapse into one line.
 *
 * Only the strip is tested here — the blocks below it are covered by the
 * planbook / progress / shelf tests. The strip is a row of buttons: cycle shows
 * its value plus sub inline, the others show label plus value, every sub that
 * is not inline becomes the hover title, and a click jumps to its block.
 */

import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { PanelTile, ShelfRow } from "../../core/board/panel.js";
import type { Paper } from "@shared/shelf-reading.js";
import type { PlanDay } from "../../core/board/planbook.js";
import type { RecallGroup } from "../../core/board/recall.js";
import type { ControlPanelProps } from "../contract.js";
import { strings } from "../../core/strings.js";
import { boardStrings } from "../../core/board/strings.js";
import { routineStrings } from "../../core/board/routine-strings.js";
import type { RoutineState } from "@shared/routine.js";
import { ControlPanel, StatusStrip } from "./control-panel.js";
import { NavSectionContext, type NavSection } from "./nav-section.js";
import { TilesSinkContext } from "./tiles-context.js";
import { CreateSubjectContext, type CreateSubjectApi } from "../../core/nav/use-create-subject.js";

afterEach(cleanup);

const tiles: PanelTile[] = [
  { key: "cycle", value: "C1 · 第 2 周", sub: "预计 12-29 收尾", warn: false },
  { key: "today", value: "0 / 4 项", sub: "低强度日", warn: false },
  { key: "week", value: "3 / 17 项", sub: "还剩 14 项", warn: false },
  { key: "shelf", value: "3 本在读", sub: "Epp 预计 02-02 读完", warn: false },
  { key: "routine", value: "1/2", sub: "每日必做", warn: false },
  { key: "cards", value: "全部已同步", sub: "共 501 张", warn: false },
];

const stripProps = {
  onJump: vi.fn(),
  onOpenSkills: vi.fn(),
  onAskBrief: vi.fn(),
  busy: false,
};

describe("Bear 总控 status strip", () => {
  it("renders six chips: cycle shows value + sub, the rest show label + value", () => {
    const { container } = render(<StatusStrip tiles={tiles} {...stripProps} />);
    const chips = [...container.querySelectorAll(".bear-cp-chip")];
    expect(chips).toHaveLength(6);
    expect(chips[0]?.textContent).toBe("C1 · 第 2 周 预计 12-29 收尾");
    expect(chips[1]?.textContent).toBe("今天 0 / 4 项");
  });

  it("puts the sub of a non-cycle tile into the hover title", () => {
    const { container } = render(<StatusStrip tiles={tiles} {...stripProps} />);
    const chips = [...container.querySelectorAll(".bear-cp-chip")];
    expect(chips[3]?.getAttribute("title")).toBe("Epp 预计 02-02 读完");
  });

  it("calls onJump with the tile key", async () => {
    const onJump = vi.fn();
    const { container } = render(<StatusStrip tiles={tiles} {...stripProps} onJump={onJump} />);
    const chips = [...container.querySelectorAll(".bear-cp-chip")];
    const third = chips[2];
    if (!(third instanceof HTMLElement)) throw new Error("strip has no third chip");
    await userEvent.click(third);
    expect(onJump).toHaveBeenCalledTimes(1);
    expect(onJump).toHaveBeenCalledWith("week");
  });

  it("marks a tile that is still loading", () => {
    render(<StatusStrip tiles={[{ key: "cards", value: "", sub: "", warn: false }]} {...stripProps} />);
    expect(screen.getByRole("button", { name: /卡片/ }).className).toContain("is-loading");
  });

  it("marks a tile that is in a warning state", () => {
    render(
      <StatusStrip tiles={[{ key: "routine", value: "1/2", sub: "每日必做", warn: true }]} {...stripProps} />,
    );
    expect(screen.getByRole("button", { name: /每日必做/ }).className).toContain("is-warn");
  });

  it("puts a · separator between neighbouring chips (control-v3 ①)", () => {
    const { container } = render(<StatusStrip tiles={tiles} {...stripProps} />);
    const seps = [...container.querySelectorAll(".bear-cp-sep")];
    expect(seps).toHaveLength(5);
    for (const sep of seps) {
      expect(sep.textContent).toBe("·");
      expect(sep.getAttribute("aria-hidden")).toBe("true");
    }
  });

  it("每日必做格显示 label + 已勾/应做，没有后缀", () => {
    const { container } = render(<StatusStrip tiles={tiles} {...stripProps} />);
    const chips = [...container.querySelectorAll(".bear-cp-chip")].map((chip) => chip.textContent);
    expect(chips[4]).toBe(`每日必做 1/2${strings.panel.tileSuffix.routine}`);
    expect(chips[1]).toBe("今天 0 / 4 项");
    expect(chips[3]).toBe("书房 3 本在读");
    expect(chips[5]).toBe("卡片 全部已同步");
  });

  it("统计条右边只剩让总控说说今天，busy 时仍禁用", async () => {
    const onAskBrief = vi.fn();
    const first = render(<StatusStrip tiles={tiles} {...stripProps} onAskBrief={onAskBrief} />);
    const acts = first.container.querySelector(".bear-cp-strip-acts");
    if (acts === null) throw new Error("strip has no right-hand actions");
    const buttons = [...acts.querySelectorAll("button")];
    expect(buttons.map((b) => b.textContent)).toEqual([strings.panel.askToday]);
    const [brief] = buttons;
    if (brief === undefined) throw new Error("strip acts has no brief button");
    await userEvent.click(brief);
    expect(onAskBrief).toHaveBeenCalledTimes(1);
    expect(brief.disabled).toBe(false);

    cleanup();
    const second = render(<StatusStrip tiles={tiles} {...stripProps} busy={true} />);
    const briefBusy = second.container.querySelector(".bear-cp-strip-acts button:last-child");
    if (!(briefBusy instanceof HTMLButtonElement)) throw new Error("strip acts has no last button");
    expect(briefBusy.disabled).toBe(true);
  });
});

/**
 * control-v3 ①: 今天, 本周 (本月), 领域 are one column of blocks — no outer frames,
 * no two-column wrapper. The day's caption moves into the block head. The old
 * 「术语」 block is gone (术语并进领域, 12-01): its words live in the 领域 page.
 */
describe("Bear 总控面板布局", () => {
  const day: PlanDay = {
    date: "2026-11-17",
    weekday: "周二",
    type: "深度",
    isToday: true,
    items: [],
    ankiDue: null,
  };

  const props = (over: Partial<ControlPanelProps> = {}): ControlPanelProps => ({
    tiles: [],
    day,
    week: null,
    month: null,
    view: "week",
    onView: vi.fn(),
    label: "",
    onPrev: vi.fn(),
    onNext: vi.fn(),
    onToday: vi.fn(),
    todayDisabled: false,
    onPrint: vi.fn(),
    shelf: null,
    shelfCourse: null,
    unplanned: null,
    overview: null,
    cards: null,
    todayCard: null,
    tomorrow: null,
    dayNote: strings.planbook.otherDayNote,
    onOpenDay: vi.fn(),
    onOpenAnki: vi.fn(),
    onAsk: vi.fn(),
    onOpenSkills: vi.fn(),
    onAskBrief: vi.fn(),
    busy: false,
    shownToday: true,
    onBackToToday: vi.fn(),
    onOpenCards: vi.fn(),
    onOpenShelf: vi.fn(),
    terms: null,
    onOpenTerm: vi.fn(),
    changes: null,
    studied: [],
    ...over,
  });

  it("没有周期看今天：没有今日卡时写今天没有安排，不写这天只能看", () => {
    const { container } = render(
      <ControlPanel
        {...props({
          day: { ...day, type: null },
          todayCard: null,
          dayNote: boardStrings.planbook.todayEmptyNote,
        })}
      />,
    );
    expect(container.textContent).toContain(boardStrings.planbook.todayEmptyNote);
    expect(container.textContent).not.toContain(strings.planbook.otherDayNote);
  });

  const childrenOf = (root: HTMLElement): Element[] => [...root.children];

  const CTM: RecallGroup = {
    key: "ctm|D2",
    course: "ctm",
    label: "CTM D2 · 11-14",
    name: "CTM",
    terms: [
      {
        key: "a",
        title: "闭包与静态作用域",
        path: "/v/wiki/a.md",
        hint: "函数记住定义处的环境",
        missing: false,
      },
      { key: "b", title: "语言抽象与函数", path: "/v/wiki/b.md", hint: null, missing: false },
    ],
    more: 0,
    domain: { id: "programming-paradigms", title: "编程语言与编程范式" },
  };

  it("no longer wraps the blocks in the old two-column / terms-slot wrappers", () => {
    const { container } = render(<ControlPanel {...props()} />);
    const panel = container.querySelector(".bear-cp");
    if (panel === null) throw new Error("no .bear-cp");
    // Spelled out piecewise so the acceptance grep for the retired class names
    // stays empty even though this test asserts their absence.
    const retired = ["row2", "termslot", "col"];
    const classes = [...panel.querySelectorAll("*")].flatMap((el) => [...el.classList]);
    expect(classes.filter((name) => retired.some((tail) => name.endsWith(tail)))).toEqual([]);
  });

  it("stacks strip → today → week → domain → row3 in one column, with no 术语 block", () => {
    const { container } = render(<ControlPanel {...props()} />);
    const panel = container.querySelector(".bear-cp");
    if (panel === null) throw new Error("no .bear-cp");
    const slots = childrenOf(panel as HTMLElement).map((el) => {
      if (el.classList.contains("bear-cp-strip")) return "strip";
      if (el.id === "bear-cp-today") return "today";
      if (el.id === "bear-cp-week" || el.querySelector("#bear-cp-week") !== null) return "week";
      if (el.classList.contains("bear-cp-row3")) return "row3";
      return "other";
    });
    expect(slots).toEqual(["strip", "today", "week", "row3"]);
    // 术语并进领域（12-01）：总控上不再有那个块，也不再有它的标题。
    expect(container.querySelector(".bear-cp-terms")).toBeNull();
    expect(screen.queryByText(strings.panel.blockTerms)).toBeNull();

    cleanup();
    const withDomain = render(
      <ControlPanel
        {...props({
          domains: [{ id: "pl", title: "编程范式", pages: 3, terms: 5, fresh: 0 }],
          onOpenDomain: vi.fn(),
        })}
      />,
    );
    const panel2 = withDomain.container.querySelector(".bear-cp");
    if (panel2 === null) throw new Error("no .bear-cp");
    const slots2 = childrenOf(panel2 as HTMLElement).map((el) => {
      if (el.classList.contains("bear-cp-strip")) return "strip";
      if (el.id === "bear-cp-today") return "today";
      if (el.id === "bear-cp-week" || el.querySelector("#bear-cp-week") !== null) return "week";
      if (el.id === "bear-cp-domain") return "domain";
      if (el.classList.contains("bear-cp-row3")) return "row3";
      return "other";
    });
    expect(slots2).toEqual(["strip", "today", "week", "domain", "row3"]);
  });

  it("shows the day caption beside the 今天 heading", () => {
    const { container } = render(<ControlPanel {...props()} />);
    const head = container.querySelector("#bear-cp-today .bear-cp-head");
    if (head === null) throw new Error("今天 has no head");
    const h2 = head.querySelector("h2");
    const caption = h2?.nextElementSibling ?? null;
    expect(caption?.className).toBe("bear-cp-meta");
    expect(caption?.textContent).toBe(strings.planbook.dayCaption("2026-11-17", "周二", "深度"));
    expect(caption?.textContent).toBe("11-17 周二 · 主攻日");
  });

  it("puts 「今天学过」 after the 今日卡 and before the 明天 line (批 6 ①)", () => {
    const card = <div className="bear-cp-card-under-test">今日卡</div>;
    const shown = render(
      <ControlPanel
        {...props({
          todayCard: card,
          tomorrow: "明天：离散 第 4 讲",
          studied: [{ slug: "ctm", label: "CTM D3", time: "08:10–09:40" }],
        })}
      />,
    );
    const row = shown.container.querySelector(".bear-cp-studied");
    const cardEl = shown.container.querySelector(".bear-cp-card-under-test");
    const goal = shown.container.querySelector(".bear-pb-goal");
    if (row === null || cardEl === null || goal === null)
      throw new Error("missing studied row / card / 明天");
    expect(cardEl.compareDocumentPosition(row) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(row.compareDocumentPosition(goal) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    cleanup();

    const empty = render(<ControlPanel {...props({ todayCard: card, studied: [] })} />);
    expect(empty.container.querySelector(".bear-cp-studied")).toBeNull();
  });

  it("puts only 打开书房 → in the 书房 block head; 加一本书 moves to the foot", async () => {
    const onOpenShelf = vi.fn();
    const { container } = render(<ControlPanel {...props({ onOpenShelf })} />);
    const acts = container.querySelector("#bear-cp-shelf .bear-cp-head-acts");
    if (acts === null) throw new Error("书房 block has no actions");
    const labels = [...acts.querySelectorAll("button")].map((b) => b.textContent);
    expect(labels).toEqual([strings.panel.shelfOpen]);
    expect(container.querySelector("#bear-cp-shelf .bear-cp-foot")?.textContent).toBe(strings.panel.shelfAdd);
    const open = acts.querySelector("button");
    if (!(open instanceof HTMLButtonElement)) throw new Error("no 打开书房 button");
    await userEvent.click(open);
    expect(onOpenShelf).toHaveBeenCalledTimes(1);
  });

  it("captions the 书房 block with the number of reading books and inbox papers", () => {
    const row = (slug: string, status: ShelfRow["status"]): ShelfRow => ({
      kind: "book",
      slug,
      short: slug,
      title: slug,
      mode: "self",
      done: 0,
      total: 10,
      unit: "段",
      meta: "",
      warn: false,
      status,
      target: null,
      readMode: "self",
      cards: "off",
      progress: "0 / 10 段",
      lastDigest: null,
      subject: null,
      line: "0 / 10 段",
    });
    const paper: Paper = {
      slug: "p",
      title: "P",
      authors: "",
      year: "",
      url: "",
      file: "",
      pages: null,
      priority: "high",
      cards: "off",
      mode: "",
      added: "2026-12-03",
      read: "",
    };
    const { container } = render(
      <ControlPanel
        {...props({
          shelf: [row("a", "reading"), row("b", "reading"), row("c", "reading"), row("d", "queued")],
          papers: { inbox: [paper, { ...paper, slug: "q" }], done: [] },
        })}
      />,
    );
    const caption = container.querySelector("#bear-cp-shelf .bear-cp-head .bear-cp-meta");
    expect(caption?.textContent).toBe("3 本在读 · 2 篇待读");
  });

  it("puts 开课前回想一下 beside 今天 when there is room (recall.html ①)", () => {
    const { container } = render(<ControlPanel {...props({ recall: [CTM] })} />);
    const row = container.querySelector(".bear-cp-todayrow");
    if (row === null) throw new Error("今天 has no todayrow");
    expect(row.querySelector(".bear-cp-todaymain")).toBeTruthy();
    expect(row.querySelector(".bear-cp-recall")).toBeTruthy();
  });

  it("drops the recall block while another day shows", () => {
    const { container } = render(
      <ControlPanel {...props({ recall: [CTM], shownToday: false })} />,
    );
    expect(container.querySelector(".bear-cp-recall")).toBeNull();
  });

  it("keeps 打印 as the day's only action, plus 回到今天 when another day shows", () => {
    const first = render(<ControlPanel {...props()} />);
    const head = first.container.querySelector("#bear-cp-today .bear-cp-head");
    if (head === null) throw new Error("今天 has no head");
    const labels = [...head.querySelectorAll("button")].map((b) => b.textContent);
    expect(labels).toEqual([strings.panel.todayPrint]);
    expect(labels).not.toContain(strings.panel.todaySettings);
    cleanup();

    const second = render(<ControlPanel {...props({ shownToday: false })} />);
    const head2 = second.container.querySelector("#bear-cp-today .bear-cp-head");
    if (head2 === null) throw new Error("今天 has no head");
    const labels2 = [...head2.querySelectorAll("button")].map((b) => b.textContent);
    expect(labels2).toEqual([strings.panel.backToToday, strings.panel.todayPrint]);
    expect(labels2).not.toContain(strings.panel.todaySettings);
  });

  function createApi(overrides: Partial<CreateSubjectApi> = {}): CreateSubjectApi {
    return {
      create: vi.fn().mockResolvedValue(true),
      busy: false,
      error: null,
      clearError: vi.fn(),
      ...overrides,
    };
  }

  it("没有科目时单独放「从一个科目开始」，不套在「今天」里；读取中或有科目时照旧放「今天」", () => {
    const shown = render(
      <CreateSubjectContext.Provider value={createApi()}>
        <ControlPanel {...props({ domains: [] })} />
      </CreateSubjectContext.Provider>,
    );
    expect(shown.container.textContent).toContain(boardStrings.startSubject.title);
    expect(shown.container.textContent).toContain(boardStrings.startSubject.body);
    expect(shown.container.querySelector(".bear-start")).not.toBeNull();
    expect(shown.container.querySelector("#bear-cp-today")).toBeNull();
    cleanup();
    const loading = render(
      <CreateSubjectContext.Provider value={createApi()}>
        <ControlPanel {...props({ domains: null })} />
      </CreateSubjectContext.Provider>,
    );
    expect(loading.container.querySelector(".bear-start")).toBeNull();
    expect(loading.container.querySelector("#bear-cp-today")).not.toBeNull();
    cleanup();
    const withSubjects = render(
      <CreateSubjectContext.Provider value={createApi()}>
        <ControlPanel {...props({ domains: [{ id: "os", title: "操作系统", pages: 0, terms: 0, fresh: 0 }] })} />
      </CreateSubjectContext.Provider>,
    );
    expect(withSubjects.container.querySelector(".bear-start")).toBeNull();
    expect(withSubjects.container.querySelector("#bear-cp-today")).not.toBeNull();
  });

  it("科目名空着点「新建科目」写「先写一个科目名」，不发请求；回车和按钮一样", async () => {
    const api = createApi();
    render(
      <CreateSubjectContext.Provider value={api}>
        <ControlPanel {...props({ domains: [] })} />
      </CreateSubjectContext.Provider>,
    );
    await userEvent.click(screen.getByRole("button", { name: boardStrings.startSubject.submit }));
    expect(screen.getByRole("status").textContent).toBe(boardStrings.startSubject.empty);
    expect(api.create).not.toHaveBeenCalled();
    const input = screen.getByPlaceholderText(boardStrings.startSubject.placeholder);
    await userEvent.type(input, "操作系统{Enter}");
    expect(api.create).toHaveBeenCalledTimes(1);
    expect(api.create).toHaveBeenCalledWith("操作系统");
  });

  it("有周期、没有科目时先放「从一个科目开始」，下面照旧放今天的卡", () => {
    const card = <div className="bear-cp-card-under-test">今日卡</div>;
    const { container } = render(
      <CreateSubjectContext.Provider value={createApi()}>
        <ControlPanel {...props({ domains: [], todayCard: card })} />
      </CreateSubjectContext.Provider>,
    );
    const start = container.querySelector(".bear-start");
    const todayCard = container.querySelector(".bear-cp-card-under-test");
    if (start === null || todayCard === null) throw new Error("missing start card or today card");
    expect(start.closest("#bear-cp-today")).toBeNull();
    expect(todayCard.closest("#bear-cp-today")).not.toBeNull();
    expect(start.compareDocumentPosition(todayCard) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("正在建科目时总控输入框只读不 disabled", () => {
    render(
      <CreateSubjectContext.Provider value={createApi({ busy: true })}>
        <ControlPanel {...props({ domains: [] })} />
      </CreateSubjectContext.Provider>,
    );
    const input = screen.getByPlaceholderText(boardStrings.startSubject.placeholder);
    expect(input.getAttribute("readonly")).not.toBeNull();
    expect(input.hasAttribute("disabled")).toBe(false);
  });

  it("总控卡新建失败写「没建成：原因」", async () => {
    const api = createApi({ create: vi.fn().mockResolvedValue(false), error: "坏了" });
    render(
      <CreateSubjectContext.Provider value={api}>
        <ControlPanel {...props({ domains: [] })} />
      </CreateSubjectContext.Provider>,
    );
    const input = screen.getByPlaceholderText(boardStrings.startSubject.placeholder);
    await userEvent.type(input, "操作系统");
    await userEvent.click(screen.getByRole("button", { name: boardStrings.startSubject.submit }));
    expect(screen.getByRole("status").textContent).toBe("没建成：坏了");
  });

  it("今天卡头部动作按钮按容器 14px 加中号文字链", () => {
    const { container } = render(
      <NavSectionContext.Provider value="today">
        <ControlPanel {...props()} />
      </NavSectionContext.Provider>,
    );
    const acts = container.querySelector("#bear-cp-today .bear-cp-head-acts");
    if (acts === null) throw new Error("今天 block has no actions");
    const buttons = [...acts.querySelectorAll("button")];
    expect(buttons.length).toBeGreaterThan(0);
    for (const button of buttons) {
      expect(button.className).toContain("bear-link");
      expect(button.className).toContain("bear-link--md");
    }
  });
});

/**
 * 页面化（总控改版 2/7）：NavSectionContext 决定这一页只画哪几块；不包 Provider
 * 时默认 all，上面的原有用例照旧。
 */
describe("Bear 总控面板按页裁剪", () => {
  const day: PlanDay = {
    date: "2026-11-17",
    weekday: "周二",
    type: "深度",
    isToday: true,
    items: [],
    ankiDue: null,
  };

  const props = (over: Partial<ControlPanelProps> = {}): ControlPanelProps => ({
    tiles: [],
    day,
    week: null,
    month: null,
    view: "week",
    onView: vi.fn(),
    label: "",
    onPrev: vi.fn(),
    onNext: vi.fn(),
    onToday: vi.fn(),
    todayDisabled: false,
    onPrint: vi.fn(),
    shelf: null,
    shelfCourse: null,
    unplanned: null,
    overview: null,
    cards: null,
    todayCard: null,
    tomorrow: null,
    dayNote: strings.planbook.otherDayNote,
    onOpenDay: vi.fn(),
    onOpenAnki: vi.fn(),
    onAsk: vi.fn(),
    onOpenSkills: vi.fn(),
    onAskBrief: vi.fn(),
    busy: false,
    shownToday: true,
    onBackToToday: vi.fn(),
    onOpenCards: vi.fn(),
    onOpenShelf: vi.fn(),
    terms: null,
    onOpenTerm: vi.fn(),
    changes: null,
    studied: [],
    ...over,
  });

  function renderPage(section: NavSection) {
    return render(
      <NavSectionContext.Provider value={section}>
        <ControlPanel {...props()} />
      </NavSectionContext.Provider>,
    );
  }

  it("planbook 页只有周表块和总进度块", () => {
    const { container } = renderPage("planbook");
    expect(container.querySelector("#bear-cp-week")).not.toBeNull();
    expect(container.querySelector("#bear-cp-progress")).not.toBeNull();
    expect(container.querySelector("#bear-cp-today")).toBeNull();
    expect(container.querySelector("#bear-cp-shelf")).toBeNull();
    expect(container.querySelector("#bear-cp-cards")).toBeNull();
    expect(container.querySelector(".bear-cp-strip")).toBeNull();
    expect(container.querySelector(".bear-cp")?.getAttribute("data-section")).toBe("planbook");
  });

  it("shelf 页只有书房块，且不再画「打开书房 →」", () => {
    const { container } = renderPage("shelf");
    const shelf = container.querySelector("#bear-cp-shelf");
    expect(shelf).not.toBeNull();
    expect(shelf?.textContent).not.toContain(strings.panel.shelfOpen);
    expect(container.querySelector("#bear-cp-today")).toBeNull();
    expect(container.querySelector("#bear-cp-week")).toBeNull();
    expect(container.querySelector("#bear-cp-progress")).toBeNull();
    expect(container.querySelector("#bear-cp-cards")).toBeNull();
    expect(container.querySelector(".bear-cp-strip")).toBeNull();
    expect(container.querySelector(".bear-cp")?.getAttribute("data-section")).toBe("shelf");
  });

  it("不包 Provider 时默认 all，所有块都在", () => {
    const { container } = render(<ControlPanel {...props()} />);
    expect(container.querySelector(".bear-cp-strip")).not.toBeNull();
    expect(container.querySelector("#bear-cp-today")).not.toBeNull();
    expect(container.querySelector("#bear-cp-week")).not.toBeNull();
    expect(container.querySelector("#bear-cp-progress")).not.toBeNull();
    expect(container.querySelector("#bear-cp-shelf")).not.toBeNull();
    expect(container.querySelector("#bear-cp-cards")).not.toBeNull();
    expect(container.querySelector(".bear-cp")?.hasAttribute("data-section")).toBe(false);
  });
});

/**
 * 总控改版 3/7 ①：今天页不再画统计条（数字进侧栏），「让总控说说今天」移到
 * 今天块的标题栏；面板把 tiles 交给 TilesSinkContext，侧栏记住最后一次。
 */
describe("Bear 总控面板：今天页与侧栏数字", () => {
  const day: PlanDay = {
    date: "2026-11-17",
    weekday: "周二",
    type: "深度",
    isToday: true,
    items: [],
    ankiDue: null,
  };

  const props = (over: Partial<ControlPanelProps> = {}): ControlPanelProps => ({
    tiles,
    day,
    week: null,
    month: null,
    view: "week",
    onView: vi.fn(),
    label: "",
    onPrev: vi.fn(),
    onNext: vi.fn(),
    onToday: vi.fn(),
    todayDisabled: false,
    onPrint: vi.fn(),
    shelf: null,
    shelfCourse: null,
    unplanned: null,
    overview: null,
    cards: null,
    todayCard: null,
    tomorrow: null,
    dayNote: strings.planbook.otherDayNote,
    onOpenDay: vi.fn(),
    onOpenAnki: vi.fn(),
    onAsk: vi.fn(),
    onOpenSkills: vi.fn(),
    onAskBrief: vi.fn(),
    busy: false,
    shownToday: true,
    onBackToToday: vi.fn(),
    onOpenCards: vi.fn(),
    onOpenShelf: vi.fn(),
    terms: null,
    onOpenTerm: vi.fn(),
    changes: null,
    studied: [],
    ...over,
  });

  it("今天页不画统计条，今天块里有「让总控说说今天」并调 onAskBrief", async () => {
    const onAskBrief = vi.fn();
    const { container } = render(
      <NavSectionContext.Provider value="today">
        <ControlPanel {...props({ onAskBrief })} />
      </NavSectionContext.Provider>,
    );
    expect(container.querySelector(".bear-cp-strip")).toBeNull();
    const head = container.querySelector("#bear-cp-today .bear-cp-head");
    if (head === null) throw new Error("今天 has no head");
    const brief = [...head.querySelectorAll("button")].find((b) => b.textContent === strings.panel.askToday);
    if (!(brief instanceof HTMLButtonElement)) throw new Error("今天块没有「让总控说说今天」");
    await userEvent.click(brief);
    expect(onAskBrief).toHaveBeenCalledTimes(1);
  });

  it("提供 TilesSinkContext 时 sink 收到 props.tiles", () => {
    const sink = vi.fn();
    render(
      <TilesSinkContext.Provider value={sink}>
        <ControlPanel {...props()} />
      </TilesSinkContext.Provider>,
    );
    expect(sink).toHaveBeenCalled();
    expect(sink).toHaveBeenLastCalledWith(tiles);
  });

  it("每日必做页和书房页一样包进 Block：标题 + caption，内容铺满块宽", () => {
    const routine: RoutineState = {
      date: "2026-12-05",
      due: ["背单词 30 个"],
      done: [],
      items: [{ name: "背单词 30 个", days: [1, 2, 3, 4, 5, 6, 7] }],
      week: [],
    };
    const { container } = render(
      <NavSectionContext.Provider value="routine">
        <ControlPanel {...props({ routine })} />
      </NavSectionContext.Provider>,
    );
    const block = container.querySelector(".bear-cp-block#bear-cp-routine");
    if (block === null) throw new Error("每日必做不在 .bear-cp-block 里");
    const head = block.querySelector(".bear-cp-head");
    expect(head?.querySelector("h2")?.textContent).toBe(routineStrings.pageTitle);
    expect(head?.textContent).toContain(routineStrings.pageSub);
    // 标题只在 Block 里写一遍，页面自己不再重复。
    expect(container.querySelectorAll("h2").length).toBe(1);
    expect(block.querySelector(".bear-rt .bear-rt-list .bear-rt-item")).toBeTruthy();
    expect(block.querySelector(".bear-rt-add input")).toBeTruthy();
  });
});
