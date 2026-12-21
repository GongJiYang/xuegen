// 每日必做页：条目改名 / 星期 / 添加 / 删除 / 排序，以及最近 7 天只读表。
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { RoutineState } from "@shared/routine.js";
import { RoutinePage } from "./routine-page.js";
import { routineStrings } from "../../core/board/routine-strings.js";

afterEach(cleanup);

function state(overrides: Partial<RoutineState> = {}): RoutineState {
  return {
    date: "2026-12-05",
    due: ["背单词 30 个", "锻炼 20 分钟", "LeetCode 一道"],
    done: ["背单词 30 个"],
    items: [
      { name: "背单词 30 个", days: [1, 2, 3, 4, 5, 6, 7] },
      { name: "锻炼 20 分钟", days: [1, 3, 5] },
      { name: "LeetCode 一道", days: [1, 2, 3, 4, 5, 6] },
    ],
    week: [
      { date: "2026-11-29", due: ["背单词 30 个"], done: ["背单词 30 个"] },
      { date: "2026-11-30", due: ["背单词 30 个"], done: [] },
      { date: "2026-12-01", due: [], done: [] },
      { date: "2026-12-02", due: [], done: [] },
      { date: "2026-12-03", due: [], done: [] },
      { date: "2026-12-04", due: [], done: [] },
      { date: "2026-12-05", due: ["背单词 30 个"], done: [] },
    ],
    ...overrides,
  };
}

function row(name: string): HTMLElement {
  const found = screen.getByRole("button", { name }).closest("li");
  if (!(found instanceof HTMLElement)) throw new Error(`no row for ${name}`);
  return found;
}

describe("RoutinePage", () => {
  it("三条条目渲染三行，星期圆点的 aria-pressed 跟着条目", () => {
    const { container } = render(<RoutinePage routine={state()} onEdit={vi.fn()} />);
    expect(container.querySelectorAll(".bear-rt-item")).toHaveLength(3);
    const second = within(row("锻炼 20 分钟"));
    expect(second.getByRole("button", { name: "一" }).getAttribute("aria-pressed")).toBe("true");
    expect(second.getByRole("button", { name: "二" }).getAttribute("aria-pressed")).toBe("false");
    expect(second.getByRole("button", { name: "三" }).getAttribute("aria-pressed")).toBe("true");
    expect(second.getByRole("button", { name: "日" }).getAttribute("aria-pressed")).toBe("false");
  });

  it("点名字改名，回车保存", async () => {
    const onEdit = vi.fn();
    render(<RoutinePage routine={state()} onEdit={onEdit} />);
    const item = row("背单词 30 个");
    await userEvent.click(within(item).getByRole("button", { name: "背单词 30 个" }));
    const input = within(item).getByRole("textbox");
    await userEvent.clear(input);
    await userEvent.type(input, "背单词 40 个{Enter}");
    expect(onEdit).toHaveBeenCalledWith("rename", "背单词 30 个", { to: "背单词 40 个" });
  });

  it("改名按 Esc 不写", async () => {
    const onEdit = vi.fn();
    render(<RoutinePage routine={state()} onEdit={onEdit} />);
    const item = row("背单词 30 个");
    await userEvent.click(within(item).getByRole("button", { name: "背单词 30 个" }));
    await userEvent.type(within(item).getByRole("textbox"), "改了{Escape}");
    expect(onEdit).not.toHaveBeenCalled();
  });

  it("点「三」把星期三从条目里去掉", async () => {
    const onEdit = vi.fn();
    render(<RoutinePage routine={state()} onEdit={onEdit} />);
    await userEvent.click(within(row("背单词 30 个")).getByRole("button", { name: "三" }));
    expect(onEdit).toHaveBeenCalledWith("days", "背单词 30 个", { days: [1, 2, 4, 5, 6, 7] });
  });

  it("只剩一天时那天的按钮不能点掉", () => {
    render(
      <RoutinePage
        routine={state({ items: [{ name: "背单词 30 个", days: [3] }] })}
        onEdit={vi.fn()}
      />,
    );
    const only = within(row("背单词 30 个"));
    expect(only.getByRole("button", { name: "三" }).hasAttribute("disabled")).toBe(true);
    expect(only.getByRole("button", { name: "一" }).hasAttribute("disabled")).toBe(false);
  });

  it("删除要确认，取消不删", async () => {
    const onEdit = vi.fn();
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
    render(<RoutinePage routine={state()} onEdit={onEdit} />);
    await userEvent.click(within(row("锻炼 20 分钟")).getByRole("button", { name: "删除" }));
    expect(confirm).toHaveBeenCalledTimes(1);
    expect(onEdit).not.toHaveBeenCalled();
  });

  it("删除确认后调 remove", async () => {
    const onEdit = vi.fn();
    vi.spyOn(window, "confirm").mockReturnValue(true);
    render(<RoutinePage routine={state()} onEdit={onEdit} />);
    await userEvent.click(within(row("锻炼 20 分钟")).getByRole("button", { name: "删除" }));
    expect(onEdit).toHaveBeenCalledWith("remove", "锻炼 20 分钟");
  });

  it("添加空名不发，正常名发 add 且七天全开", async () => {
    const onEdit = vi.fn();
    render(<RoutinePage routine={state()} onEdit={onEdit} />);
    await userEvent.click(screen.getByRole("button", { name: "添加" }));
    expect(onEdit).not.toHaveBeenCalled();
    await userEvent.type(screen.getByPlaceholderText("加一条，例如「读英文 10 分钟」"), "读英文 10 分钟");
    await userEvent.click(screen.getByRole("button", { name: "添加" }));
    expect(onEdit).toHaveBeenCalledWith("add", "读英文 10 分钟", { days: [1, 2, 3, 4, 5, 6, 7] });
  });

  it("同名时提示，不调 add", async () => {
    const onEdit = vi.fn();
    render(<RoutinePage routine={state()} onEdit={onEdit} />);
    await userEvent.type(screen.getByPlaceholderText("加一条，例如「读英文 10 分钟」"), "锻炼 20 分钟");
    await userEvent.click(screen.getByRole("button", { name: "添加" }));
    expect(onEdit).not.toHaveBeenCalled();
    expect(screen.getByText("已经有同名的一条了")).toBeTruthy();
  });

  it("Alt+↓ 把条目往下挪一位", async () => {
    const onEdit = vi.fn();
    render(<RoutinePage routine={state()} onEdit={onEdit} />);
    const item = row("背单词 30 个");
    await userEvent.click(within(item).getByRole("button", { name: "背单词 30 个" }));
    await userEvent.type(within(item).getByRole("textbox"), "{Escape}");
    item.focus();
    await userEvent.keyboard("{Alt>}{ArrowDown}{/Alt}");
    expect(onEdit).toHaveBeenCalledWith("move", "背单词 30 个", { index: 1 });
  });

  it("没有条目时只有标题、添加框和空状态，不画最近 7 天", () => {
    const { container } = render(
      <RoutinePage routine={state({ items: [], due: [], done: [], week: [] })} onEdit={vi.fn()} />,
    );
    expect(container.querySelectorAll(".bear-rt-item")).toHaveLength(0);
    expect(container.querySelector(".bear-rt-week")).toBeNull();
    expect(screen.getByText("写下每天要做的小事，例如背单词、锻炼。")).toBeTruthy();
    expect(screen.getByRole("button", { name: "添加" })).toBeTruthy();
  });

  it("最近 7 天格子按 week 数据给 is-done / is-miss / is-off", () => {
    const { container } = render(<RoutinePage routine={state()} onEdit={vi.fn()} />);
    const cells = [...container.querySelectorAll(".bear-rt-cell")].slice(0, 7);
    expect(cells.map((cell) => cell.className)).toEqual([
      "bear-rt-cell is-done",
      "bear-rt-cell is-miss",
      "bear-rt-cell is-off",
      "bear-rt-cell is-off",
      "bear-rt-cell is-off",
      "bear-rt-cell is-off",
      "bear-rt-cell is-miss",
    ]);
    expect(cells[0]?.getAttribute("title")).toBe("11-29 · 做了");
    expect(cells[1]?.getAttribute("title")).toBe("11-30 · 没做");
    expect(cells[2]?.getAttribute("title")).toBe("12-01 · 不用做");
  });

  it("添加框是 .bear-rt-add 里的 input，按钮和书房一样是 bear-btn-primary（#329 返修）", () => {
    const { container } = render(<RoutinePage routine={state()} onEdit={vi.fn()} />);
    const form = container.querySelector("form.bear-rt-add");
    if (form === null) throw new Error("没有 .bear-rt-add");
    const input = form.querySelector("input");
    expect(input?.getAttribute("placeholder")).toBe(routineStrings.addPlaceholder);
    expect(form.querySelector("button")?.className).toBe("bear-btn bear-btn-primary");
    // 页面不再自己写一遍标题和说明：标题 / caption 由外层 Block 给。
    expect(container.querySelector("h2")).toBeNull();
    expect(container.querySelector(".bear-rt-sub")?.textContent).not.toBe(routineStrings.pageSub);
  });

  it("每行的星期圆点在 .bear-rt-days 里，删除是独立一个按钮", () => {
    const { container } = render(<RoutinePage routine={state()} onEdit={vi.fn()} />);
    for (const item of container.querySelectorAll(".bear-rt-item")) {
      expect(item.querySelectorAll(".bear-rt-days .bear-rt-day")).toHaveLength(7);
      expect(item.querySelector(".bear-rt-name")?.nextElementSibling?.className).toBe("bear-rt-days");
      expect(item.lastElementChild?.className).toContain("bear-rt-del");
    }
  });

  it("加载中显示占位文字", () => {
    render(<RoutinePage routine={null} onEdit={vi.fn()} />);
    expect(screen.getByText("正在读…")).toBeTruthy();
  });
});
