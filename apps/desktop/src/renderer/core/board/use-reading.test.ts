// useReading 的测试：发出 `reading.sources`、书房与论文请求；
// 不再请求 reading.today / reading.queue / reading.stats。
// reload() 会连同 papers.list 一起重载。

import { createElement, useEffect } from "react";
import { act, render } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useReading, type ReadingResource } from "./use-reading.js";

const clientMock = vi.hoisted(() => ({ data: vi.fn() }));
vi.mock("../client.js", () => ({ data: clientMock.data }));

let reading: ReadingResource | null = null;

function Harness() {
  const current = useReading();
  useEffect(() => {
    reading = current;
  });
  return null;
}

function calls(kind: string): number {
  return clientMock.data.mock.calls.filter((call: { kind: string }[]) => call[0]?.kind === kind).length;
}

beforeEach(() => {
  reading = null;
  clientMock.data.mockReset();
  clientMock.data.mockImplementation((request: { kind: string }) =>
    Promise.resolve({ ok: true, data: request.kind === "papers.list" ? { inbox: [], done: [] } : [] }),
  );
});

describe("useReading", () => {
  it("请求 reading.sources、书房与论文数据，不再请求队列三种", () => {
    render(createElement(Harness));
    const kinds = clientMock.data.mock.calls.map((call: { kind: string }[]) => call[0]?.kind);
    expect(kinds).toContain("reading.sources");
    expect(kinds).toContain("shelf.today");
    expect(kinds).toContain("shelf.list");
    expect(kinds).toContain("papers.list");
    expect(kinds).not.toContain("reading.today");
    expect(kinds).not.toContain("reading.queue");
    expect(kinds).not.toContain("reading.stats");
  });

  it("reload() 会重载 papers.list", () => {
    render(createElement(Harness));
    const before = calls("papers.list");
    act(() => reading!.reload());
    expect(calls("papers.list")).toBe(before + 1);
  });
});
