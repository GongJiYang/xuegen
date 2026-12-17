import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { VaultReloadProvider, useVaultReloadAll } from "./reload-registry.js";
import { useCycle } from "./use-cycle.js";

const clientMock = vi.hoisted(() => ({ data: vi.fn(), day: "2026-12-15" }));

vi.mock("../client.js", () => ({ data: clientMock.data }));
vi.mock("../today.js", () => ({
  todayKey: () => clientMock.day,
  now: () => new Date(`${clientMock.day}T09:00:00`),
  realNowIso: () => new Date().toISOString(),
}));

const DAY = { date: "2026-12-15", cycle: "C1", kind: "main", lessons: [], records: [], plans: [] };
const MONTH = { month: "2026-12", days: {} };
const OVERVIEW = { cycle: "C1", start: "2026-12-01", end: "2027-01-18", days: [] };

function wrapper({ children }: { children: ReactNode }): ReactNode {
  return <VaultReloadProvider>{children}</VaultReloadProvider>;
}

function useHarness() {
  return { cycle: useCycle("2026-12"), reloadAll: useVaultReloadAll() };
}

function dayRequests(): string[] {
  return clientMock.data.mock.calls
    .filter(([request]) => request.kind === "cycle.day")
    .map(([request]) => request.date);
}

beforeEach(() => {
  clientMock.day = "2026-12-15";
  clientMock.data.mockReset();
  clientMock.data.mockImplementation((request: { kind: string }) => {
    if (request.kind === "cycle.month") return Promise.resolve({ ok: true, data: MONTH });
    if (request.kind === "cycle.overview") return Promise.resolve({ ok: true, data: OVERVIEW });
    return Promise.resolve({ ok: true, data: DAY });
  });
});

describe("useCycle", () => {
  it("首次按今天与明天取数", async () => {
    const { result } = renderHook(useHarness, { wrapper });
    await waitFor(() => expect(result.current.cycle.today.state.status).toBe("ready"));
    expect(dayRequests()).toEqual(["2026-12-15", "2026-12-16"]);
  });

  it("跨过午夜后重载，请求带新日期", async () => {
    const { result } = renderHook(useHarness, { wrapper });
    await waitFor(() => expect(result.current.cycle.today.state.status).toBe("ready"));
    clientMock.day = "2026-12-16";
    await act(async () => {
      result.current.reloadAll();
    });
    await waitFor(() => expect(dayRequests()).toContain("2026-12-17"));
    expect(dayRequests().slice(-2)).toEqual(["2026-12-16", "2026-12-17"]);
  });
});
