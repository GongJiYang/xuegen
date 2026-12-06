import { describe, expect, it, vi } from "vitest";
import { renderHook } from "@testing-library/react";
import { useFollowSession } from "./use-follow-session.js";
import type { NavPage } from "./use-nav-page.js";

function setup(todayActive: boolean, page: NavPage) {
  const setPage = vi.fn();
  const view = renderHook(
    ({ active, current }: { active: boolean; current: NavPage }) => useFollowSession(active, current, setPage),
    { initialProps: { active: todayActive, current: page } },
  );
  return { setPage, view };
}

describe("useFollowSession", () => {
  it("在科目页时总控不再是当前会话，回到会话页", () => {
    const { setPage, view } = setup(true, "subject");
    expect(setPage).not.toHaveBeenCalled();
    view.rerender({ active: false, current: "subject" });
    expect(setPage).toHaveBeenCalledTimes(1);
    expect(setPage).toHaveBeenCalledWith("session");
  });

  it("已经在会话页时不再调用", () => {
    const { setPage, view } = setup(true, "session");
    view.rerender({ active: false, current: "session" });
    expect(setPage).not.toHaveBeenCalled();
  });

  it("总控由不是当前会话变为当前会话（进页）时不调用", () => {
    const { setPage, view } = setup(false, "shelf");
    view.rerender({ active: true, current: "shelf" });
    expect(setPage).not.toHaveBeenCalled();
  });

  it("总控一直不是当前会话时不调用", () => {
    const { setPage, view } = setup(false, "planbook");
    view.rerender({ active: false, current: "planbook" });
    expect(setPage).not.toHaveBeenCalled();
  });
});
