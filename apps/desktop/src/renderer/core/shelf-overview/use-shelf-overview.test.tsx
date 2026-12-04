// useShelfOverview：按书取整本书进度。书单选第一本，切换书发一次请求，
// 没有书就不发请求（状态是 ready / null），reload 再发一遍同一本书。

import { useEffect } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, render } from "@testing-library/react";
import type { ShelfListItem } from "@shared/data-protocol.js";
import type { AsyncState } from "../board/state.js";
import { todayKey } from "../today.js";
import { useShelfOverview, type ShelfOverviewResource } from "./use-shelf-overview.js";

const clientMock = vi.hoisted(() => ({ data: vi.fn() }));
vi.mock("../client.js", () => ({ data: clientMock.data }));

const book = (
  slug: string,
  short: string,
  slot: ShelfListItem["slot"],
  status: ShelfListItem["status"],
  order: number | null,
): ShelfListItem => ({ slug, short, slot, status, order }) as ShelfListItem;

const A = book("a", "A", "planned", "reading", 1);
const B = book("b", "B", "planned", "queued", 2);

let hook: ShelfOverviewResource | null = null;

function Harness({ list }: { list: AsyncState<ShelfListItem[]> }) {
  const current = useShelfOverview(list);
  useEffect(() => {
    hook = current;
  });
  return null;
}

/** Every `shelf.overview` request the hook sent, in order. */
function overviewCalls(): unknown[] {
  return clientMock.data.mock.calls
    .map((call: { kind: string }[]) => call[0])
    .filter((request): request is { kind: string } => request?.kind === "shelf.overview");
}

async function settle(): Promise<void> {
  await act(async () => {
    await Promise.resolve();
    await Promise.resolve();
  });
}

beforeEach(() => {
  hook = null;
  clientMock.data.mockReset();
  clientMock.data.mockImplementation((request: { kind: string; slug?: string }) =>
    request.kind === "shelf.overview"
      ? Promise.resolve({ ok: true, data: { slug: request.slug } })
      : Promise.resolve({ ok: true, data: null }),
  );
});

afterEach(() => {
  hook = null;
  vi.restoreAllMocks();
});

describe("useShelfOverview", () => {
  it("loads the first book and lists one tab per book", async () => {
    render(<Harness list={{ status: "ready", value: [A, B] }} />);
    await settle();

    expect(overviewCalls()).toEqual([{ kind: "shelf.overview", slug: "a", today: todayKey() }]);
    expect(hook!.tabs).toEqual([
      { slug: "a", label: "A" },
      { slug: "b", label: "B（排队）" },
    ]);
    expect(hook!.selected).toBe("a");
    expect(hook!.state).toEqual({ status: "ready", value: { slug: "a" } });
  });

  it("asks again for the book the reader switches to", async () => {
    render(<Harness list={{ status: "ready", value: [A, B] }} />);
    await settle();

    await act(async () => {
      hook!.select("b");
      await Promise.resolve();
    });
    await settle();

    expect(overviewCalls()).toEqual([
      { kind: "shelf.overview", slug: "a", today: todayKey() },
      { kind: "shelf.overview", slug: "b", today: todayKey() },
    ]);
    expect(hook!.selected).toBe("b");
    expect(hook!.state).toEqual({ status: "ready", value: { slug: "b" } });
  });

  it("hands the picked book's 读法 row along", async () => {
    render(<Harness list={{ status: "ready", value: [A, B] }} />);
    await settle();
    expect(hook!.item).toEqual(A);

    await act(async () => {
      hook!.select("b");
      await Promise.resolve();
    });
    await settle();
    expect(hook!.item).toEqual(B);
  });

  it("asks for nothing, and stays null, when the shelf has no book", async () => {
    render(<Harness list={{ status: "ready", value: [] }} />);
    await settle();

    expect(overviewCalls()).toEqual([]);
    expect(hook!.tabs).toEqual([]);
    expect(hook!.selected).toBeNull();
    expect(hook!.state).toEqual({ status: "ready", value: null });
  });

  it("asks for nothing while the list is still loading", async () => {
    render(<Harness list={{ status: "loading" }} />);
    await settle();

    expect(overviewCalls()).toEqual([]);
    expect(hook!.tabs).toEqual([]);
    expect(hook!.selected).toBeNull();
    expect(hook!.state).toEqual({ status: "ready", value: null });
  });

  it("reloads the same book's progress", async () => {
    render(<Harness list={{ status: "ready", value: [A, B] }} />);
    await settle();
    expect(overviewCalls()).toHaveLength(1);

    await act(async () => {
      hook!.reload();
      await Promise.resolve();
    });
    await settle();

    expect(overviewCalls()).toEqual([
      { kind: "shelf.overview", slug: "a", today: todayKey() },
      { kind: "shelf.overview", slug: "a", today: todayKey() },
    ]);
  });
});
