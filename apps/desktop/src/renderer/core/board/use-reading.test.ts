// useReading 的测试：渐进阅读撤掉后，hook 只发 `reading.sources` 与书房请求，
// 不再请求 reading.today / reading.queue / reading.stats。

import { createElement } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { render } from "@testing-library/react";
import { useReading } from "./use-reading.js";

const clientMock = vi.hoisted(() => ({ data: vi.fn() }));
vi.mock("../client.js", () => ({ data: clientMock.data }));

function Harness() {
  useReading();
  return null;
}

beforeEach(() => {
  clientMock.data.mockReset();
  clientMock.data.mockImplementation(() => Promise.resolve({ ok: true, data: [] }));
});

describe("useReading", () => {
  it("只请求 reading.sources 与书房数据，不再请求队列三种", () => {
    render(createElement(Harness));
    const kinds = clientMock.data.mock.calls.map((call: { kind: string }[]) => call[0]?.kind);
    expect(kinds).toContain("reading.sources");
    expect(kinds).toContain("shelf.today");
    expect(kinds).toContain("shelf.list");
    expect(kinds).not.toContain("reading.today");
    expect(kinds).not.toContain("reading.queue");
    expect(kinds).not.toContain("reading.stats");
  });
});
