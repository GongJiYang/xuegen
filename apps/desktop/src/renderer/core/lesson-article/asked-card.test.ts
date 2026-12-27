import { describe, expect, it } from "vitest";
import { act, renderHook } from "@testing-library/react";
import {
  clearAskedCardN,
  publishAskedCardN,
  readAskedCardN,
  usePublishAskedCardN,
} from "./asked-card.js";

describe("asked-card store", () => {
  it("publishes the viewed section, reuses the same token, and only clears its own", () => {
    expect(readAskedCardN()).toBeNull();
    const first = publishAskedCardN(1);
    expect(readAskedCardN()).toBe(1);
    expect(publishAskedCardN(1)).toBe(first);
    const second = publishAskedCardN(3);
    expect(readAskedCardN()).toBe(3);
    clearAskedCardN(first);
    expect(readAskedCardN()).toBe(3);
    clearAskedCardN(second);
    expect(readAskedCardN()).toBeNull();
  });

  it("publishes from a hook and clears on change or unmount", () => {
    const initialProps: { cardN: number | null } = { cardN: 2 };
    const { rerender, unmount } = renderHook(
      ({ cardN }: { cardN: number | null }) => usePublishAskedCardN(cardN),
      { initialProps },
    );
    expect(readAskedCardN()).toBe(2);
    rerender({ cardN: 1 });
    expect(readAskedCardN()).toBe(1);
    rerender({ cardN: null });
    expect(readAskedCardN()).toBeNull();
    rerender({ cardN: 2 });
    expect(readAskedCardN()).toBe(2);
    act(() => unmount());
    expect(readAskedCardN()).toBeNull();
  });
});
