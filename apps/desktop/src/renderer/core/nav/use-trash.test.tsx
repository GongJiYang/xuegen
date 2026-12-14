import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, renderHook, waitFor } from "@testing-library/react";
import type { SessionTrashEntry } from "@shared/session-trash.js";
import { useTrash } from "./use-trash.js";

const clientMock = vi.hoisted(() => ({ data: vi.fn() }));
vi.mock("../client.js", () => ({ data: clientMock.data }));

const CURRENT = "/home/sessions/--vault--/2026-12-14T10-00-00.jsonl";

function entry(overrides: Partial<SessionTrashEntry> = {}): SessionTrashEntry {
  return {
    file: "/home/sessions/--vault--/.trash/2026-12-13T09-00-00.jsonl",
    title: "从全称肯定前件式到反证法",
    trashedAt: "2026-12-14T10:00:00.000Z",
    daysLeft: 29,
    ...overrides,
  };
}

const entries = [entry(), entry({ file: "/home/sessions/--vault--/.trash/old.jsonl", title: "旧会话", daysLeft: 3 })];

function calls(kind: string): unknown[] {
  return clientMock.data.mock.calls
    .map((call: { kind: string }[]) => call[0])
    .filter((request: { kind?: string } | undefined) => request?.kind === kind);
}

beforeEach(() => {
  clientMock.data.mockReset();
  clientMock.data.mockImplementation((request: { kind: string }) => {
    if (request.kind === "sessions.trashList") return Promise.resolve({ ok: true, data: entries });
    if (request.kind === "sessions.restore") return Promise.resolve({ ok: true, data: { file: "/restored.jsonl" } });
    return Promise.resolve({ ok: false, code: "unknown", error: "no" });
  });
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("useTrash", () => {
  it("lists the trash of the current session's folder", async () => {
    const { result } = renderHook(() => useTrash(CURRENT));

    await waitFor(() => expect(result.current.status).toBe("ready"));
    expect(result.current.entries).toEqual(entries);
    expect(calls("sessions.trashList")).toEqual([{ kind: "sessions.trashList", current: CURRENT }]);
  });

  it("does not ask without a current session", async () => {
    const { result } = renderHook(() => useTrash(null));

    await waitFor(() => expect(result.current.status).toBe("ready"));
    expect(result.current.entries).toEqual([]);
    expect(calls("sessions.trashList")).toEqual([]);
  });

  it("shows the load error", async () => {
    clientMock.data.mockImplementation((request: { kind: string }) =>
      request.kind === "sessions.trashList"
        ? Promise.resolve({ ok: false, code: "unknown", error: "读不到" })
        : Promise.resolve({ ok: true, data: { file: "/restored.jsonl" } }),
    );
    const { result } = renderHook(() => useTrash(CURRENT));

    await waitFor(() => expect(result.current.status).toBe("error"));
    expect(result.current.error).toContain("读不到");
  });

  it("restores a session and reloads the list", async () => {
    const { result } = renderHook(() => useTrash(CURRENT));
    await waitFor(() => expect(result.current.status).toBe("ready"));

    clientMock.data.mockImplementation((request: { kind: string }) => {
      if (request.kind === "sessions.trashList") return Promise.resolve({ ok: true, data: [entries[1]] });
      return Promise.resolve({ ok: true, data: { file: "/restored.jsonl" } });
    });

    let restored = false;
    await act(async () => {
      restored = await result.current.restore(entries[0]?.file ?? "");
    });

    expect(restored).toBe(true);
    expect(calls("sessions.restore")).toEqual([{ kind: "sessions.restore", file: entries[0]?.file }]);
    expect(calls("sessions.trashList")).toHaveLength(2);
    expect(result.current.entries).toEqual([entries[1]]);
  });

  it("keeps the row and shows the error when restoring fails", async () => {
    const { result } = renderHook(() => useTrash(CURRENT));
    await waitFor(() => expect(result.current.status).toBe("ready"));
    clientMock.data.mockImplementation((request: { kind: string }) =>
      request.kind === "sessions.restore"
        ? Promise.resolve({ ok: false, code: "invalid-request", error: "这个文件不在回收站里。" })
        : Promise.resolve({ ok: true, data: entries }),
    );

    let restored = true;
    await act(async () => {
      restored = await result.current.restore(entries[0]?.file ?? "");
    });

    expect(restored).toBe(false);
    expect(result.current.entries).toEqual(entries);
    expect(result.current.errors[entries[0]?.file ?? ""]).toBe("这个文件不在回收站里。");
  });
});
