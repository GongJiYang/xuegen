import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createEdgeFocus } from "./edge-focus.js";

describe("createEdgeFocus", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("悬停满 150ms 才进入", () => {
    const changes: Array<string | null> = [];
    const focus = createEdgeFocus({
      enterMs: 150,
      leaveMs: 120,
      isBusy: () => false,
      onChange: (id) => changes.push(id),
    });
    focus.over("a");
    vi.advanceTimersByTime(149);
    expect(changes).toEqual([]);
    vi.advanceTimersByTime(1);
    expect(changes).toEqual(["a"]);
  });

  it("短暂划过不触发", () => {
    const changes: Array<string | null> = [];
    const focus = createEdgeFocus({
      enterMs: 150,
      leaveMs: 120,
      isBusy: () => false,
      onChange: (id) => changes.push(id),
    });
    focus.over("a");
    vi.advanceTimersByTime(100);
    focus.out();
    vi.advanceTimersByTime(500);
    expect(changes).toEqual([]);
  });

  it("离开后 120ms 内回来不恢复", () => {
    const changes: Array<string | null> = [];
    const focus = createEdgeFocus({
      enterMs: 150,
      leaveMs: 120,
      isBusy: () => false,
      onChange: (id) => changes.push(id),
    });
    focus.over("a");
    vi.advanceTimersByTime(150);
    focus.out();
    vi.advanceTimersByTime(100);
    focus.over("a");
    vi.advanceTimersByTime(500);
    expect(changes).toEqual(["a"]);
    focus.out();
    vi.advanceTimersByTime(120);
    expect(changes).toEqual(["a", null]);
  });

  it("直接换线等新的满 150ms，中间不恢复", () => {
    const changes: Array<string | null> = [];
    const focus = createEdgeFocus({
      enterMs: 150,
      leaveMs: 120,
      isBusy: () => false,
      onChange: (id) => changes.push(id),
    });
    focus.over("a");
    vi.advanceTimersByTime(150);
    focus.over("b");
    vi.advanceTimersByTime(149);
    expect(changes).toEqual(["a"]);
    vi.advanceTimersByTime(1);
    expect(changes).toEqual(["a", "b"]);
  });

  it("忙时顺延 150ms", () => {
    let busy = true;
    const changes: Array<string | null> = [];
    const focus = createEdgeFocus({
      enterMs: 150,
      leaveMs: 120,
      isBusy: () => busy,
      onChange: (id) => changes.push(id),
    });
    focus.over("a");
    vi.advanceTimersByTime(150);
    expect(changes).toEqual([]);
    vi.advanceTimersByTime(150);
    expect(changes).toEqual([]);
    busy = false;
    vi.advanceTimersByTime(150);
    expect(changes).toEqual(["a"]);
  });

  it("cancel 立刻清掉并取消计时", () => {
    const changes: Array<string | null> = [];
    const focus = createEdgeFocus({
      enterMs: 150,
      leaveMs: 120,
      isBusy: () => false,
      onChange: (id) => changes.push(id),
    });
    focus.over("a");
    vi.advanceTimersByTime(150);
    focus.cancel();
    expect(changes).toEqual(["a", null]);
    focus.over("b");
    focus.cancel();
    vi.advanceTimersByTime(500);
    expect(changes).toEqual(["a", null]);
  });

  it("当前 id 没变不重复回调", () => {
    const changes: Array<string | null> = [];
    const focus = createEdgeFocus({
      enterMs: 150,
      leaveMs: 120,
      isBusy: () => false,
      onChange: (id) => changes.push(id),
    });
    focus.over("a");
    vi.advanceTimersByTime(150);
    focus.over("a");
    focus.out();
    focus.over("a");
    vi.advanceTimersByTime(500);
    focus.out();
    vi.advanceTimersByTime(120);
    focus.out();
    vi.advanceTimersByTime(120);
    expect(changes).toEqual(["a", null]);
  });

  it("dispose 后不再回调", () => {
    const changes: Array<string | null> = [];
    const focus = createEdgeFocus({
      enterMs: 150,
      leaveMs: 120,
      isBusy: () => false,
      onChange: (id) => changes.push(id),
    });
    focus.over("a");
    focus.dispose();
    vi.advanceTimersByTime(500);
    focus.over("b");
    focus.out();
    vi.advanceTimersByTime(500);
    expect(changes).toEqual([]);
  });
});
