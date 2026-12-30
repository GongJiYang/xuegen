import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { NoticeItem } from "../contract.js";
import { strings } from "../../core/strings.js";
import { BearNotices } from "./bear-notices.js";
import { StudyRouteContext, type StudyRouteView } from "./study-route.js";

afterEach(cleanup);

function staleNotice(lessonDone: boolean): NoticeItem {
  const run = vi.fn();
  return {
    tone: "info",
    text: "这是 12-16 的「CTM 7 周」会话。",
    action: { label: strings.notice.staleSessionAction, run },
    staleCourse: { slug: "ctm", day: "2026-12-16", lessonDone, subject: "离散数学" },
  };
}

function route(openCanvas: (slug: string) => boolean): StudyRouteView {
  return {
    pending: null,
    consume: vi.fn(),
    study: vi.fn(() => false),
    openCanvas,
    routeOf: vi.fn(),
    labelOf: vi.fn(() => null),
  } as unknown as StudyRouteView;
}

describe("Bear 旧对话提示", () => {
  it("学完或认不出课次时写只留着看，点去画布打开这科画布", async () => {
    const notice = staleNotice(true);
    const openCanvas = vi.fn(() => true);
    render(
      <StudyRouteContext.Provider value={route(openCanvas)}>
        <BearNotices notices={[notice]} onDismissNotice={vi.fn()}>
          <div />
        </BearNotices>
      </StudyRouteContext.Provider>,
    );
    expect(screen.getByText(strings.notice.staleCourseOnly("12-16", "离散数学"))).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: strings.notice.staleCourseAction }));
    expect(openCanvas).toHaveBeenCalledWith("ctm");
    expect(notice.action?.run).not.toHaveBeenCalled();
  });

  it("没学完时写这节还没上完，画布打不开时退回原来的动作", async () => {
    const notice = staleNotice(false);
    const openCanvas = vi.fn(() => false);
    render(
      <StudyRouteContext.Provider value={route(openCanvas)}>
        <BearNotices notices={[notice]} onDismissNotice={vi.fn()}>
          <div />
        </BearNotices>
      </StudyRouteContext.Provider>,
    );
    expect(screen.getByText(strings.notice.staleCourseUnfinished("12-16", "离散数学"))).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: strings.notice.staleCourseAction }));
    expect(openCanvas).toHaveBeenCalledWith("ctm");
    expect(notice.action?.run).toHaveBeenCalledTimes(1);
  });

  it("没有画布字段的提示保持原样", () => {
    const notice: NoticeItem = {
      tone: "info",
      text: strings.notice.staleSession("12-16", "CTM 7 周"),
      action: { label: strings.notice.staleSessionAction, run: vi.fn() },
    };
    render(
      <BearNotices notices={[notice]} onDismissNotice={vi.fn()}>
        <div />
      </BearNotices>,
    );
    expect(screen.getByText(notice.text)).toBeTruthy();
    expect(screen.getByRole("button", { name: strings.notice.staleSessionAction })).toBeTruthy();
  });
});
