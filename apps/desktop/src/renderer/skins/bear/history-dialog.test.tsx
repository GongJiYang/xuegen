/**
 * Bear 「改动记录」 dialog (history-1118.html B/C): grouped by day, only the
 * newest change of each course is undoable, 撤销 asks first (「取消」 starts
 * focused), a blocked row explains itself only on hover, and the folds cover
 * minor / manual changes plus the 「更早」 button.
 */

import { afterEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { historyStrings } from "../../core/history/strings.js";
import type { HistoryProps, HistoryRow } from "../../core/history/view.js";
import { HistoryDialog } from "./history-dialog.js";

afterEach(cleanup);

const SHEET = readFileSync(join(process.cwd(), "src/renderer/skins/bear/skin.css"), "utf8");

function row(over: Partial<HistoryRow> = {}): HistoryRow {
  return {
    ids: ["a1b2c3d4"],
    time: "18:46",
    title: "收课 · CTM",
    note: "",
    undoable: false,
    hint: "",
    ...over,
  };
}

const undoable = row({
  ids: ["u1"],
  time: "14:05",
  title: "停用 · CTM",
  note: "这门课先放一放",
  undoable: true,
});
const blocked = row({
  ids: ["b1"],
  time: "10:41",
  title: "收课 · 离散 D5",
  note: "新写 4 张概念页",
  undoable: false,
  hint: historyStrings.later,
});
const undone = row({
  ids: ["d1"],
  time: "09:19",
  title: "改计划 · 离散、CTM",
  note: "4 门一起",
});
const minor = row({ ids: ["m1"], time: "08:00", title: "排课后读 · Epp" });
const manual = [row({ ids: ["h1"], time: "08:10", title: "改个名字" })];
manual.push(row({ ids: ["h2"], time: "08:11", title: "补一条记录" }));

function props(over: Partial<HistoryProps> = {}): HistoryProps {
  return {
    open: true,
    onOpenChange: vi.fn(),
    status: "ready",
    loadError: null,
    days: [
      {
        date: "2026-11-18",
        label: "今天 · 11-18 周三",
        rows: [undoable],
        minor: [],
      },
      {
        date: "2026-11-17",
        label: "昨天 · 11-17 周二",
        rows: [blocked, undone],
        minor: [{ label: "排课后读 3 次", rows: [minor] }],
      },
    ],
    manual,
    long: false,
    canMore: true,
    onMore: vi.fn(),
    pending: null,
    undone: ["d1"],
    errors: {},
    confirmFor: (target) => ({ title: `撤销「${target.title}」？`, body: ["课程页退回到这次之前。"] }),
    onUndo: vi.fn(),
    ...over,
  };
}

describe("HistoryDialog", () => {
  it("shows the title, the caption and each day's heading", () => {
    render(<HistoryDialog history={props()} />);

    expect(screen.getByText(historyStrings.title)).toBeTruthy();
    expect(screen.getByText(historyStrings.caption)).toBeTruthy();
    expect(screen.getByText("今天 · 11-18 周三")).toBeTruthy();
    expect(screen.getByText("昨天 · 11-17 周二")).toBeTruthy();
  });

  it("offers 撤销 only on the undoable row", () => {
    render(<HistoryDialog history={props()} />);

    const buttons = screen.getAllByRole("button", { name: historyStrings.undo });
    expect(buttons).toHaveLength(1);
  });

  it("shows an undone row as the grey 已撤销", () => {
    render(<HistoryDialog history={props()} />);
    expect(screen.getByText(historyStrings.undone)).toBeTruthy();
  });

  it("keeps the hint in the DOM but hidden until the row is hovered", () => {
    document.documentElement.dataset.skin = "bear";
    const style = document.createElement("style");
    style.textContent = SHEET;
    document.head.replaceChildren(style);
    render(<HistoryDialog history={props()} />);

    const hint = document.querySelector<HTMLElement>(".bear-hist-hint");
    expect(hint?.textContent).toBe(historyStrings.later);
    expect(getComputedStyle(hint as HTMLElement).visibility).toBe("hidden");
  });

  it("starts the confirm on 取消 and calls onUndo only after 撤销", async () => {
    const onUndo = vi.fn();
    render(<HistoryDialog history={props({ onUndo })} />);

    await userEvent.click(screen.getByRole("button", { name: historyStrings.undo }));

    expect(await screen.findByText("撤销「停用 · CTM」？")).toBeTruthy();
    expect(screen.getByText("课程页退回到这次之前。")).toBeTruthy();
    const cancel = screen.getByRole("button", { name: historyStrings.cancel });
    expect(document.activeElement).toBe(cancel);

    fireEvent.click(cancel);
    expect(onUndo).not.toHaveBeenCalled();

    await userEvent.click(screen.getByRole("button", { name: historyStrings.undo }));
    await userEvent.click(await screen.findByRole("button", { name: historyStrings.confirm }));
    expect(onUndo).toHaveBeenCalledWith(undoable);
  });

  it("runs onMore from the 更早 button", () => {
    const onMore = vi.fn();
    render(<HistoryDialog history={props({ onMore })} />);

    fireEvent.click(screen.getByRole("button", { name: historyStrings.more }));
    expect(onMore).toHaveBeenCalledTimes(1);
  });

  it("lists minor changes and manual changes in folds", () => {
    render(<HistoryDialog history={props()} />);

    expect(screen.getByText(/排课后读 3 次/)).toBeTruthy();
    expect(screen.getByText(historyStrings.manual(2))).toBeTruthy();
  });

  it("shows the loading and error states", () => {
    const { rerender } = render(<HistoryDialog history={props({ status: "loading" })} />);
    expect(screen.getByText(historyStrings.loading)).toBeTruthy();

    rerender(<HistoryDialog history={props({ status: "error", loadError: "读不到改动记录：坏了" })} />);
    expect(screen.getByText("读不到改动记录：坏了")).toBeTruthy();
  });
});
