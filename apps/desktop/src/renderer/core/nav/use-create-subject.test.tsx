import { afterEach, describe, expect, it, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { useCreateSubject } from "./use-create-subject.js";

const clientMock = vi.hoisted(() => ({ data: vi.fn() }));
vi.mock("../client.js", () => ({ data: clientMock.data }));

afterEach(() => {
  clientMock.data.mockReset();
});

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

describe("useCreateSubject", () => {
  it("连点两次只发一次；成功后用返回的 id 打开画布", async () => {
    const pending = deferred<{ ok: true; data: { ok: true; id: string; title: string; created: boolean } }>();
    clientMock.data.mockReturnValueOnce(pending.promise);
    const open = vi.fn();
    const { result } = renderHook(() => useCreateSubject({ open }));
    let first!: Promise<boolean>;
    let second!: Promise<boolean>;
    act(() => {
      first = result.current.create("操作系统");
      second = result.current.create("操作系统");
    });
    expect(result.current.busy).toBe(true);
    expect(clientMock.data).toHaveBeenCalledTimes(1);
    expect(clientMock.data).toHaveBeenCalledWith({ kind: "subject.create", title: "操作系统" });
    expect(await second).toBe(false);
    await act(async () => {
      pending.resolve({ ok: true, data: { ok: true, id: "subject-20261230-1", title: "操作系统", created: true } });
      expect(await first).toBe(true);
    });
    expect(open).toHaveBeenCalledWith("subject-20261230-1", "操作系统");
    expect(result.current.busy).toBe(false);
    expect(result.current.error).toBeNull();
  });

  it("已有同名科目也直接打开", async () => {
    clientMock.data.mockResolvedValueOnce({
      ok: true,
      data: { ok: true, id: "operating-systems", title: "Operating Systems", created: false },
    });
    const open = vi.fn();
    const { result } = renderHook(() => useCreateSubject({ open }));
    await act(async () => {
      expect(await result.current.create("Operating Systems")).toBe(true);
    });
    expect(open).toHaveBeenCalledWith("operating-systems", "Operating Systems");
  });

  it("失败给出大白话原因、不打开画布，能再试", async () => {
    clientMock.data.mockResolvedValueOnce({
      ok: false,
      code: "script-failed",
      error: "脚本 cycle-plan/subjects.mjs 执行失败：subjects: 科目名里不能有 [、] 或 |",
    });
    clientMock.data.mockResolvedValueOnce({
      ok: true,
      data: { ok: true, id: "subject-20261230-1", title: "操作系统", created: true },
    });
    const open = vi.fn();
    const { result } = renderHook(() => useCreateSubject({ open }));
    await act(async () => {
      expect(await result.current.create("操作系统")).toBe(false);
    });
    expect(result.current.error).toBe("科目名里不能有 [、] 或 |");
    expect(open).not.toHaveBeenCalled();
    expect(result.current.busy).toBe(false);
    await act(async () => {
      expect(await result.current.create("操作系统")).toBe(true);
    });
    expect(clientMock.data).toHaveBeenCalledTimes(2);
    expect(result.current.error).toBeNull();
    expect(open).toHaveBeenCalledWith("subject-20261230-1", "操作系统");
  });
});
