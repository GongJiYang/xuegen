import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { articleStrings } from "../../core/content/article-strings.js";
import { ContentActionsContext, type ContentActions } from "../../core/content/actions.js";
import { ArticleCard } from "./article-card.js";

const clientMock = vi.hoisted(() => ({ data: vi.fn() }));
vi.mock("../../core/client.js", () => ({ data: clientMock.data }));

const SESSION_FILE = "/home/sessions/--vault--/2026-12-14T10-00-00.jsonl";

const article = {
  kind: "article-saved" as const,
  title: "从全称肯定前件式到反证法",
  path: "wiki/articles/2026-12-14-modus-ponens.md",
  words: 2400,
};

function actions(overrides: Partial<ContentActions> = {}): ContentActions {
  return { send: vi.fn(), article: { file: SESSION_FILE, onTrashed: vi.fn() }, ...overrides };
}

function renderCard(node: Parameters<typeof ArticleCard>[0]["node"], value: ContentActions): void {
  render(
    <ContentActionsContext.Provider value={value}>
      <ArticleCard node={node} />
    </ContentActionsContext.Provider>,
  );
}

beforeEach(() => {
  clientMock.data.mockReset();
  clientMock.data.mockResolvedValue({ ok: true, data: { file: "/home/sessions/.trash/x.jsonl" } });
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("ArticleCard", () => {
  it("shows the title, word count, path and question", () => {
    renderCard(article, actions());

    expect(screen.getByText(articleStrings.title)).toBeTruthy();
    expect(screen.getByText(`《${article.title}》 · ${articleStrings.meta(2400)}`)).toBeTruthy();
    expect(screen.getByText(articleStrings.where(article.path))).toBeTruthy();
    expect(screen.getByText(articleStrings.ask)).toBeTruthy();
  });

  it("opens the article by asking 学根 to open its path", () => {
    const value = actions();
    renderCard(article, value);

    fireEvent.click(screen.getByRole("button", { name: articleStrings.open }));
    expect(value.send).toHaveBeenCalledWith(`打开 ${article.path}`);
  });

  it("moves the current session to the trash and says so", async () => {
    const value = actions();
    renderCard(article, value);

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: articleStrings.trash }));
    });

    expect(clientMock.data).toHaveBeenCalledWith({ kind: "sessions.trash", file: SESSION_FILE });
    expect(screen.getByText(articleStrings.trashed)).toBeTruthy();
    expect(screen.queryByRole("button", { name: articleStrings.trash })).toBeNull();
    expect(value.article?.onTrashed).toHaveBeenCalledTimes(1);
  });

  it("shows the error and stays when trashing fails", async () => {
    clientMock.data.mockResolvedValue({ ok: false, code: "invalid-request", error: "这个会话文件不在可回收的位置。" });
    const value = actions();
    renderCard(article, value);

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: articleStrings.trash }));
    });

    expect(screen.getByText("这个会话文件不在可回收的位置。")).toBeTruthy();
    expect(value.article?.onTrashed).not.toHaveBeenCalled();
  });

  it("keeps the session when 留着 is chosen", () => {
    const value = actions();
    renderCard(article, value);

    fireEvent.click(screen.getByRole("button", { name: articleStrings.keep }));

    expect(screen.getByText(articleStrings.kept)).toBeTruthy();
    expect(clientMock.data).not.toHaveBeenCalled();
    expect(value.article?.onTrashed).not.toHaveBeenCalled();
  });

  it("offers no trash actions when this is not the latest answer", () => {
    renderCard(article, actions({ article: null }));

    expect(screen.queryByRole("button", { name: articleStrings.trash })).toBeNull();
    expect(screen.queryByRole("button", { name: articleStrings.keep })).toBeNull();
    expect(screen.queryByText(articleStrings.ask)).toBeNull();
  });

  it("shows a broken card when the block cannot be read", () => {
    renderCard({ kind: "article-saved", error: articleStrings.broken }, actions());

    expect(screen.getByText(articleStrings.broken)).toBeTruthy();
    expect(screen.queryByRole("button", { name: articleStrings.trash })).toBeNull();
    expect(screen.queryByRole("button", { name: articleStrings.keep })).toBeNull();
  });
});
