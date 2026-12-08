import { createElement, useEffect } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, render } from "@testing-library/react";
import type { HistoryEntry } from "@shared/history.js";
import type { HistoryContext, HistoryProps, HistoryRow } from "./view.js";
import { useHistory } from "./use-history.js";

const clientMock = vi.hoisted(() => ({ data: vi.fn() }));
vi.mock("../client.js", () => ({ data: clientMock.data }));

function entry(over: Partial<HistoryEntry> = {}): HistoryEntry {
  return {
    id: "a1b2c3d4",
    at: "2026-11-17T18:46:25+08:00",
    verb: "收课",
    slug: "ctm",
    text: "收课 ctm 2026-11-17",
    manual: false,
    added: { concepts: 0, cards: 0 },
    undoable: true,
    blocked: null,
    ...over,
  };
}

const ctx: HistoryContext = {
  today: "2026-11-18",
  tzOffsetMinutes: -480,
  names: { ctm: "CTM" },
  books: {},
};

const entries = [
  entry(),
  entry({ id: "b2c3d4e5", at: "2026-11-16T10:00:00+08:00", verb: "停用", text: "停用 ctm" }),
];

let history: HistoryProps | null = null;

function Harness({ reload }: { reload: () => void }) {
  const current = useHistory(ctx, reload);
  useEffect(() => {
    history = current;
  });
  return null;
}

let reload: ReturnType<typeof vi.fn>;

function mount(): void {
  reload = vi.fn();
  render(createElement(Harness, { reload }));
}

function calls(kind: string): number {
  return clientMock.data.mock.calls.filter((call: { kind: string }[]) => call[0]?.kind === kind).length;
}

function lastCall(kind: string): Record<string, unknown> | undefined {
  return clientMock.data.mock.calls
    .map((call: Record<string, unknown>[]) => call[0])
    .filter((request) => request?.kind === kind)
    .pop();
}

beforeEach(() => {
  history = null;
  clientMock.data.mockReset();
  clientMock.data.mockImplementation((request: { kind: string }) => {
    if (request.kind === "history.list") return Promise.resolve({ ok: true, data: entries });
    return Promise.resolve({ ok: true, data: { undone: [], restoreFiles: [], keptNew: [], keptShared: [], board: "" } });
  });
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("useHistory", () => {
  it("does not load until opened, then lists 30 days", async () => {
    mount();
    expect(clientMock.data).not.toHaveBeenCalled();
    expect(history!.status).toBe("loading");

    await act(async () => {
      history!.onOpenChange(true);
      await Promise.resolve();
    });

    expect(calls("history.list")).toBe(1);
    expect(lastCall("history.list")).toEqual({ kind: "history.list", days: 30 });
    expect(history!.status).toBe("ready");
    expect(history!.days.length).toBe(2);
  });

  it("loads the longer window on more and then stops offering more", async () => {
    mount();
    await act(async () => {
      history!.onOpenChange(true);
      await Promise.resolve();
    });
    await act(async () => {
      history!.onMore();
      await Promise.resolve();
    });
    expect(lastCall("history.list")).toEqual({ kind: "history.list", days: 90 });
    expect(history!.canMore).toBe(false);
  });

  it("undoes one row, reloads, and lists again", async () => {
    let settle: (value: unknown) => void = () => undefined;
    clientMock.data.mockImplementation((request: { kind: string }) => {
      if (request.kind === "history.list") return Promise.resolve({ ok: true, data: entries });
      return new Promise((resolve) => {
        settle = resolve;
      });
    });
    mount();
    await act(async () => {
      history!.onOpenChange(true);
      await Promise.resolve();
    });
    const row = history!.days[0]!.rows[0] as HistoryRow;
    const before = calls("history.list");

    act(() => {
      history!.onUndo(row);
    });
    await act(async () => {
      await Promise.resolve();
    });
    expect(lastCall("history.undo")).toEqual({ kind: "history.undo", ids: row.ids });
    expect(history!.pending).toBe(row.ids[0]);

    act(() => {
      history!.onUndo(history!.days[1]!.rows[0] as HistoryRow);
    });
    expect(calls("history.undo")).toBe(1);

    await act(async () => {
      settle({ ok: true, data: { undone: [], restoreFiles: [], keptNew: [], keptShared: [], board: "" } });
      await Promise.resolve();
    });
    expect(reload).toHaveBeenCalledTimes(1);
    expect(calls("history.list")).toBe(before + 1);
    expect(history!.undone).toContain(row.ids[0]);
  });

  it("shows an undo failure and does not reload", async () => {
    clientMock.data.mockImplementation((request: { kind: string }) => {
      if (request.kind === "history.list") return Promise.resolve({ ok: true, data: entries });
      return Promise.resolve({ ok: false, code: "unknown", error: "冲突了" });
    });
    mount();
    await act(async () => {
      history!.onOpenChange(true);
      await Promise.resolve();
    });
    const row = history!.days[0]!.rows[0] as HistoryRow;
    await act(async () => {
      history!.onUndo(row);
      await Promise.resolve();
    });
    expect(history!.errors[row.ids[0]!]).toBe("没撤销成功：冲突了");
    expect(reload).not.toHaveBeenCalled();
  });

  it("reports a list failure", async () => {
    clientMock.data.mockImplementation(() =>
      Promise.resolve({ ok: false, code: "unknown", error: "读不了" }),
    );
    mount();
    await act(async () => {
      history!.onOpenChange(true);
      await Promise.resolve();
    });
    expect(history!.status).toBe("error");
    expect(history!.loadError).toBe("读不到改动记录：读不了");
  });
});
