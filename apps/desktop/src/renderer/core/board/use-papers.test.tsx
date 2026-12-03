// usePapers：挂载时拉 papers.list；写操作（改优先级 / 做卡 / 不读）成功后重载列表，
// 没返回前同 slug 再点不重复发。show 只读、不重载。

import { useEffect } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, render } from "@testing-library/react";
import { usePapers, type PapersResource } from "./use-papers.js";

const clientMock = vi.hoisted(() => ({ data: vi.fn() }));
vi.mock("../client.js", () => ({ data: clientMock.data }));

interface Deferred {
  promise: Promise<unknown>;
  resolve(value: unknown): void;
}

function deferred(): Deferred {
  let resolve!: (value: unknown) => void;
  const promise = new Promise<unknown>((res) => {
    resolve = res;
  });
  return { promise, resolve };
}

/** The write requests the hook sent, in order; each one resolves by hand. */
let writes: { request: Record<string, unknown>; pending: Deferred }[] = [];

let papers: PapersResource | null = null;

function Harness() {
  const current = usePapers();
  useEffect(() => {
    papers = current;
  });
  return null;
}

const WRITE_KINDS = new Set(["papers.priority", "papers.cards", "papers.drop"]);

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
  writes = [];
  papers = null;
  clientMock.data.mockReset();
  clientMock.data.mockImplementation((request: { kind: string }) => {
    if (WRITE_KINDS.has(request.kind)) {
      const pending = deferred();
      writes.push({ request, pending });
      return pending.promise;
    }
    if (request.kind === "papers.list") {
      return Promise.resolve({ ok: true, data: { inbox: [], done: [] } });
    }
    if (request.kind === "papers.show") {
      return Promise.resolve({
        ok: true,
        data: { slug: "p", title: "Attention", digest: "提出了自注意力。" },
      });
    }
    return Promise.resolve({ ok: true, data: null });
  });
});

afterEach(() => {
  papers = null;
  vi.restoreAllMocks();
});

describe("usePapers", () => {
  it("挂载即发 papers.list，状态带 inbox 与 done", async () => {
    render(<Harness />);
    await act(async () => {
      await Promise.resolve();
    });
    expect(lastCall("papers.list")).toEqual({ kind: "papers.list" });
    expect(papers!.list.state).toEqual({ status: "ready", value: { inbox: [], done: [] } });
  });

  it("setPriority 发 papers.priority；成功后重载列表", async () => {
    render(<Harness />);
    await act(async () => {
      await Promise.resolve();
    });
    const listBefore = calls("papers.list");

    let result!: Promise<boolean>;
    await act(async () => {
      result = papers!.setPriority("p", "high");
      await Promise.resolve();
    });
    expect(lastCall("papers.priority")).toEqual({ kind: "papers.priority", slug: "p", priority: "high" });

    await act(async () => {
      writes[writes.length - 1]!.pending.resolve({ ok: true, data: { slug: "p", priority: "high" } });
      await result;
    });
    await expect(result).resolves.toBe(true);
    expect(calls("papers.list")).toBeGreaterThan(listBefore);
  });

  it("setCards 与 drop 成功后同样重载列表", async () => {
    render(<Harness />);
    await act(async () => {
      await Promise.resolve();
    });
    const listBefore = calls("papers.list");

    let cards!: Promise<boolean>;
    let dropped!: Promise<boolean>;
    await act(async () => {
      cards = papers!.setCards("p", "on");
      dropped = papers!.drop("q");
      await Promise.resolve();
    });
    expect(lastCall("papers.cards")).toEqual({ kind: "papers.cards", slug: "p", cards: "on" });
    expect(lastCall("papers.drop")).toEqual({ kind: "papers.drop", slug: "q" });

    await act(async () => {
      writes.forEach((write) => write.pending.resolve({ ok: true, data: {} }));
      await Promise.all([cards, dropped]);
    });
    await expect(cards).resolves.toBe(true);
    await expect(dropped).resolves.toBe(true);
    expect(calls("papers.list")).toBe(listBefore + 2);
  });

  it("写入未返回时再点同一篇，只发一次请求", async () => {
    render(<Harness />);
    let second!: Promise<boolean>;
    await act(async () => {
      void papers!.drop("p");
      second = papers!.drop("p");
      await Promise.resolve();
    });
    expect(calls("papers.drop")).toBe(1);
    await expect(second).resolves.toBe(false);

    await act(async () => {
      writes[0]!.pending.resolve({ ok: true, data: {} });
      await Promise.resolve();
    });
  });

  it("show 发 papers.show 并返回论文与要点；不重载列表", async () => {
    render(<Harness />);
    await act(async () => {
      await Promise.resolve();
    });
    const listBefore = calls("papers.list");

    let shown: unknown;
    await act(async () => {
      shown = await papers!.show("p");
    });
    expect(lastCall("papers.show")).toEqual({ kind: "papers.show", slug: "p" });
    expect(shown).toEqual({ slug: "p", title: "Attention", digest: "提出了自注意力。" });
    expect(calls("papers.list")).toBe(listBefore);
  });
});
