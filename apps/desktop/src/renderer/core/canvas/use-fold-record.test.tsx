import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { useEffect, type ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { CourseRecordStatus } from "@shared/course-end.js";
import type { FinishPhase } from "./finish-core.js";
import type * as Registry from "../board/reload-registry.js";

const dataMock = vi.hoisted(() => vi.fn());
const reloadSpy = vi.hoisted(() => vi.fn());

vi.mock("../client.js", () => ({
  data: dataMock,
  send: vi.fn(),
  subscribe: vi.fn(() => () => undefined),
  pathForFile: vi.fn(),
}));

vi.mock("../board/reload-registry.js", async (importOriginal) => {
  const actual = await importOriginal<typeof Registry>();
  return {
    ...actual,
    useVaultReload: (reload: (scope?: "canvas") => void, scope?: "all" | "canvas") => {
      reloadSpy();
      actual.useVaultReload(reload, scope);
    },
  };
});

import { VaultReloadProvider, useVaultReload, useVaultReloadAll } from "../board/reload-registry.js";
import {
  invalidateFoldRecords,
  resetFoldRecords,
  useFoldRecord,
  type FoldRecordResult,
} from "./use-fold-record.js";

function status(over: Partial<CourseRecordStatus> = {}): CourseRecordStatus {
  return {
    exists: true,
    pending: false,
    done: true,
    verified: true,
    left: null,
    summary: {
      lesson: "D10",
      state: "done",
      reached: "三张都讲完了",
      left: "三道题还没答",
      next: "先答这三道",
    },
    text: "完成：D10",
    feedback: null,
    ...over,
  };
}

interface HookProps {
  slug: string;
  record: string | null;
  phase: FinishPhase;
  visible: boolean;
}

function wrapper({ children }: { children: ReactNode }) {
  return <VaultReloadProvider>{children}</VaultReloadProvider>;
}

let reloadAll: (() => void) | null = null;

function Driver(): null {
  const reload = useVaultReloadAll();
  useEffect(() => {
    reloadAll = reload;
    return () => {
      reloadAll = null;
    };
  }, [reload]);
  return null;
}

function Register(): null {
  useVaultReload(invalidateFoldRecords, "all");
  return null;
}

function hook(initial: HookProps) {
  return renderHook(
    ({ slug, record, phase, visible }: HookProps) =>
      useFoldRecord({ slug, record, phase, visible }),
    { initialProps: initial, wrapper },
  );
}

beforeEach(() => {
  resetFoldRecords();
  dataMock.mockReset();
  reloadSpy.mockClear();
  reloadAll = null;
});

afterEach(() => {
  cleanup();
  resetFoldRecords();
});

describe("useFoldRecord 重读", () => {
  it("写好后重读并换成写好的内容，重读时不闪读取中", async () => {
    const pending = status({ pending: true, summary: null, text: "小结待写" });
    const done = status();
    dataMock.mockResolvedValueOnce({ ok: true, data: pending });
    dataMock.mockResolvedValueOnce({ ok: true, data: done });
    const seen: FoldRecordResult[] = [];
    const { result, rerender } = renderHook(
      (props: HookProps) => {
        const value = useFoldRecord(props);
        seen.push(value);
        return value;
      },
      { initialProps: { slug: "math", record: "2026-12-28-01", phase: "writing", visible: true }, wrapper },
    );
    await waitFor(() => expect(result.current.recordStatus?.text).toBe("小结待写"));
    seen.length = 0;
    rerender({ slug: "math", record: "2026-12-28-01", phase: "written", visible: true });
    await waitFor(() => expect(result.current.recordStatus?.text).toBe("完成：D10"));
    expect(dataMock.mock.calls.filter((call) => (call[0] as { kind: string }).kind === "course.recordStatus")).toHaveLength(2);
    expect(seen.every((value) => value.state !== "loading")).toBe(true);
  });

  it("点再试后重读，读不到先报错再试成功", async () => {
    dataMock.mockResolvedValueOnce({ ok: false, code: "script-failed", error: "读不到" });
    dataMock.mockResolvedValueOnce({ ok: true, data: status() });
    const { result } = hook({ slug: "math", record: "2026-12-28-01", phase: "written", visible: true });
    await waitFor(() => expect(result.current.state).toBe("error"));
    act(() => result.current.retry());
    await waitFor(() => expect(result.current.state).toBe("ready"));
    expect(result.current.recordStatus?.text).toBe("完成：D10");
    expect(dataMock).toHaveBeenCalledTimes(2);
  });

  it("库变了重读", async () => {
    dataMock.mockResolvedValueOnce({ ok: true, data: status({ text: "旧内容" }) });
    dataMock.mockResolvedValueOnce({ ok: true, data: status({ text: "新内容" }) });
    const { result } = renderHook(
      (props: HookProps) => useFoldRecord(props),
      {
        initialProps: { slug: "math", record: "2026-12-28-01", phase: "written", visible: true },
        wrapper: ({ children }) => (
          <VaultReloadProvider>
            <Driver />
            <Register />
            {children}
          </VaultReloadProvider>
        ),
      },
    );
    await waitFor(() => expect(result.current.recordStatus?.text).toBe("旧内容"));
    act(() => reloadAll?.());
    await waitFor(() => expect(result.current.recordStatus?.text).toBe("新内容"));
    expect(dataMock).toHaveBeenCalledTimes(2);
  });

  it("30 张卡库变一次只登记一次、每张只重读一次", async () => {
    dataMock.mockImplementation((request: { slug: string; record: string }) =>
      Promise.resolve({ ok: true, data: status({ text: `${request.record}` }) }),
    );
    const keys = Array.from({ length: 30 }, (_, index) => `2026-12-28-${String(index + 1).padStart(2, "0")}`);
    function Cards(): ReactNode {
      return (
        <>
          <Driver />
          <Register />
          {keys.map((record) => (
            <Card key={record} record={record} />
          ))}
        </>
      );
    }
    function Card({ record }: { record: string }): ReactNode {
      const value = useFoldRecord({ slug: "math", record, phase: "written", visible: true });
      return <span data-record={record}>{value.recordStatus?.text ?? ""}</span>;
    }
    const { container, unmount } = await import("@testing-library/react").then(({ render }) =>
      render(
        <VaultReloadProvider>
          <Cards />
        </VaultReloadProvider>,
      ),
    );
    await waitFor(() => expect(container.querySelectorAll("span[data-record]")).toHaveLength(30));
    await waitFor(() => expect(dataMock).toHaveBeenCalledTimes(30));
    expect(reloadSpy).toHaveBeenCalledTimes(1);
    act(() => reloadAll?.());
    await waitFor(() => expect(dataMock).toHaveBeenCalledTimes(60));
    const counts = new Map<string, number>();
    for (const call of dataMock.mock.calls) {
      const record = (call[0] as { record: string }).record;
      counts.set(record, (counts.get(record) ?? 0) + 1);
    }
    for (const record of keys) expect(counts.get(record)).toBe(2);
    unmount();
  });
});
