import { useEffect } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, render } from "@testing-library/react";
import type { CycleDay, ShelfBook, ShelfListItem, ShelfToday } from "@shared/data-protocol.js";
import type { ControlCardProps } from "../../skins/contract.js";
import { strings } from "../strings.js";
import { useControlCard, type ControlCardInput } from "./use-control-card.js";
import type { ControlCardRow } from "./control-card.js";
import type { BoardResource } from "./use-resource.js";
import { dateKey } from "./use-calendar.js";

const clientMock = vi.hoisted(() => ({ data: vi.fn() }));
vi.mock("../client.js", () => ({ data: clientMock.data }));

const TODAY = dateKey(new Date());

/** The afterRead row the card shows: a 讲后读 item due today. */
const MONTH = {
  month: TODAY.slice(0, 7),
  days: {
    [TODAY]: {
      records: [],
      plans: [],
      readingDue: [{ slug: "ctm#讲后读-t-1", title: "课后读 · Ch2 §2.2 · CTM", book: "t", index: 1 }],
      log: [],
      note: null,
    },
  },
};

function day(): CycleDay {
  return {
    date: TODAY,
    weekday: "周一",
    cycle: "C1",
    week: 1,
    type: "深度",
    subject: "ctm",
    course: "ctm",
    aux: null,
    auxCourse: null,
    auxBook: null,
    names: { ctm: "CTM" },
    subjects: {},
    roles: {},
    lessons: [],
    overdue: [],
  };
}

function resource<T>(value: T): BoardResource<T> {
  return { state: { status: "ready", value }, reload: vi.fn(), mutate: vi.fn() };
}

function input(overrides: Partial<ControlCardInput> = {}): ControlCardInput {
  return {
    today: resource(day()),
    tomorrow: resource(day()),
    routine: {
      state: { date: TODAY, due: [], done: [], items: [], week: [] },
      error: null,
      edit: vi.fn(),
    },
    shelf: {
      today: resource({ planned: null, guided: [], free: null }),
      list: resource([]),
      week: { state: { status: "loading" }, reload: vi.fn(), mutate: vi.fn() },
      drafts: { state: { status: "loading" }, reload: vi.fn(), mutate: vi.fn() },
      done: vi.fn(),
      acceptDraft: vi.fn(),
      dropDraft: vi.fn(),
      extract: vi.fn(),
      setMode: vi.fn(),
      setCards: vi.fn(),
      digestShow: vi.fn(),
      digestSeen: vi.fn(),
      reload: vi.fn(),
    },
    streaming: false,
    disabled: false,
    onStudy: vi.fn(),
    courses: resource([]),
    onVerify: vi.fn(),
    onOpenTool: vi.fn(),
    onAskBrief: vi.fn(),
    onAccompany: vi.fn(),
    studied: [],
    refresh: vi.fn(),
    ...overrides,
  };
}

let captured: Omit<ControlCardProps, "older"> | null = null;

function Harness({ props }: { props: ControlCardInput }) {
  const card = useControlCard(props);
  useEffect(() => {
    captured = card;
  });
  return null;
}

/** `client.data` calls for the 课后读 write (the calendar load is a different kind). */
function afterReadCalls(): number {
  return clientMock.data.mock.calls.filter(([request]) => request.kind === "course.afterDone").length;
}

describe("useControlCard", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    clientMock.data.mockImplementation((request: { kind: string }) =>
      Promise.resolve({ ok: true, data: request.kind === "calendar.month" ? MONTH : {} }),
    );
  });
  afterEach(() => {
    captured = null;
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it("点上课行把那一节的编号交给 onStudy", async () => {
    const onStudy = vi.fn();
    const base = input({ onStudy });
    render(
      <Harness
        props={{
          ...base,
          today: resource(
            {
              ...day(),
              names: { ctm: "CTM" },
              roles: { ctm: "main" },
              lessons: [{ course: "ctm", id: "D8", content: "今天这节" }],
              overdue: [{ course: "ctm", id: "D6", content: "之前没学", date: "2026-11-09" }],
            },
          ),
        }}
      />,
    );
    await act(async () => {});
    const rows = captured?.view.rows.filter((entry) => entry.action?.kind === "study") ?? [];
    act(() => captured?.onAction(rows[0]!));
    act(() => captured?.onAction(rows[1]!));
    expect(onStudy).toHaveBeenNthCalledWith(1, "ctm", "D8");
    expect(onStudy).toHaveBeenNthCalledWith(2, "ctm", "D6");
  });

  it("点每日必做的一行调用 routine.edit(check, name)", async () => {
    const edit = vi.fn();
    const base = input();
    render(
      <Harness
        props={{
          ...base,
          routine: {
            ...base.routine,
            state: { date: TODAY, due: ["背单词 30 个"], done: [], items: [], week: [] },
            edit,
          },
        }}
      />,
    );
    await act(async () => {});
    const row = captured?.view.rows.find((entry) => entry.action?.kind === "routineCheck");
    if (!row) throw new Error("expected a routineCheck row");
    act(() => captured?.onAction(row));
    expect(edit).toHaveBeenCalledWith("check", "背单词 30 个");
  });

  it("waits out the undo window: nothing written within 10 s, one write after", async () => {
    const props = input();
    render(<Harness props={props} />);
    await act(async () => {});
    const row = captured?.view.rows.find((entry) => entry.action?.kind === "afterRead");
    if (!row) throw new Error("expected an afterRead row");
    act(() => captured?.onAction(row));

    // The row now shows ✓ with a 「撤销 · N」 button; nothing written yet.
    const pending = captured?.view.rows.find((entry) => entry.action?.kind === "undoRead");
    expect(pending?.mark).toBe("done");
    expect(afterReadCalls()).toBe(0);

    await act(async () => {
      vi.advanceTimersByTime(9_000);
    });
    expect(afterReadCalls()).toBe(0);

    await act(async () => {
      vi.advanceTimersByTime(2_000);
    });
    expect(afterReadCalls()).toBe(1);
    expect(
      clientMock.data.mock.calls.find(([request]) => request.kind === "course.afterDone")?.[0],
    ).toMatchObject({
      course: "ctm",
      index: 1,
      today: TODAY,
    });
    expect(props.refresh).toHaveBeenCalledTimes(1);
    expect(props.shelf.reload).not.toHaveBeenCalled();
  });

  it("keeps an unchecked 课后读 from an earlier month on the card", async () => {
    clientMock.data.mockImplementation((request: { kind: string }) =>
      Promise.resolve({
        ok: true,
        data: request.kind === "calendar.month" ? { month: TODAY.slice(0, 7), days: {} } : {},
      }),
    );
    const earlier: ShelfListItem = {
      slug: "epp",
      title: "epp",
      short: "epp",
      slot: "planned",
      mode: "self",
      cards: "off",
      digests: [],
      order: 1,
      status: "reading",
      total: 10,
      position: 0,
      started: "1999-12-01",
      end: "2000-02-01",
      target: null,
      targetLate: null,
      extracts: [],
      coreRead: [],
      afterReads: [
        { index: 7, label: "Ch1–Ch2", pages: "pp.1–2", course: "ctm", date: "2000-01-05", done: false, readOn: null },
      ],
      upcoming: [],
    };
    const base = input();
    render(
      <Harness props={{ ...base, shelf: { ...base.shelf, list: resource([earlier]) } }} />,
    );
    await act(async () => {});
    const row = captured?.view.rows.find((entry) => entry.action?.kind === "afterRead");
    expect(row?.text.startsWith("课后读 · ")).toBe(true);

    act(() => captured?.onAction(row!));
    await act(async () => {
      vi.advanceTimersByTime(11_000);
    });
    expect(
      clientMock.data.mock.calls.find(([request]) => request.kind === "course.afterDone")?.[0],
    ).toMatchObject({ course: "ctm", index: 7, today: TODAY });
  });

  it("one tick on a merged row writes every 课后读 of the course, in order", async () => {
    const two = {
      ...MONTH,
      days: {
        [TODAY]: {
          ...MONTH.days[TODAY],
          readingDue: [
            { slug: "ctm#讲后读-t-1", title: "课后读 · Ch2 §2.2 · CTM", book: "t", index: 1 },
            { slug: "ctm#讲后读-t-2", title: "课后读 · Ch2 §2.4 · CTM", book: "t", index: 2 },
          ],
        },
      },
    };
    clientMock.data.mockImplementation((request: { kind: string }) =>
      Promise.resolve({ ok: true, data: request.kind === "calendar.month" ? two : {} }),
    );
    render(<Harness props={input()} />);
    await act(async () => {});
    const rows = captured?.view.rows.filter((entry) => entry.action?.kind === "afterRead") ?? [];
    expect(rows).toHaveLength(1);
    act(() => captured?.onAction(rows[0]!));
    await act(async () => {
      vi.advanceTimersByTime(11_000);
    });
    const indexes = clientMock.data.mock.calls
      .filter(([request]) => request.kind === "course.afterDone")
      .map(([request]) => (request as { index: number }).index);
    expect(indexes).toEqual([1, 2]);
  });

  it("never writes when the learner undoes inside the window", async () => {
    render(<Harness props={input()} />);
    await act(async () => {});
    const row = captured?.view.rows.find((entry) => entry.action?.kind === "afterRead");
    if (!row) throw new Error("expected an afterRead row");
    act(() => captured?.onAction(row));
    const undo = captured?.view.rows.find((entry) => entry.action?.kind === "undoRead");
    if (!undo) throw new Error("expected an undoRead row");
    act(() => captured?.onAction(undo));

    await act(async () => {
      vi.advanceTimersByTime(20_000);
    });
    expect(afterReadCalls()).toBe(0);
    // The row went back to its 读完了 state.
    expect(captured?.view.rows.some((entry) => entry.action?.kind === "afterRead")).toBe(true);
  });
});

// ---- 书房行：读完这段（撤销窗口）与摘几句 ----

const CHUNK = { index: 2, title: "Ch1 §1.1–1.4", from: 10, to: 18 };

/** One shelf book whose next block is still to read. */
function shelfBook(overrides: Partial<ShelfBook> = {}): ShelfBook {
  return {
    slug: "epp",
    title: "Discrete Mathematics and Its Applications",
    short: "Epp",
    slot: "planned",
    mode: "self",
    cards: "off",
    digests: [],
    digestSeenToday: false,
    subject: null,
    days: null,
    limit: null,
    nextDay: null,
    total: 81,
    position: 1,
    chunk: CHUNK,
    coreOverlap: null,
    doneToday: false,
    doneChunk: null,
    resumedToday: false,
    plannedEnd: "2027-01-28",
    end: "2027-01-28",
    late: 0,
    afterReads: [],
    ...overrides,
  };
}

/** An input whose 书房 holds `today` and whose writes are spies the test drives. */
function shelfInput(
  today: ShelfToday,
  done: (slug: string) => Promise<boolean> = () => Promise.resolve(true),
  extract: (slug: string, page: number, text: string) => Promise<string | null> = () => Promise.resolve(null),
): ControlCardInput {
  return input({
    shelf: {
      today: resource(today),
      list: resource([]),
      week: { state: { status: "loading" }, reload: vi.fn(), mutate: vi.fn() },
      drafts: { state: { status: "loading" }, reload: vi.fn(), mutate: vi.fn() },
      done: vi.fn(done),
      acceptDraft: vi.fn(),
      dropDraft: vi.fn(),
      extract: vi.fn(extract),
      setMode: vi.fn(),
      setCards: vi.fn(),
      digestShow: vi.fn(),
      digestSeen: vi.fn(),
      reload: vi.fn(),
    },
  });
}

/** The 今日卡's row prefixes, so the test never spells the wording twice. */
function card() {
  return strings.control.card;
}

/** The row of `kind`, optionally the one whose text starts with `prefix` (the book's slot). */
function rowWith(kind: "shelfDone" | "undoShelf" | "extract", prefix?: string) {
  return captured?.view.rows.find(
    (entry) => entry.action?.kind === kind && (prefix === undefined || entry.text.startsWith(prefix)),
  );
}

describe("useControlCard 书房行", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    clientMock.data.mockImplementation((request: { kind: string }) =>
      Promise.resolve({ ok: true, data: request.kind === "calendar.month" ? MONTH : {} }),
    );
  });

  it("waits out the undo window before calling shelf.done, and only once", async () => {
    const inputProps = shelfInput({ planned: shelfBook(), guided: [], free: null });
    render(<Harness props={inputProps} />);
    await act(async () => {});
    const row = rowWith("shelfDone", card().shelfPlanned);
    if (!row) throw new Error("expected a 书房 row");
    act(() => captured?.onAction(row));

    // ✓ 「已记下」 and 「撤销 · N」; nothing written yet.
    const pending = rowWith("undoShelf", card().shelfPlanned);
    expect(pending?.mark).toBe("done");
    expect(pending?.sub).toBe(strings.control.card.shelfPendingSub);
    expect(pending?.button).toBe(strings.control.card.undo(10));
    expect(inputProps.shelf.done).toHaveBeenCalledTimes(0);

    await act(async () => {
      vi.advanceTimersByTime(9_000);
    });
    expect(inputProps.shelf.done).toHaveBeenCalledTimes(0);
    // The countdown is visible while the window runs.
    expect(rowWith("undoShelf", card().shelfPlanned)?.button).toBe(strings.control.card.undo(1));

    await act(async () => {
      vi.advanceTimersByTime(2_000);
    });
    expect(inputProps.shelf.done).toHaveBeenCalledTimes(1);
    expect(inputProps.shelf.done).toHaveBeenCalledWith("epp");
  });

  it("never writes when the learner undoes inside the window", async () => {
    const inputProps = shelfInput({ planned: shelfBook(), guided: [], free: null });
    render(<Harness props={inputProps} />);
    await act(async () => {});
    const row = rowWith("shelfDone", card().shelfPlanned);
    if (!row) throw new Error("expected a 书房 row");
    act(() => captured?.onAction(row));
    const undo = rowWith("undoShelf", card().shelfPlanned);
    if (!undo) throw new Error("expected an undoShelf row");
    act(() => captured?.onAction(undo));

    await act(async () => {
      vi.advanceTimersByTime(20_000);
    });
    expect(inputProps.shelf.done).toHaveBeenCalledTimes(0);
    // The row went back to 「读完这段」.
    expect(rowWith("shelfDone", card().shelfPlanned)?.button).toBe(strings.control.card.shelfDone);
  });

  it("commits a parked 书房 row when another row's undo window starts", async () => {
    const inputProps = shelfInput({
      planned: shelfBook(),
      guided: [],
      free: shelfBook({ slug: "extra", short: "Extra", slot: "free", chunk: { ...CHUNK } }),
    });
    render(<Harness props={inputProps} />);
    await act(async () => {});
    const planned = rowWith("shelfDone", card().shelfPlanned);
    const free = rowWith("shelfDone", card().shelfFree);
    if (!planned || !free) throw new Error("expected two 书房 rows");
    act(() => captured?.onAction(planned));
    expect(inputProps.shelf.done).toHaveBeenCalledTimes(0);
    act(() => captured?.onAction(free));
    // The parked one was written straight away; the new one is parked instead.
    expect(inputProps.shelf.done).toHaveBeenCalledTimes(1);
    expect(inputProps.shelf.done).toHaveBeenCalledWith("epp");
    expect(rowWith("shelfDone", card().shelfPlanned)?.button).toBe(strings.control.card.shelfDone);
    expect(rowWith("undoShelf", card().shelfFree)).toBeTruthy();
  });

  it("shares one undo window with the 讲后读 rows", async () => {
    const inputProps = shelfInput({ planned: shelfBook(), guided: [], free: null });
    render(<Harness props={inputProps} />);
    await act(async () => {});
    const shelf = rowWith("shelfDone", card().shelfPlanned);
    const afterRead = captured?.view.rows.find((entry) => entry.action?.kind === "afterRead");
    if (!shelf || !afterRead) throw new Error("expected a 书房 row and a 讲后读 row");
    act(() => captured?.onAction(shelf));
    expect(rowWith("undoShelf", card().shelfPlanned)).toBeTruthy();
    // A second click inside the window commits the parked 书房 row now and
    // parks the 讲后读 one in its place.
    act(() => captured?.onAction(afterRead));
    expect(inputProps.shelf.done).toHaveBeenCalledTimes(1);
    expect(inputProps.shelf.done).toHaveBeenCalledWith("epp");
    expect(rowWith("undoShelf", card().shelfPlanned)).toBeUndefined();
    expect(captured?.view.rows.some((entry) => entry.action?.kind === "undoRead")).toBe(true);
    // Only the 讲后读 row's deadline writes; the 书房 row is not written twice.
    await act(async () => {
      vi.advanceTimersByTime(11_000);
    });
    expect(afterReadCalls()).toBe(1);
    expect(inputProps.shelf.done).toHaveBeenCalledTimes(1);
  });

  it("reports shelfDoneFailed when the write fails", async () => {
    const inputProps = shelfInput({ planned: shelfBook(), guided: [], free: null }, () => Promise.resolve(false));
    render(<Harness props={inputProps} />);
    await act(async () => {});
    const row = rowWith("shelfDone", card().shelfPlanned);
    if (!row) throw new Error("expected a 书房 row");
    act(() => captured?.onAction(row));
    await act(async () => {
      vi.advanceTimersByTime(11_000);
    });
    await act(async () => {});
    expect(inputProps.shelf.done).toHaveBeenCalledTimes(1);
    expect(captured?.error).toBe(strings.control.card.shelfDoneFailed);
  });
});

describe("useControlCard 摘几句", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    clientMock.data.mockImplementation((request: { kind: string }) =>
      Promise.resolve({ ok: true, data: request.kind === "calendar.month" ? MONTH : {} }),
    );
  });

  /** A card whose 书房 block is already read today, so it carries the 摘几句 button. */
  function doneTodayInput(
    extract: (slug: string, page: number, text: string) => Promise<string | null> = () => Promise.resolve(null),
  ): ControlCardInput {
    return shelfInput(
      { planned: shelfBook({ doneToday: true, doneChunk: CHUNK }), guided: [], free: null },
      () => Promise.resolve(true),
      extract,
    );
  }

  it("opens the form on 摘几句 and closes it on cancel, writing nothing", async () => {
    const inputProps = doneTodayInput();
    render(<Harness props={inputProps} />);
    await act(async () => {});
    expect(captured?.extract).toBeNull();
    const row = rowWith("extract", card().shelfPlanned);
    if (!row) throw new Error("expected a 摘几句 row");
    act(() => captured?.onAction(row));
    expect(captured?.extract).toMatchObject({ slug: "epp", pages: "pp.10–18", saving: false, error: null });
    act(() => captured?.extract?.onCancel());
    expect(captured?.extract).toBeNull();
    expect(inputProps.shelf.extract).toHaveBeenCalledTimes(0);
  });

  it("rejects a bad page and an empty 原句 without calling shelf.extract", async () => {
    const inputProps = doneTodayInput();
    render(<Harness props={inputProps} />);
    await act(async () => {});
    act(() => captured?.onAction(rowWith("extract", card().shelfPlanned) as ControlCardRow));

    act(() => captured?.extract?.onSave("0", "逆否命题与原命题等价。"));
    expect(captured?.extract?.error).toBe(strings.control.card.extractPageInvalid);
    act(() => captured?.extract?.onSave("11a", "逆否命题与原命题等价。"));
    expect(captured?.extract?.error).toBe(strings.control.card.extractPageInvalid);
    act(() => captured?.extract?.onSave("11", "   "));
    expect(captured?.extract?.error).toBe(strings.control.card.extractTextEmpty);
    expect(inputProps.shelf.extract).toHaveBeenCalledTimes(0);
    // The form is still open after an error.
    expect(captured?.extract).not.toBeNull();
  });

  it("saves a valid line: form closes and the row's sub gains 「摘了 1 句」", async () => {
    const inputProps = doneTodayInput();
    render(<Harness props={inputProps} />);
    await act(async () => {});
    act(() => captured?.onAction(rowWith("extract", card().shelfPlanned) as ControlCardRow));
    act(() => captured?.extract?.onSave("p 11", "逆否命题与原命题等价。"));
    // Disabled while the write is in flight.
    expect(captured?.extract?.saving).toBe(true);
    await act(async () => {});
    expect(inputProps.shelf.extract).toHaveBeenCalledTimes(1);
    expect(inputProps.shelf.extract).toHaveBeenCalledWith("epp", 11, "逆否命题与原命题等价。");
    expect(captured?.extract).toBeNull();
    const row = captured?.view.rows.find((entry) => entry.action?.kind === "extract");
    expect(row?.sub).toBe(`${strings.control.card.shelfDoneSub(CHUNK)} · ${strings.control.card.extracted(1)}`);
  });

  it("reports extractFailed and keeps the form open when the write fails", async () => {
    const inputProps = doneTodayInput(() => Promise.resolve("磁盘写入失败"));
    render(<Harness props={inputProps} />);
    await act(async () => {});
    act(() => captured?.onAction(rowWith("extract", card().shelfPlanned) as ControlCardRow));
    act(() => captured?.extract?.onSave("11", "逆否命题与原命题等价。"));
    await act(async () => {});
    expect(captured?.extract?.error).toBe(strings.control.card.extractFailed);
    expect(captured?.extract?.saving).toBe(false);
  });
});

describe("useControlCard 「⋯」菜单", () => {
  const LESSON = { slug: "ctm", name: "CTM", id: "D3", content: "Ch3", date: "2026-11-24" };

  beforeEach(() => {
    vi.useFakeTimers();
    clientMock.data.mockImplementation((request: { kind: string }) =>
      Promise.resolve({ ok: true, data: request.kind === "calendar.month" ? MONTH : {} }),
    );
  });

  it("hides the menu when there is no onAsk", async () => {
    render(<Harness props={input()} />);
    await act(async () => {});
    expect(captured?.lessonMenu).toBeNull();
  });

  it("sends each menu item's prompt through onAsk", async () => {
    const onAsk = vi.fn();
    render(<Harness props={input({ onAsk })} />);
    await act(async () => {});
    const menu = captured?.lessonMenu;
    if (!menu) throw new Error("expected a lesson menu");

    act(() => menu.onSelfReport("ctm", "CTM", ["D1"]));
    expect(onAsk).toHaveBeenCalledTimes(1);
    expect(onAsk.mock.calls[0]?.[0]).toMatch(/^\/skill:cycle-plan/);

    act(() => menu.onMove(LESSON));
    expect(onAsk).toHaveBeenCalledTimes(2);
    act(() => menu.onAsk(LESSON));
    expect(onAsk).toHaveBeenCalledTimes(3);
  });
});

describe("useControlCard 代读行", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    clientMock.data.mockImplementation((request: { kind: string }) =>
      Promise.resolve({ ok: true, data: request.kind === "calendar.month" ? MONTH : {} }),
    );
  });

  function proxyProps(overrides: Partial<ShelfBook> = {}, onAsk = vi.fn(), onViewDigest = vi.fn()): ControlCardInput {
    return input({
      shelf: {
        ...shelfInput({ planned: null, guided: [], free: null }).shelf,
        today: resource({
          planned: null,
          guided: [],
          free: null,
          self: [
            shelfBook({
              slug: "systems",
              short: "Systems",
              mode: "proxy",
              position: 3,
              chunk: { index: 3, title: "第 3 段", from: 35, to: 58 },
              ...overrides,
            }),
          ],
        }),
      },
      onAsk,
      onViewDigest,
    });
  }

  it("点「写今天的要点」回调 onDigestWrite(slug, short)，不再交给总控", async () => {
    const onAsk = vi.fn();
    const onDigestWrite = vi.fn();
    const props = proxyProps({}, onAsk);
    render(<Harness props={{ ...props, onDigestWrite }} />);
    await act(async () => {});
    const row = captured?.view.rows.find((entry) => entry.action?.kind === "digestWrite");
    if (!row) throw new Error("expected a digestWrite row");
    act(() => captured?.onAction(row));
    expect(onDigestWrite).toHaveBeenCalledWith("systems", "Systems");
    expect(onAsk).not.toHaveBeenCalled();
  });

  it("点「看要点」回调 onViewDigest(slug, short, index)", async () => {
    const onViewDigest = vi.fn();
    render(
      <Harness
        props={proxyProps(
          { doneToday: true, doneChunk: { index: 3, title: "第 3 段", from: 35, to: 58 }, digestSeenToday: false },
          vi.fn(),
          onViewDigest,
        )}
      />,
    );
    await act(async () => {});
    const row = captured?.view.rows.find((entry) => entry.action?.kind === "digestView");
    if (!row) throw new Error("expected a digestView row");
    act(() => captured?.onAction(row));
    expect(onViewDigest).toHaveBeenCalledWith("systems", "Systems", 3);
  });
});

describe("useControlCard 陪读行", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    clientMock.data.mockImplementation((request: { kind: string }) =>
      Promise.resolve({ ok: true, data: request.kind === "calendar.month" ? MONTH : {} }),
    );
  });

  it("点「陪读 →」带上这本书的 slug 和短名", async () => {
    const onAccompany = vi.fn();
    const props = shelfInput({ planned: shelfBook(), guided: [], free: null });
    render(<Harness props={{ ...props, onAccompany }} />);
    await act(async () => {});
    const row = captured?.view.rows.find(
      (entry) => entry.side?.action.kind === "accompany" && entry.side.action.book !== null,
    );
    if (!row?.side) throw new Error("expected a book accompany row");
    const side = row.side;
    act(() => captured?.onAction({ ...row, action: side.action }));
    expect(onAccompany).toHaveBeenCalledTimes(1);
    expect(onAccompany.mock.calls[0]?.[1]).toEqual({ slug: "epp", short: "Epp" });
  });
});

describe("useControlCard — disabled", () => {
  it("is busy while sending is disabled and ready again after", async () => {
    const base = input({ disabled: true });
    const view = render(<Harness props={base} />);
    await act(async () => {});
    expect(captured?.busy).toBe(true);
    view.rerender(<Harness props={{ ...base, disabled: false }} />);
    await act(async () => {});
    expect(captured?.busy).toBe(false);
  });
});
