import { afterEach, describe, expect, it, vi } from "vitest";
import { readBearCss } from "./read-bear-css.js";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { SessionTrashEntry } from "@shared/session-trash.js";
import type { TrashView } from "../../core/nav/use-trash.js";
import { trashStrings } from "../../core/nav/trash-strings.js";
import { TrashPage } from "./trash-page.js";

const entry: SessionTrashEntry = {
  file: "/home/sessions/--vault--/.trash/2026-12-13T09-00-00.jsonl",
  title: "从全称肯定前件式到反证法",
  trashedAt: "2026-12-14T10:00:00.000Z",
  daysLeft: 29,
};

function trash(overrides: Partial<TrashView> = {}): TrashView {
  return {
    status: "ready",
    entries: [entry],
    error: null,
    restoring: null,
    errors: {},
    restore: vi.fn().mockResolvedValue(true),
    reload: vi.fn(),
    ...overrides,
  };
}

afterEach(cleanup);

const CSS = readBearCss();

function cssRule(selector: string): string {
  const head = `${selector} {`;
  const start = CSS.indexOf(head);
  expect(start, `no rule for ${head}`).toBeGreaterThan(-1);
  const bodyStart = start + head.length;
  const end = CSS.indexOf("}", bodyStart);
  expect(end, `rule ${head} has no closing brace`).toBeGreaterThan(-1);
  return CSS.slice(bodyStart, end);
}

function decl(body: string, property: string): string | null {
  const match = body.match(new RegExp(`${property}:\\s*([^;]+);`));
  return match?.[1]?.trim() ?? null;
}

describe("TrashPage", () => {
  it("shows the title, the 30-day note and each session", () => {
    render(<TrashPage trash={trash()} />);

    expect(screen.getByText(trashStrings.title)).toBeTruthy();
    expect(screen.getByText(trashStrings.intro)).toBeTruthy();
    expect(screen.getByText(entry.title)).toBeTruthy();
    expect(screen.getByText(trashStrings.daysLeft(29))).toBeTruthy();
  });

  it("restores a session and tells the shell to reload the list", async () => {
    const view = trash();
    const onRestored = vi.fn();
    render(<TrashPage trash={view} onRestored={onRestored} />);

    await userEvent.click(screen.getByRole("button", { name: trashStrings.restore }));

    expect(view.restore).toHaveBeenCalledWith(entry.file);
    await waitFor(() => expect(onRestored).toHaveBeenCalledTimes(1));
  });

  it("does not reload when restoring fails", async () => {
    const view = trash({ restore: vi.fn().mockResolvedValue(false) });
    const onRestored = vi.fn();
    render(<TrashPage trash={view} onRestored={onRestored} />);

    await userEvent.click(screen.getByRole("button", { name: trashStrings.restore }));

    await waitFor(() => expect(view.restore).toHaveBeenCalledTimes(1));
    expect(onRestored).not.toHaveBeenCalled();
  });

  it("shows the empty state", () => {
    render(<TrashPage trash={trash({ entries: [] })} />);

    expect(screen.getByText(trashStrings.empty)).toBeTruthy();
    expect(screen.queryByRole("button", { name: trashStrings.restore })).toBeNull();
  });

  it("shows a row's restore error", () => {
    render(<TrashPage trash={trash({ errors: { [entry.file]: "这个文件不在回收站里。" } })} />);

    expect(screen.getByText("这个文件不在回收站里。")).toBeTruthy();
  });

  it("shows the load error", () => {
    render(<TrashPage trash={trash({ status: "error", entries: [], error: "读不到" })} />);

    expect(screen.getByText(trashStrings.loadFailed("读不到"))).toBeTruthy();
  });

  it("disables the button of the row being restored", () => {
    render(<TrashPage trash={trash({ restoring: entry.file })} />);

    expect((screen.getByRole("button", { name: trashStrings.restore }) as HTMLButtonElement).disabled).toBe(true);
  });
});

describe("TrashPage 左缘对齐 (#175 r1)", () => {
  it("根节点带页面专用类，样式只落在回收站页", () => {
    const { container } = render(<TrashPage trash={trash()} />);
    expect(container.firstElementChild?.classList.contains("bear-sp")).toBe(true);
    expect(container.firstElementChild?.classList.contains("bear-trash")).toBe(true);
  });

  it("空态和列表的左缘与标题文字的 12px 相同", () => {
    for (const selector of [
      '[data-skin="bear"] .bear-trash .bear-sp-inner > .bear-sp-sub',
      '[data-skin="bear"] .bear-trash .bear-sp-sessions',
    ]) {
      expect(decl(cssRule(selector), "margin-left"), selector).toBe("12px");
    }
  });

  it("不改科目页在用的公共规则", () => {
    expect(decl(cssRule("[data-skin=\"bear\"] .bear-sp-head"), "padding")).toBe("0 12px 12px");
    expect(decl(cssRule("[data-skin=\"bear\"] .bear-sp-sessions"), "padding")).toBe("0");
  });

  it("回收站两组之间留出 --sp-6，组标题比页标题小一级", () => {
    const group = '[data-skin="bear"] .bear-trash-group + .bear-trash-group';
    expect(decl(cssRule(group), "margin-top")).toBe("var(--sp-6)");
    const head = '[data-skin="bear"] .bear-trash .bear-trash-group-head';
    expect(decl(cssRule(`${head} b`), "font-size")).toBe("var(--fs-3)");
  });
});
