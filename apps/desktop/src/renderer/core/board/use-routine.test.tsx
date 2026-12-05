import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, renderHook, waitFor } from "@testing-library/react";
import type { RoutineState } from "@shared/routine.js";
import { setTodayOverride } from "../today.js";
import { useRoutine } from "./use-routine.js";

const clientMock = vi.hoisted(() => ({ data: vi.fn() }));
vi.mock("../client.js", () => ({ data: clientMock.data }));

const DATE = "2026-12-05";
const STATE: RoutineState = {
  date: DATE,
  due: ["背单词 30 个", "锻炼 20 分钟"],
  done: ["背单词 30 个"],
  items: [],
  week: [],
};

function listCalls(): number {
  return clientMock.data.mock.calls.filter(([request]) => request.kind === "routine.list").length;
}

beforeEach(() => {
  setTodayOverride(DATE);
  clientMock.data.mockReset();
  clientMock.data.mockImplementation(() => Promise.resolve({ ok: true, data: STATE }));
});

afterEach(() => {
  setTodayOverride(null);
});

describe("useRoutine", () => {
  it("首次 routine.list 带今天日期", async () => {
    const { result } = renderHook(() => useRoutine());
    await waitFor(() => expect(result.current.state).not.toBeNull());
    expect(clientMock.data).toHaveBeenCalledWith({ kind: "routine.list", date: DATE });
    expect(result.current.state).toEqual(STATE);
  });

  it("edit 发 routine.edit（op/name/date），成功后重新加载", async () => {
    const { result } = renderHook(() => useRoutine());
    await waitFor(() => expect(result.current.state).not.toBeNull());
    const before = listCalls();

    act(() => result.current.edit("check", "背单词 30 个"));

    await waitFor(() =>
      expect(clientMock.data).toHaveBeenCalledWith({
        kind: "routine.edit",
        op: "check",
        name: "背单词 30 个",
        date: DATE,
      }),
    );
    await waitFor(() => expect(listCalls()).toBeGreaterThan(before));
  });
});
