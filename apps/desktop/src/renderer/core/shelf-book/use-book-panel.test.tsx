import { useEffect } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, render } from "@testing-library/react";
import type { BookOutline } from "@shared/shelf-reading.js";
import { setTodayOverride } from "../today.js";
import { useBookPanel, type BookPanel } from "./use-book-panel.js";

const clientMock = vi.hoisted(() => ({ data: vi.fn() }));
vi.mock("../client.js", () => ({ data: clientMock.data }));

const TODAY = "2026-11-17";

const OUTLINE: BookOutline = {
  slug: "models",
  title: "Models",
  short: "Models",
  mode: "self",
  cards: "off",
  unit: "段",
  position: 1,
  total: 26,
  today: 1,
  rows: [{ index: 1, title: "开头", from: 1, to: 1, read: false, digest: false }],
  toc: [],
  digests: [{ index: 1, heading: "第 1 段" }],
};

let captured: BookPanel | null = null;

function Harness({ current }: { current: { slug: string; short: string } | null }) {
  const panel = useBookPanel(current);
  useEffect(() => {
    captured = panel;
  });
  return null;
}

beforeEach(() => {
  setTodayOverride(TODAY);
  captured = null;
  clientMock.data.mockReset();
  clientMock.data.mockImplementation((request: { kind: string }) => {
    if (request.kind === "shelf.outline") return Promise.resolve({ ok: true, data: OUTLINE });
    if (request.kind === "shelf.digestShow") {
      return Promise.resolve({ ok: true, data: { slug: "models", index: 1, heading: "第 1 段", text: "这段说模型。" } });
    }
    return Promise.resolve({ ok: false, code: "unknown", error: "unexpected" });
  });
});

afterEach(() => {
  setTodayOverride(null);
  captured = null;
  vi.restoreAllMocks();
});

describe("useBookPanel", () => {
  it("does not request anything without an open book", async () => {
    render(<Harness current={null} />);
    await act(async () => {});
    expect(clientMock.data).not.toHaveBeenCalled();
    expect(captured?.view).toBeNull();
  });

  it("loads shelf.outline for the open book with today's date", async () => {
    render(<Harness current={{ slug: "models", short: "Models" }} />);
    await act(async () => {});
    expect(clientMock.data).toHaveBeenCalledWith({ kind: "shelf.outline", slug: "models", today: TODAY });
    expect(captured?.view).toMatchObject({ slug: "models", head: "Models · 自己读 · 1 / 26 段" });
  });

  it("parks an asked question in draft until the composer takes it", () => {
    render(<Harness current={{ slug: "models", short: "Models" }} />);
    act(() => captured?.ask("讲讲第 2 段「第二段」（pp.6–17）"));
    expect(captured?.draft).toBe("讲讲第 2 段「第二段」（pp.6–17）");
    act(() => captured?.takeDraft());
    expect(captured?.draft).toBeNull();
  });

  it("reads one digest through shelf.digestShow", async () => {
    render(<Harness current={{ slug: "models", short: "Models" }} />);
    await act(async () => {});
    let text: string | null = null;
    await act(async () => {
      text = (await captured?.digest(2)) ?? null;
    });
    expect(clientMock.data).toHaveBeenCalledWith({ kind: "shelf.digestShow", slug: "models", index: 2 });
    expect(text).toBe("这段说模型。");
  });
});
