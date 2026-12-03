import { describe, expect, it } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { useReader } from "./use-reader.js";

describe("useReader openMarkdown", () => {
  it("shows a stored digest as one assistant message, not loading", () => {
    const { result } = renderHook(() => useReader());
    act(() => {
      result.current.openMarkdown("Systems · 第 3 段要点", "第 3 段", "## 一句话\n要点。", "wiki/shelf/systems.md");
    });
    const view = result.current.view;
    expect(view?.title).toBe("Systems · 第 3 段要点");
    expect(view?.sub).toBe("第 3 段");
    expect(view?.messages[0]?.markdown).toBe("## 一句话\n要点。");
    expect(view?.loading).toBe(false);
    expect(view?.error).toBeNull();
  });
});
