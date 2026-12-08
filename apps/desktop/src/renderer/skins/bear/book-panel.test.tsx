import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { BookPanel } from "./book-panel.js";
import { Thread } from "./slots.js";
import type { BookPanelView } from "../../core/shelf-book/book-view.js";
import { bookPanelStrings } from "../../core/shelf-book/panel-strings.js";

afterEach(() => {
  cleanup();
  window.localStorage.clear();
});

function view(): BookPanelView {
  return {
    slug: "models",
    short: "Models",
    head: "Models · 自己读 · 1 / 26 段",
    groups: [
      {
        title: null,
        rows: [
          {
            key: "1",
            label: "1",
            title: "开头",
            pages: "p.1",
            state: "read",
            digest: true,
            ask: "讲讲第 1 段「开头」（p.1）",
          },
          {
            key: "2",
            label: "2",
            title: "今天这段",
            pages: "pp.6–17",
            state: "today",
            digest: false,
            ask: "讲讲第 2 段「今天这段」（pp.6–17）",
          },
        ],
      },
    ],
    digests: [{ index: 1, heading: "第 1 段" }],
  };
}

describe("BookPanel", () => {
  it("opens on 分段 and lists the book's rows", () => {
    render(<BookPanel view={view()} />);
    expect(screen.getByText("Models · 自己读 · 1 / 26 段")).toBeTruthy();
    expect(screen.getByRole("tab", { name: "分段" }).getAttribute("aria-selected")).toBe("true");
    expect(screen.getByText("今天这段")).toBeTruthy();
  });

  it("marks today's row and asks about a row when clicked", async () => {
    const onAsk = vi.fn();
    render(<BookPanel view={view()} onAsk={onAsk} />);
    const today = document.querySelector('.bear-book-row[data-state="today"]');
    expect(today).not.toBeNull();
    await userEvent.click(screen.getByText("今天这段"));
    expect(onAsk).toHaveBeenCalledWith("讲讲第 2 段「今天这段」（pp.6–17）");
  });

  it("loads a digest when its row is opened", async () => {
    const onDigest = vi.fn(() => Promise.resolve("这段说模型。"));
    render(<BookPanel view={view()} onDigest={onDigest} />);
    await userEvent.click(screen.getByRole("tab", { name: "要点 1" }));
    await userEvent.click(screen.getByText("第 1 段"));
    expect(onDigest).toHaveBeenCalledWith(1);
    expect(await screen.findByText("这段说模型。")).toBeTruthy();
  });

  it("shows the loading message while the outline loads", () => {
    render(<BookPanel view="loading" />);
    expect(screen.getByText(bookPanelStrings.loading)).toBeTruthy();
  });
});

describe("Thread — book panel wiring", () => {
  function thread(book: BookPanelView | "loading" | "failed" | null): ReturnType<typeof render> {
    return render(
      <Thread
        termReader={null}
        header={null}
        older={null}
        messages={[]}
        thinking={false}
        noModels={false}
        modelsReason={null}
        intro={null}
        systemNotes={[]}
        activity={null}
        pin={null}
        book={book}
        renderMessage={() => null}
      />,
    );
  }

  it("draws the book panel instead of 今日要点 / 检查理解", () => {
    const { container } = thread(view());
    expect(container.querySelector(".bear-book")).not.toBeNull();
    expect(container.querySelector(".bear-thread-wrap.has-study")).not.toBeNull();
    expect(screen.queryByRole("tab", { name: "今日要点" })).toBeNull();
    expect(screen.queryByRole("tab", { name: /检查理解/ })).toBeNull();
  });

  it("keeps the study panel when the session is not a book", () => {
    const { container } = thread(null);
    expect(container.querySelector(".bear-book")).toBeNull();
  });
});
