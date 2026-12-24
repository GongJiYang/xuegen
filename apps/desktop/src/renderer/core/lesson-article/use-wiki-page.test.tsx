import { act, renderHook, waitFor } from "@testing-library/react";
import { VaultReloadProvider } from "../board/reload-registry.js";
import { useVaultReloadAll } from "../board/reload-registry.js";
import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ data: vi.fn() }));

vi.mock("../client.js", () => ({ data: h.data }));

import { useWikiPage } from "./use-wiki-page.js";

describe("useWikiPage", () => {
  beforeEach(() => {
    h.data.mockReset();
  });

  it("path 为 null 时不请求、返回 null", () => {
    const { result } = renderHook(() => useWikiPage(null));
    expect(result.current).toBeNull();
    expect(h.data).not.toHaveBeenCalled();
  });

  it("读概念页并去掉开头 H1", async () => {
    h.data.mockResolvedValue({
      ok: true,
      data: { path: "/wiki/concepts/空积.md", title: "空积", markdown: "# 空积\n\n一项都没有的乘积。\n" },
    });
    const { result } = renderHook(() => useWikiPage("/wiki/concepts/空积.md"));
    expect(result.current?.status).toBe("loading");
    await waitFor(() => expect(result.current?.status).toBe("ready"));
    expect(h.data).toHaveBeenCalledWith({ kind: "wiki.read", path: "/wiki/concepts/空积.md" });
    expect(result.current).toEqual({
      status: "ready",
      value: { title: "空积", markdown: "一项都没有的乘积。\n" },
    });
  });

  it("参数变化时忽略旧回复", async () => {
    const resolvers: Array<(value: unknown) => void> = [];
    h.data.mockImplementation(
      () =>
        new Promise((resolve) => {
          resolvers.push(resolve);
        }),
    );
    const { result, rerender } = renderHook(({ path }: { path: string | null }) => useWikiPage(path), {
      initialProps: { path: "/a.md" },
    });
    rerender({ path: "/b.md" });
    expect(h.data).toHaveBeenCalledTimes(2);
    await act(async () => {
      resolvers[1]?.({ ok: true, data: { path: "/b.md", title: "乙", markdown: "# 乙\n\n新的" } });
    });
    await waitFor(() =>
      expect(result.current).toEqual({ status: "ready", value: { title: "乙", markdown: "新的" } }),
    );
    await act(async () => {
      resolvers[0]?.({ ok: true, data: { path: "/a.md", title: "甲", markdown: "# 甲\n\n旧的" } });
    });
    expect(result.current).toEqual({ status: "ready", value: { title: "乙", markdown: "新的" } });
  });

  it("库变化后重读当前页", async () => {
    let revision = 0;
    h.data.mockImplementation(() => {
      revision += 1;
      return Promise.resolve({
        ok: true,
        data: {
          path: "/wiki/concepts/甲.md",
          title: revision === 1 ? "甲" : "甲新",
          markdown: revision === 1 ? "# 甲\n\n旧" : "# 甲新\n\n新",
        },
      });
    });
    function Harness() {
      const reload = useVaultReloadAll();
      return (
        <button type="button" className="reload" onClick={() => reload()}>
          reload
        </button>
      );
    }
    const { result } = renderHook(() => useWikiPage("/wiki/concepts/甲.md"), {
      wrapper: ({ children }) => (
        <VaultReloadProvider>
          {children}
          <Harness />
        </VaultReloadProvider>
      ),
    });
    await waitFor(() => expect(result.current?.status).toBe("ready"));
    expect(result.current).toEqual({ status: "ready", value: { title: "甲", markdown: "旧" } });
    await act(async () => {
      document.querySelector<HTMLButtonElement>(".reload")?.click();
    });
    await waitFor(() =>
      expect(result.current).toEqual({ status: "ready", value: { title: "甲新", markdown: "新" } }),
    );
  });

  it("失败转成 error 状态", async () => {
    h.data.mockResolvedValue({ ok: false, code: "invalid-request", error: "页面不在了" });
    const { result } = renderHook(() => useWikiPage("/gone.md"));
    await waitFor(() => expect(result.current?.status).toBe("error"));
    if (result.current?.status === "error") {
      expect(result.current.message).toContain("页面不在了");
    }
  });
});
