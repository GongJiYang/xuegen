/**
 * Bear 「⋯」 menu's 「改动记录…」 entry: shown only when the Shell has a
 * `history` view model (the 总控 session), and it opens the dialog.
 */

import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { historyStrings } from "../../core/history/strings.js";
import type { HistoryProps } from "../../core/history/view.js";
import { MoreMenu } from "./menu.js";

afterEach(cleanup);

if (typeof Element.prototype.animate !== "function") {
  Element.prototype.animate = vi.fn(() => ({
    cancel: vi.fn(),
    finish: vi.fn(),
    play: vi.fn(),
    pause: vi.fn(),
    finished: Promise.resolve(),
  })) as unknown as Element["animate"];
  Element.prototype.getAnimations = vi.fn(() => []) as unknown as Element["getAnimations"];
}

function history(over: Partial<HistoryProps> = {}): HistoryProps {
  return {
    open: false,
    onOpenChange: vi.fn(),
    status: "ready",
    loadError: null,
    days: [],
    manual: [],
    long: false,
    canMore: false,
    onMore: vi.fn(),
    pending: null,
    undone: [],
    errors: {},
    confirmFor: () => ({ title: "", body: [] }),
    onUndo: vi.fn(),
    ...over,
  };
}

function baseProps(over: Partial<Parameters<typeof MoreMenu>[0]> = {}): Parameters<typeof MoreMenu>[0] {
  return {
    skins: [{ id: "bear", name: "Bear" }],
    activeSkin: "bear",
    onSelectSkin: vi.fn(),
    bodyFont: "hei",
    onBodyFont: vi.fn(),
    bodyScale: 1,
    onBodyScale: vi.fn(),
    models: [],
    currentModel: null,
    onSelectModel: vi.fn(),
    thinkingLevel: null,
    thinkingLevels: [],
    onSelectThinking: vi.fn(),
    onNewSession: vi.fn(),
    onOpenSessions: vi.fn(),
    focusMode: false,
    onToggleFocus: vi.fn(),
    ...over,
  };
}

async function openMenu(): Promise<void> {
  await userEvent.click(screen.getByRole("button", { name: "⋯" }));
  await screen.findByRole("menuitem", { name: new RegExp("会话列表") });
}

describe("MoreMenu 改动记录", () => {
  it("opens the history dialog from the 会话列表 sibling", async () => {
    const onOpenChange = vi.fn();
    render(<MoreMenu {...baseProps({ history: history({ onOpenChange }) })} />);

    await openMenu();
    await userEvent.click(screen.getByRole("menuitem", { name: historyStrings.menuItem }));

    expect(onOpenChange).toHaveBeenCalledWith(true);
  });

  it("omits the item when there is no history view model", async () => {
    render(<MoreMenu {...baseProps()} />);

    await openMenu();
    expect(screen.queryByRole("menuitem", { name: historyStrings.menuItem })).toBeNull();
  });
});
