// useDigestReader：「看要点」的两条路径。书走 shelf.digestShow，要点正文直接进阅读框，
// external 必须是 null（相对路径拼不出能打开的 obsidian://）；论文走 papers.show，
// 读回 digest 后打开阅读框，返回 null 时阅读框不打开。

import { useEffect } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, render } from "@testing-library/react";
import type { ShelfResource } from "./use-shelf.js";
import { usePapers } from "./use-papers.js";
import { useDigestReader, type DigestReader } from "./use-digest-reader.js";

const clientMock = vi.hoisted(() => ({ data: vi.fn() }));
vi.mock("../client.js", () => ({ data: clientMock.data }));

let digest: DigestReader | null = null;

function Harness({ shelf }: { shelf: Pick<ShelfResource, "digestShow" | "digestSeen"> }) {
  const papers = usePapers();
  const current = useDigestReader(shelf, papers);
  useEffect(() => {
    digest = current;
  });
  return null;
}

function shelf(): Pick<ShelfResource, "digestShow" | "digestSeen"> {
  return {
    digestShow: vi.fn(() => Promise.resolve({ heading: "第 2 段", text: "## 一句话\n要点。" })),
    digestSeen: vi.fn(() => Promise.resolve(true)),
  };
}

async function settle(): Promise<void> {
  await act(async () => {
    for (let index = 0; index < 8; index += 1) await Promise.resolve();
  });
}

beforeEach(() => {
  digest = null;
  clientMock.data.mockReset();
  clientMock.data.mockImplementation((request: { kind: string }) => {
    if (request.kind === "papers.list") {
      return Promise.resolve({ ok: true, data: { inbox: [], done: [] } });
    }
    if (request.kind === "papers.show") {
      return Promise.resolve({
        ok: true,
        data: { slug: "2026-11-30-why-fp", title: "Why FP", digest: "函数式更易推理。" },
      });
    }
    return Promise.resolve({ ok: true, data: null });
  });
});

afterEach(() => {
  digest = null;
  clientMock.data.mockReset();
});

describe("useDigestReader", () => {
  it("书的要点打开阅读框，external 为 null（不拼相对路径的 obsidian 链接）", async () => {
    render(<Harness shelf={shelf()} />);
    await settle();
    act(() => digest!.viewDigest("thinking-in-systems", "Systems", 2));
    await settle();
    expect(digest!.reader.view?.title).toBe("Systems · 第 2 段要点");
    expect(digest!.reader.view?.messages[0]?.markdown).toBe("## 一句话\n要点。");
    expect(digest!.reader.view?.external).toBeNull();
    expect(digest!.reader.view?.path).toBeNull();
  });

  it("论文的要点发 papers.show，成功后阅读框显示 title 与 digest", async () => {
    render(<Harness shelf={shelf()} />);
    await settle();
    act(() => digest!.viewPaper("2026-11-30-why-fp", "Why FP"));
    await settle();
    expect(clientMock.data).toHaveBeenCalledWith({ kind: "papers.show", slug: "2026-11-30-why-fp" });
    expect(digest!.reader.view?.title).toBe("Why FP");
    expect(digest!.reader.view?.messages[0]?.markdown).toBe("函数式更易推理。");
    expect(digest!.reader.view?.external).toBeNull();
  });

  it("papers.show 返回 null 时阅读框不打开", async () => {
    clientMock.data.mockImplementation((request: { kind: string }) => {
      if (request.kind === "papers.list") {
        return Promise.resolve({ ok: true, data: { inbox: [], done: [] } });
      }
      return Promise.resolve({ ok: false, code: "script-failed", error: "没有这篇" });
    });
    render(<Harness shelf={shelf()} />);
    await settle();
    act(() => digest!.viewPaper("missing", "Missing"));
    await settle();
    expect(digest!.reader.view).toBeNull();
  });
});
