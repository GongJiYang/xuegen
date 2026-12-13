import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { RouteShape } from "@shared/route-draft.js";
import type { RouteReviewView } from "../../core/route-import/review-view.js";
import { routeImportStrings as s } from "../../core/route-import/strings.js";
import type { RouteImport } from "../../core/route-import/use-route-import.js";
import { RouteReview } from "./route-review.js";

afterEach(cleanup);

const SHAPE: RouteShape = { cycleWeeks: 7, deepPerWeek: 4, recovery: { every: 2, weeks: 1 } };

function view(overrides: Partial<RouteReviewView> = {}): RouteReviewView {
  return {
    title: s.reviewTitle,
    sub: s.reviewSub("计算机知识体系", "539 行"),
    kept: s.keptLine("C1"),
    items: [
      { key: "cycles", label: s.itemCycles, value: "12 个，每周期主项 2 门 + 导读 2 门", line: s.lineAt("219") },
      { key: "cycleWeeks", label: s.itemCycleWeeks, value: s.weeksValue(7), line: s.lineAt("204") },
      { key: "recovery", label: s.itemRecovery, value: s.recoveryValue(2, 1), line: s.lineAt("204") },
      { key: "deepPerWeek", label: s.itemDeep, value: s.deepValue(4), line: s.lineAt("421") },
      { key: "materials", label: s.itemMaterials, value: s.materialsNone, line: null },
    ],
    diff: [
      s.diffSame("C2 – C12"),
      s.diffAux("C12", "候选系统专项 1、2", "专项主线 C12 时再选"),
      s.diffAdded("C13"),
    ],
    notes: ["周期长度照第 204 行写的"],
    problems: [],
    missed: ["专项主线（第 213 行起）C12 时再选", "第 300 行的表没读出来"],
    canAccept: true,
    shape: SHAPE,
    ...overrides,
  };
}

function api(overrides: Partial<RouteImport> = {}): RouteImport {
  return {
    phase: { step: "review", slug: "computer-v19", view: view() },
    busy: false,
    error: null,
    pick: vi.fn(),
    reread: vi.fn(),
    openDraft: vi.fn(),
    setShape: vi.fn(),
    keep: vi.fn(),
    accept: vi.fn(),
    drop: vi.fn(),
    reset: vi.fn(),
    askText: () => "帮我重新读这份计划",
    ...overrides,
  };
}

function foundColumns(): HTMLDivElement[] {
  const found = document.body.querySelector(".bear-ri-found");
  expect(found).not.toBeNull();
  return Array.from(found!.children) as HTMLDivElement[];
}

describe("RouteReview：核对结构", () => {
  it("列出保留提示、五项、出处；没有出处的项写「—」；左三右二", () => {
    render(<RouteReview api={api()} view={view()} onClose={vi.fn()} />);

    expect(screen.getByText(s.keptLine("C1"))).toBeTruthy();
    expect(document.body.querySelectorAll(".bear-ri-fi").length).toBe(5);
    expect(screen.getByText(s.lineAt("219"))).toBeTruthy();

    const columns = foundColumns();
    expect(columns.length).toBe(2);
    expect(columns[0]!.children.length).toBe(3);
    expect(columns[1]!.children.length).toBe(2);

    const materials = document.body.querySelector('.bear-ri-fi[data-key="materials"]');
    expect(materials).not.toBeNull();
    expect(materials!.querySelector(".bear-ri-src")!.textContent).toBe("—");
  });

  it("改周期长度回车提交新 shape", () => {
    const fake = api();
    render(<RouteReview api={fake} view={view()} onClose={vi.fn()} />);

    const input = screen.getByLabelText(s.itemCycleWeeks) as HTMLInputElement;
    expect(input.value).toBe("7");
    fireEvent.change(input, { target: { value: "8" } });
    fireEvent.keyDown(input, { key: "Enter" });

    expect(fake.setShape).toHaveBeenCalledWith({ ...SHAPE, cycleWeeks: 8 });
  });

  it("改成 0 失焦不提交，输入框回到原值", () => {
    const fake = api();
    render(<RouteReview api={fake} view={view()} onClose={vi.fn()} />);

    const input = screen.getByLabelText(s.itemCycleWeeks) as HTMLInputElement;
    fireEvent.change(input, { target: { value: "0" } });
    fireEvent.blur(input);

    expect(fake.setShape).not.toHaveBeenCalled();
    expect(input.value).toBe("7");
  });

  it("没改就失焦不提交", () => {
    const fake = api();
    render(<RouteReview api={fake} view={view()} onClose={vi.fn()} />);

    fireEvent.blur(screen.getByLabelText(s.itemCycleWeeks));

    expect(fake.setShape).not.toHaveBeenCalled();
  });

  it("恢复周为 null 时没有输入框，显示「不排」", () => {
    const items = view().items.map((item) =>
      item.key === "recovery" ? { ...item, value: s.recoveryNone } : item,
    );
    render(
      <RouteReview
        api={api()}
        view={view({ shape: { ...SHAPE, recovery: null }, items })}
        onClose={vi.fn()}
      />,
    );

    expect(screen.queryAllByLabelText(s.itemRecovery).length).toBe(0);
    expect(screen.getByText(s.recoveryNone)).toBeTruthy();
  });

  it("恢复周有值时两个输入框，改周数提交新 recovery", () => {
    const fake = api();
    render(<RouteReview api={fake} view={view()} onClose={vi.fn()} />);

    const inputs = screen.getAllByLabelText(s.itemRecovery) as HTMLInputElement[];
    expect(inputs.length).toBe(2);
    fireEvent.change(inputs[1]!, { target: { value: "2" } });
    fireEvent.keyDown(inputs[1]!, { key: "Enter" });

    expect(fake.setShape).toHaveBeenCalledWith({ ...SHAPE, recovery: { every: 2, weeks: 2 } });
  });

  it("和现在比：第一行标标题不变色，后两行算变动", () => {
    render(<RouteReview api={api()} view={view()} onClose={vi.fn()} />);

    const rows = Array.from(document.body.querySelectorAll(".bear-ri-diff > div"));
    expect(rows.length).toBe(3);
    expect(rows[0]!.textContent).toContain(s.diffTitle);
    expect(rows[0]!.querySelector("[data-chg]")).toBeNull();
    expect(rows[1]!.querySelector("[data-chg]")).not.toBeNull();
    expect(rows[2]!.querySelector("[data-chg]")).not.toBeNull();
  });

  it("检查有问题时接受按钮变灰，并列出问题", () => {
    const shown = view({ problems: ["C2 和 C3 周期重复"], canAccept: false });
    render(<RouteReview api={api()} view={shown} onClose={vi.fn()} />);

    const accept = screen.getByRole("button", { name: s.acceptFill }) as HTMLButtonElement;
    expect(accept.disabled).toBe(true);
    expect(screen.getByRole("status").textContent).toBe(`${s.problemTitle}C2 和 C3 周期重复`);
  });

  it("可以接受时点了调 accept", async () => {
    const fake = api();
    render(<RouteReview api={fake} view={view()} onClose={vi.fn()} />);

    await userEvent.click(screen.getByRole("button", { name: s.acceptFill }));

    expect(fake.accept).toHaveBeenCalled();
  });

  it("askText 为 null 时没有「重新读」，有则点了调 reread", async () => {
    const none = api({ askText: () => null });
    render(<RouteReview api={none} view={view()} onClose={vi.fn()} />);
    expect(screen.queryByRole("button", { name: s.reread })).toBeNull();

    cleanup();
    const fake = api();
    render(<RouteReview api={fake} view={view()} onClose={vi.fn()} />);
    await userEvent.click(screen.getByRole("button", { name: s.reread }));
    expect(fake.reread).toHaveBeenCalled();
  });

  it("「先存着」调 onClose", async () => {
    const onClose = vi.fn();
    render(<RouteReview api={api()} view={view()} onClose={onClose} />);

    await userEvent.click(screen.getByRole("button", { name: s.keep }));

    expect(onClose).toHaveBeenCalled();
  });

  it("busy 时三个按钮都灰", () => {
    render(<RouteReview api={api({ busy: true })} view={view()} onClose={vi.fn()} />);

    const buttons = screen.getAllByRole("button") as HTMLButtonElement[];
    expect(buttons.length).toBe(3);
    for (const button of buttons) expect(button.disabled).toBe(true);
  });
});
