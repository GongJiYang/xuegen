import { renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { ArticleState } from "../lesson-article/use-article.js";
import { paneKey } from "../lesson-article/stack.js";
import { useTermToStack, type TermClick } from "./use-term-to-stack.js";

function articleOf(open: ArticleState["stack"]["open"]): ArticleState {
  return {
    view: null,
    layout: { opening: [], notes: [], failure: null, ending: null },
    writing: false,
    checks: {
      get: (n, question) => ({
        n,
        question,
        draft: "",
        answer: null,
        status: "idle",
        feedback: null,
        hints: [],
        hinting: false,
        reported: false,
      }),
      setDraft: vi.fn(),
      submit: vi.fn(),
      hint: vi.fn(),
      skip: vi.fn(),
      takeReport: vi.fn(() => null),
    },
    asks: { notesOf: () => [], ask: vi.fn(), busy: () => false },
    reviews: {
      stateOf: () => ({ status: "none" }),
      dismissed: () => false,
      dismiss: vi.fn(),
      fix: vi.fn(),
      fixedCount: () => 0,
    },
    stack: { panes: [], open, close: vi.fn(), closeAll: vi.fn(), activeLinks: new Set() },
    readAt: new Map(),
    next: vi.fn(),
    show: vi.fn(),
    focusN: null,
    focus: vi.fn(),
  };
}

describe("useTermToStack", () => {
  it("点术语时按所在叠放列下标打开叠放列，卸载后清空", () => {
    const open = vi.fn();
    const ref: { current: TermClick | null } = { current: null };
    const target = document.createElement("span");
    const host = document.createElement("div");
    host.className = "bear-article-stack";
    const first = document.createElement("div");
    first.className = "bear-article-pane";
    const second = document.createElement("div");
    second.className = "bear-article-pane";
    first.append(target);
    host.append(first, second);
    const { unmount } = renderHook(() => useTermToStack(articleOf(open), ref));
    expect(ref.current).not.toBeNull();
    const handled = ref.current?.("极限", "数学", target);
    expect(handled).toBe(true);
    expect(open).toHaveBeenCalledWith({ kind: "term", term: "极限", subject: "数学" }, 0, `0:${paneKey({ kind: "term", term: "极限", subject: "数学" })}`);
    unmount();
    expect(ref.current).toBeNull();
  });

  it("没有叠放列宿主时下标为 -1", () => {
    const open = vi.fn();
    const ref: { current: TermClick | null } = { current: null };
    const target = document.createElement("span");
    renderHook(() => useTermToStack(articleOf(open), ref));
    ref.current?.("极限", null, target);
    expect(open).toHaveBeenCalledWith({ kind: "term", term: "极限", subject: null }, -1, expect.any(String));
  });
});
