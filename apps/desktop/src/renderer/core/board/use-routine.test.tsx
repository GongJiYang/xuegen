import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import type { AgentToHostMessage } from "@shared/protocol.js";
import type { RoutineState } from "@shared/routine.js";
import { setTodayOverride } from "../today.js";
import { VaultReloadProvider } from "./reload-registry.js";
import { useRoutine } from "./use-routine.js";
import { useVaultReloadTriggers } from "./use-vault-reload.js";

const clientMock = vi.hoisted(() => ({ data: vi.fn(), listeners: [] as ((event: unknown) => void)[] }));
vi.mock("../client.js", () => ({
  data: clientMock.data,
  subscribe: (listener: (event: unknown) => void) => {
    clientMock.listeners.push(listener);
    return () => {
      const index = clientMock.listeners.indexOf(listener);
      if (index >= 0) clientMock.listeners.splice(index, 1);
    };
  },
}));

function emitVaultChanged(): void {
  const event: AgentToHostMessage = { type: "vault-changed" };
  act(() => {
    for (const listener of [...clientMock.listeners]) listener(event);
  });
}

function wrapper({ children }: { children: ReactNode }): ReactNode {
  return <VaultReloadProvider>{children}</VaultReloadProvider>;
}

function useHarness() {
  useVaultReloadTriggers(false);
  return useRoutine();
}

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
  clientMock.listeners.length = 0;
  clientMock.data.mockReset();
  clientMock.data.mockImplementation(() => Promise.resolve({ ok: true, data: STATE }));
});

afterEach(() => {
  setTodayOverride(null);
});

describe("useRoutine", () => {
  it("首次 routine.list 带今天日期", async () => {
    const { result } = renderHook(() => useRoutine(), { wrapper });
    await waitFor(() => expect(result.current.state).not.toBeNull());
    expect(clientMock.data).toHaveBeenCalledWith({ kind: "routine.list", date: DATE });
    expect(result.current.state).toEqual(STATE);
  });

  it("edit 发 routine.edit（op/name/date），成功后重新加载", async () => {
    const { result } = renderHook(() => useRoutine(), { wrapper });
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

  it("库变了之后重新取每日必做", async () => {
    const { result } = renderHook(useHarness, { wrapper });
    await waitFor(() => expect(result.current.state).not.toBeNull());
    const before = listCalls();
    emitVaultChanged();
    await waitFor(() => expect(listCalls()).toBeGreaterThan(before));
  });
});
