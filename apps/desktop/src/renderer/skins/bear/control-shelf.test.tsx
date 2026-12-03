/**
 * Bear 书房块的「加一本书」小框（设计稿 shelf-pacing-1130 ②）：只填三样——
 * 书（书名或 PDF 路径）、读法、目标日期——点「让学根排一下」交给总控排草稿。
 *
 * 这里只验小框本身：开、关、校验、PDF 路径变成建议文件名、导读写进要
 * 总控照做的那段话。草稿卡另在 `draft-card.test.tsx`。
 */

import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { strings } from "../../core/strings.js";
import { shelfDraftStrings } from "../../core/shelf-draft/strings.js";
import type { ShelfRow } from "../../core/board/panel.js";
import { AddBook, ShelfList } from "./control-shelf.js";

afterEach(cleanup);

const f = shelfDraftStrings.form;

function open(): { onAsk: ReturnType<typeof vi.fn> } {
  const onAsk = vi.fn();
  render(<AddBook onAsk={onAsk} />);
  return { onAsk };
}

describe("Bear 加一本书：三样", () => {
  it("opens a dialog named 加一本书 with 书 / 读法 / 目标日期", async () => {
    open();
    await userEvent.click(screen.getByRole("button", { name: strings.panel.shelfAdd }));
    const dialog = screen.getByRole("dialog", { name: f.title });
    expect(dialog.textContent).toContain(f.book);
    expect(dialog.textContent).toContain(f.mode);
    expect(dialog.textContent).toContain(f.target);
    expect(dialog.textContent).toContain(f.modeHint);
  });

  it("sends a PDF path's file name as the slug and 导读 as slot: guided", async () => {
    const { onAsk } = open();
    await userEvent.click(screen.getByRole("button", { name: strings.panel.shelfAdd }));
    await userEvent.type(screen.getByLabelText(f.book), "~/Downloads/the-mom-test.pdf");
    await userEvent.click(screen.getByRole("button", { name: f.modes.guide }));
    await userEvent.click(screen.getByRole("button", { name: f.send }));
    expect(onAsk).toHaveBeenCalledTimes(1);
    const text = String(onAsk.mock.calls[0]?.[0] ?? "");
    expect(text).toContain("the-mom-test");
    expect(text).toContain("slot: guided");
  });

  it("asks for a title before sending anything", async () => {
    const { onAsk } = open();
    await userEvent.click(screen.getByRole("button", { name: strings.panel.shelfAdd }));
    await userEvent.click(screen.getByRole("button", { name: f.send }));
    expect(screen.getByRole("alert").textContent).toBe(strings.panel.addTitleMissing);
    expect(onAsk).not.toHaveBeenCalled();
  });

  it("Escape closes the form again", async () => {
    open();
    await userEvent.click(screen.getByRole("button", { name: strings.panel.shelfAdd }));
    await userEvent.type(screen.getByLabelText(f.book), "The Mom Test{Escape}");
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.getByRole("button", { name: strings.panel.shelfAdd })).toBeTruthy();
  });
});

describe("Bear 改读法：就地展开的三选一（设计稿 ⑤）", () => {
  const EPP_ROW: ShelfRow = {
    kind: "book",
    slug: "epp",
    short: "Epp",
    title: "Discrete Mathematics",
    mode: "self",
    done: 3,
    total: 81,
    unit: "段",
    meta: "每天约 10 页",
    warn: false,
    status: "reading",
    target: null,
    readMode: "self",
    cards: "off",
    progress: "3 / 81 段",
  };
  const m = shelfDraftStrings.mode;

  function openMenu(row: ShelfRow = EPP_ROW): { onAsk: ReturnType<typeof vi.fn> } {
    const onAsk = vi.fn();
    render(<ShelfList rows={[row]} onAsk={onAsk} />);
    return { onAsk };
  }

  it("点「改读法」出三选一，自读那本默认选中自读", async () => {
    openMenu();
    await userEvent.click(screen.getByRole("button", { name: strings.panel.bookMode }));
    const group = screen.getByRole("radiogroup", { name: m.title });
    expect(group).toBeTruthy();
    const radios = screen.getAllByRole("radio");
    expect(radios).toHaveLength(3);
    expect(m.options.self.title).toBe("自读");
    expect((screen.getByRole("radio", { name: new RegExp(m.options.self.title) }) as HTMLElement).dataset.state).toBe(
      "checked",
    );
  });

  it("导读书默认选中导读", async () => {
    openMenu({ ...EPP_ROW, slug: "ctm", short: "CTM", mode: "guide" });
    await userEvent.click(screen.getByRole("button", { name: strings.panel.bookMode }));
    expect((screen.getByRole("radio", { name: new RegExp(m.options.guide.title) }) as HTMLElement).dataset.state).toBe(
      "checked",
    );
  });

  it("选导读再点「好」：交给总控的话含 slot: guided，选单收起", async () => {
    const { onAsk } = openMenu();
    await userEvent.click(screen.getByRole("button", { name: strings.panel.bookMode }));
    await userEvent.click(screen.getByRole("radio", { name: new RegExp(m.options.guide.title) }));
    await userEvent.click(screen.getByRole("button", { name: m.ok }));
    expect(onAsk).toHaveBeenCalledTimes(1);
    const text = String(onAsk.mock.calls[0]?.[0] ?? "");
    expect(text).toContain("slot: guided");
    expect(screen.queryByRole("radiogroup")).toBeNull();
    expect(screen.getByRole("button", { name: strings.panel.bookMode })).toBeTruthy();
  });

  it("点「取消」不发话，选单收起", async () => {
    const { onAsk } = openMenu();
    await userEvent.click(screen.getByRole("button", { name: strings.panel.bookMode }));
    await userEvent.click(screen.getByRole("button", { name: m.cancel }));
    expect(onAsk).not.toHaveBeenCalled();
    expect(screen.queryByRole("radiogroup")).toBeNull();
  });
});
