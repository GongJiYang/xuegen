// useShelf 写入连点的测试：同一个键的请求还没返回时再点，不重复发第二遍；
// 返回（成功或失败）之后照常能再发。

import { useEffect } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, render } from "@testing-library/react";
import { useShelf, type ShelfResource } from "./use-shelf.js";

const clientMock = vi.hoisted(() => ({ data: vi.fn() }));
vi.mock("../client.js", () => ({ data: clientMock.data }));

interface Deferred {
  promise: Promise<unknown>;
  resolve(value: unknown): void;
  reject(error: unknown): void;
}

function deferred(): Deferred {
  let resolve!: (value: unknown) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<unknown>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

/** The write requests the hook sent, in order; each one resolves by hand. */
let writes: { request: { kind: string; slug?: string }; pending: Deferred }[] = [];

let shelf: ShelfResource | null = null;

function Harness() {
  const current = useShelf();
  useEffect(() => {
    shelf = current;
  });
  return null;
}

function mount(): void {
  render(<Harness />);
}

function calls(kind: string): number {
  return clientMock.data.mock.calls.filter((call: { kind: string }[]) => call[0]?.kind === kind).length;
}

/** The most recent request of one kind the hook sent. */
function lastCall(kind: string): Record<string, unknown> | undefined {
  return clientMock.data.mock.calls
    .map((call: Record<string, unknown>[]) => call[0])
    .filter((request) => request?.kind === kind)
    .pop();
}

const WRITE_KINDS = new Set([
  "shelf.done",
  "shelf.extract",
  "shelf.mode",
  "shelf.cards",
  "shelf.digestSeen",
]);

beforeEach(() => {
  writes = [];
  clientMock.data.mockReset();
  clientMock.data.mockImplementation((request: { kind: string }) => {
    if (WRITE_KINDS.has(request.kind)) {
      const pending = deferred();
      writes.push({ request, pending });
      return pending.promise;
    }
    if (request.kind === "shelf.digestShow") {
      return Promise.resolve({
        ok: true,
        data: { slug: "epp", index: 2, heading: "要点 · 第 2 段", text: "这段说归纳法。" },
      });
    }
    return Promise.resolve({ ok: true, data: request.kind === "shelf.list" ? [] : null });
  });
});

afterEach(() => {
  shelf = null;
  vi.restoreAllMocks();
});

describe("useShelf 写入连点", () => {
  it("第一次 done 还没返回时再点，只发一次请求，第二次直接返回 false", async () => {
    mount();
    let first!: Promise<boolean>;
    let second!: Promise<boolean>;
    await act(async () => {
      first = shelf!.done("a");
      second = shelf!.done("a");
      await Promise.resolve();
    });

    expect(calls("shelf.done")).toBe(1);
    await expect(second).resolves.toBe(false);

    // 第一次返回后再点，照常发第二次。
    await act(async () => {
      writes[0]!.pending.resolve({ ok: true, data: {} });
      await first;
    });
    await act(async () => {
      void shelf!.done("a");
      await Promise.resolve();
    });
    expect(calls("shelf.done")).toBe(2);

    await act(async () => {
      writes[1]!.pending.resolve({ ok: true, data: {} });
      await Promise.resolve();
    });
  });

  it("done 失败后释放锁，再点照常发", async () => {
    mount();
    const first = shelf!.done("a");
    expect(calls("shelf.done")).toBe(1);

    await act(async () => {
      writes[0]!.pending.resolve({ ok: false, code: "script-failed", error: "boom" });
      await first;
    });
    await act(async () => {
      void shelf!.done("a");
      await Promise.resolve();
    });
    expect(calls("shelf.done")).toBe(2);

    await act(async () => {
      writes[1]!.pending.resolve({ ok: true, data: {} });
      await Promise.resolve();
    });
  });

  it("done 抛错后释放锁，再点照常发", async () => {
    mount();
    const first = shelf!.done("a");
    expect(calls("shelf.done")).toBe(1);

    await act(async () => {
      writes[0]!.pending.reject(new Error("disconnected"));
      await expect(first).rejects.toThrow("disconnected");
    });
    await act(async () => {
      void shelf!.done("a");
      await Promise.resolve();
    });
    expect(calls("shelf.done")).toBe(2);

    await act(async () => {
      writes[1]!.pending.resolve({ ok: true, data: {} });
      await Promise.resolve();
    });
  });

  it("不同 slug 互不影响", async () => {
    mount();
    let other!: Promise<boolean>;
    await act(async () => {
      void shelf!.done("a");
      other = shelf!.done("b");
      await Promise.resolve();
    });
    expect(calls("shelf.done")).toBe(2);

    await act(async () => {
      writes[0]!.pending.resolve({ ok: true, data: {} });
      writes[1]!.pending.resolve({ ok: true, data: {} });
      await other;
    });
  });

  it("extract 未返回时再保存同一段：只发一次，第二次返回 null", async () => {
    mount();
    let first!: Promise<string | null>;
    let second!: Promise<string | null>;
    await act(async () => {
      first = shelf!.extract("a", 12, "原文");
      second = shelf!.extract("a", 12, "原文");
      await Promise.resolve();
    });

    expect(calls("shelf.extract")).toBe(1);
    await expect(second).resolves.toBeNull();

    await act(async () => {
      writes[0]!.pending.resolve({ ok: true, data: {} });
      await first;
    });
    // 返回后再保存同一段，照常发。
    await act(async () => {
      void shelf!.extract("a", 12, "原文");
      await Promise.resolve();
    });
    expect(calls("shelf.extract")).toBe(2);

    await act(async () => {
      writes[1]!.pending.resolve({ ok: true, data: {} });
      await Promise.resolve();
    });
  });

  it("extract 失败后释放锁，再保存照常发并返回错误文案", async () => {
    mount();
    const first = shelf!.extract("a", 12, "原文");
    expect(calls("shelf.extract")).toBe(1);

    await act(async () => {
      writes[0]!.pending.resolve({ ok: false, code: "script-failed", error: "页码越界" });
      await expect(first).resolves.toBe("页码越界");
    });
    await act(async () => {
      void shelf!.extract("a", 12, "原文");
      await Promise.resolve();
    });
    expect(calls("shelf.extract")).toBe(2);

    await act(async () => {
      writes[1]!.pending.resolve({ ok: true, data: {} });
      await Promise.resolve();
    });
  });

  it("setMode 发 shelf.mode 请求并带今天；成功后重载 today 与 list", async () => {
    mount();
    await act(async () => {
      await Promise.resolve();
    });
    const todayBefore = calls("shelf.today");
    const listBefore = calls("shelf.list");

    let result!: Promise<boolean>;
    await act(async () => {
      result = shelf!.setMode("epp", "proxy");
      await Promise.resolve();
    });
    expect(lastCall("shelf.mode")).toMatchObject({ kind: "shelf.mode", slug: "epp", mode: "proxy" });
    expect(typeof lastCall("shelf.mode")?.today).toBe("string");

    await act(async () => {
      writes[writes.length - 1]!.pending.resolve({ ok: true, data: { slug: "epp", mode: "proxy" } });
      await result;
    });
    await expect(result).resolves.toBe(true);
    expect(calls("shelf.today")).toBeGreaterThan(todayBefore);
    expect(calls("shelf.list")).toBeGreaterThan(listBefore);
  });

  it("setMode 未返回时再点同一本，只发一次请求", async () => {
    mount();
    let second!: Promise<boolean>;
    await act(async () => {
      void shelf!.setMode("epp", "proxy");
      second = shelf!.setMode("epp", "course");
      await Promise.resolve();
    });
    expect(calls("shelf.mode")).toBe(1);
    await expect(second).resolves.toBe(false);

    await act(async () => {
      writes[writes.length - 1]!.pending.resolve({ ok: true, data: {} });
      await Promise.resolve();
    });
  });

  it("setCards 发 shelf.cards；成功后只重载 list 与 today，不重读 week", async () => {
    mount();
    await act(async () => {
      await Promise.resolve();
    });
    const weekBefore = calls("shelf.week");
    const listBefore = calls("shelf.list");
    const todayBefore = calls("shelf.today");

    let result!: Promise<boolean>;
    await act(async () => {
      result = shelf!.setCards("epp", "on");
      await Promise.resolve();
    });
    expect(lastCall("shelf.cards")).toEqual({ kind: "shelf.cards", slug: "epp", cards: "on" });

    await act(async () => {
      writes[writes.length - 1]!.pending.resolve({ ok: true, data: { slug: "epp", cards: "on" } });
      await result;
    });
    await expect(result).resolves.toBe(true);
    expect(calls("shelf.list")).toBeGreaterThan(listBefore);
    expect(calls("shelf.today")).toBeGreaterThan(todayBefore);
    expect(calls("shelf.week")).toBe(weekBefore);
  });

  it("digestShow 只读要点：返回 heading 与 text，不触发重载", async () => {
    mount();
    await act(async () => {
      await Promise.resolve();
    });
    const todayBefore = calls("shelf.today");

    let digest: { heading: string; text: string } | null = null;
    await act(async () => {
      digest = await shelf!.digestShow("epp", 2);
    });
    expect(lastCall("shelf.digestShow")).toEqual({ kind: "shelf.digestShow", slug: "epp", index: 2 });
    expect(digest).toEqual({ heading: "要点 · 第 2 段", text: "这段说归纳法。" });
    expect(calls("shelf.today")).toBe(todayBefore);
  });

  it("digestSeen 发 shelf.digestSeen 并带今天；成功后重载 today", async () => {
    mount();
    await act(async () => {
      await Promise.resolve();
    });
    const todayBefore = calls("shelf.today");

    let result!: Promise<boolean>;
    await act(async () => {
      result = shelf!.digestSeen("epp", 2);
      await Promise.resolve();
    });
    expect(lastCall("shelf.digestSeen")).toMatchObject({
      kind: "shelf.digestSeen",
      slug: "epp",
      index: 2,
    });
    expect(typeof lastCall("shelf.digestSeen")?.today).toBe("string");

    await act(async () => {
      writes[writes.length - 1]!.pending.resolve({ ok: true, data: { slug: "epp", index: 2, seen: true } });
      await result;
    });
    await expect(result).resolves.toBe(true);
    expect(calls("shelf.today")).toBeGreaterThan(todayBefore);
  });
});
