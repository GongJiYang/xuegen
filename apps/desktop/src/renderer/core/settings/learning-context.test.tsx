import { describe, expect, it } from "vitest";
import { renderHook } from "@testing-library/react";
import type { ReactNode } from "react";
import { LearningContext, useLearning } from "./learning-context.js";

describe("LearningContext / useLearning", () => {
  it("默认是空设定", () => {
    const { result } = renderHook(() => useLearning());
    expect(result.current).toEqual({});
  });

  it("读到 Provider 传下来的设定", () => {
    function Wrapper({ children }: { children: ReactNode }) {
      return (
        <LearningContext.Provider value={{ ahead: false, review: false, weekly: false }}>
          {children}
        </LearningContext.Provider>
      );
    }
    const { result } = renderHook(() => useLearning(), { wrapper: Wrapper });
    expect(result.current).toEqual({ ahead: false, review: false, weekly: false });
  });
});
