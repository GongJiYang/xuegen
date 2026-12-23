import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { MaterialChoice } from "@shared/material.js";
import { canvasStrings } from "../../core/canvas/strings.js";

const clientMock = vi.hoisted(() => ({ data: vi.fn() }));
vi.mock("../../core/client.js", () => ({ data: clientMock.data }));

import { ShelfPickerDialog, UrlDialog } from "./material-dialogs.js";

const CHOICES: MaterialChoice[] = [
  { kind: "book", title: "Book A", subtitle: "math · 有文件", source: { shelf: "book-a" } },
  { kind: "book", title: "Missing Book", subtitle: "math · 文件不在", source: { shelf: "missing" }, missing: true },
  { kind: "paper", title: "Paper A", subtitle: "Someone · 2024", source: { file: "raw/papers/a.pdf" } },
  { kind: "file", title: "Unreg", subtitle: "raw/articles/unreg.md", source: { file: "raw/articles/unreg.md" } },
];

beforeEach(() => {
  clientMock.data.mockReset();
});

afterEach(cleanup);

describe("ShelfPickerDialog", () => {
  it("loads choices, groups them, disables missing ones and writes 找不到文件", async () => {
    clientMock.data.mockResolvedValue({ ok: true, data: CHOICES });
    const onPlace = vi.fn();
    render(<ShelfPickerDialog open onClose={vi.fn()} onPlace={onPlace} />);
    expect(clientMock.data).toHaveBeenCalledWith({ kind: "material.choices" });
    await screen.findByText("Book A");
    expect(screen.getByText(canvasStrings.shelfGroups.book)).toBeTruthy();
    expect(screen.getByText(canvasStrings.shelfGroups.paper)).toBeTruthy();
    expect(screen.getByText(canvasStrings.shelfGroups.file)).toBeTruthy();
    expect(screen.getByText(/找不到文件/)).toBeTruthy();
    const missing = screen.getByRole("checkbox", { name: /Missing Book/ }) as HTMLButtonElement;
    expect(missing.disabled).toBe(true);
  });

  it("filters by search and places several selected choices", async () => {
    clientMock.data.mockResolvedValue({ ok: true, data: CHOICES });
    const onPlace = vi.fn();
    const onClose = vi.fn();
    render(<ShelfPickerDialog open onClose={onClose} onPlace={onPlace} />);
    await screen.findByText("Book A");
    await userEvent.type(screen.getByLabelText(canvasStrings.shelfSearch), "Paper");
    expect(screen.queryByText("Book A")).toBeNull();
    expect(screen.getByText("Paper A")).toBeTruthy();
    await userEvent.clear(screen.getByLabelText(canvasStrings.shelfSearch));
    fireEvent.click(screen.getByRole("checkbox", { name: /Book A/ }));
    fireEvent.click(screen.getByRole("checkbox", { name: /Paper A/ }));
    const submit = screen.getByRole("button", { name: canvasStrings.shelfSubmit(2) }) as HTMLButtonElement;
    expect(submit.disabled).toBe(false);
    fireEvent.click(submit);
    expect(onPlace).toHaveBeenCalledWith([
      { source: { shelf: "book-a" }, title: "Book A" },
      { source: { file: "raw/papers/a.pdf" }, title: "Paper A" },
    ]);
    expect(onClose).toHaveBeenCalled();
  });

  it("writes 学房里还没有资料 when there are no choices, disables submit and says 放进来", async () => {
    clientMock.data.mockResolvedValue({ ok: true, data: [] });
    render(<ShelfPickerDialog open onClose={vi.fn()} onPlace={vi.fn()} />);
    expect(await screen.findByText(canvasStrings.shelfEmpty)).toBeTruthy();
    const submit = screen.getByRole("button", { name: "放进来" }) as HTMLButtonElement;
    expect(submit.disabled).toBe(true);
  });

  it("focuses the search input when opened", async () => {
    clientMock.data.mockResolvedValue({ ok: true, data: CHOICES });
    render(<ShelfPickerDialog open onClose={vi.fn()} onPlace={vi.fn()} />);
    await screen.findByText("Book A");
    await waitFor(() => expect(document.activeElement).toBe(screen.getByLabelText(canvasStrings.shelfSearch)));
  });

  it("shows only the 10 most recent files until searched", async () => {
    const files: MaterialChoice[] = Array.from({ length: 12 }, (_, index) => ({
      kind: "file",
      title: `File ${index + 1}`,
      subtitle: `raw/articles/f${index + 1}.md`,
      source: { file: `raw/articles/f${index + 1}.md` },
    }));
    clientMock.data.mockResolvedValue({ ok: true, data: files });
    render(<ShelfPickerDialog open onClose={vi.fn()} onPlace={vi.fn()} />);
    await screen.findByText("File 1");
    expect(screen.getByText("File 10")).toBeTruthy();
    expect(screen.queryByText("File 11")).toBeNull();
    await userEvent.type(screen.getByLabelText(canvasStrings.shelfSearch), "File 12");
    expect(screen.getByText("File 12")).toBeTruthy();
  });

  it("renders compact rows with separators instead of cards", async () => {
    clientMock.data.mockResolvedValue({ ok: true, data: CHOICES });
    render(<ShelfPickerDialog open onClose={vi.fn()} onPlace={vi.fn()} />);
    await screen.findByText("Book A");
    const row = screen.getByRole("checkbox", { name: /Book A/ });
    expect(row.className).not.toContain("bear-card");
    expect(row.querySelector("b")?.textContent).toBe("Book A");
    expect(row.querySelector("small")?.textContent).toContain("math");
  });

  it("shows a failure reason when choices cannot be read", async () => {
    clientMock.data.mockResolvedValue({ ok: false, code: "unknown", error: "读不出来" });
    render(<ShelfPickerDialog open onClose={vi.fn()} onPlace={vi.fn()} />);
    expect(await screen.findByText(/读不出来/)).toBeTruthy();
  });
});

describe("UrlDialog", () => {
  it("focuses the url input when opened, submits on Enter and closes on success", async () => {
    const onPlace = vi.fn(async () => ({ ok: true as const }));
    const onClose = vi.fn();
    render(<UrlDialog open onClose={onClose} onPlace={onPlace} />);
    const input = screen.getByPlaceholderText(canvasStrings.urlPlaceholder);
    await waitFor(() => expect(document.activeElement).toBe(input));
    await userEvent.type(input, "https://example.com/a{Enter}");
    await waitFor(() => expect(onPlace).toHaveBeenCalledWith({ url: "https://example.com/a" }));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
  });

  it("keeps the dialog open and writes the failure reason under the input", async () => {
    const onPlace = vi.fn(async () => ({ ok: false as const, error: "这个网址不能放" }));
    const onClose = vi.fn();
    render(<UrlDialog open onClose={onClose} onPlace={onPlace} />);
    const input = screen.getByPlaceholderText(canvasStrings.urlPlaceholder);
    await userEvent.type(input, "http://localhost/a");
    await userEvent.click(screen.getByRole("button", { name: canvasStrings.urlSubmit }));
    expect(await screen.findByText("这个网址不能放")).toBeTruthy();
    expect(onClose).not.toHaveBeenCalled();
  });

  it("disables submit when empty and prevents double submit while busy", async () => {
    let resolvePlace: (value: { ok: true }) => void = () => undefined;
    const onPlace = vi.fn(
      () =>
        new Promise<{ ok: true }>((resolve) => {
          resolvePlace = resolve;
        }),
    );
    render(<UrlDialog open onClose={vi.fn()} onPlace={onPlace} />);
    const button = screen.getByRole("button", { name: canvasStrings.urlSubmit }) as HTMLButtonElement;
    expect(button.disabled).toBe(true);
    const input = screen.getByPlaceholderText(canvasStrings.urlPlaceholder);
    await userEvent.type(input, "https://example.com/a");
    expect(button.disabled).toBe(false);
    fireEvent.click(button);
    fireEvent.click(button);
    expect(onPlace).toHaveBeenCalledTimes(1);
    expect(button.disabled).toBe(true);
    resolvePlace({ ok: true });
  });
});
