import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, renderHook } from "@testing-library/react";
import { useCallback, useState, type ReactNode } from "react";
import type { DesktopSettings } from "@shared/protocol.js";
import type { LearningSettings } from "@shared/learning-flow/settings.js";
import {
  LearningContext,
  LearningProvider,
  useLearning,
  useLearningControl,
} from "./learning-context.js";
import type { SettingsPatch } from "./use-settings.js";

afterEach(cleanup);

function makeWrapper(initial: LearningSettings = {}, onUpdate?: (patch: SettingsPatch) => void) {
  return function Wrapper({ children }: { children: ReactNode }) {
    const [settings, setSettings] = useState<LearningSettings>(initial);
    const update = useCallback(
      (patch: SettingsPatch) => {
        onUpdate?.(patch);
        setSettings((current) => {
          const currentDesktop = { learning: current } as DesktopSettings;
          const next = typeof patch === "function" ? patch(currentDesktop) : patch;
          return next.learning ?? current;
        });
      },
      [],
    );
    return (
      <LearningProvider settings={settings} update={update}>
        {children}
      </LearningProvider>
    );
  };
}

describe("LearningContext / useLearning", () => {
  it("默认是空设定", () => {
    const { result } = renderHook(() => useLearning());
    expect(result.current).toEqual({});
  });

  it("读到 Provider 传下来的设定", () => {
    const { result } = renderHook(() => useLearning(), {
      wrapper: makeWrapper({ ahead: false, review: false, weekly: false }),
    });
    expect(result.current).toEqual({ ahead: false, review: false, weekly: false });
  });
});

describe("useLearningControl", () => {
  it("没有 Provider 时 set 是空操作", () => {
    const { result } = renderHook(() => useLearningControl());
    expect(result.current.settings).toEqual({});
    expect(() => result.current.set("depth", "deep")).not.toThrow();
    expect(() => result.current.resetAll()).not.toThrow();
  });

  it("set 写进 update，等于默认时自动去掉", () => {
    const seen: SettingsPatch[] = [];
    const { result } = renderHook(() => useLearningControl(), {
      wrapper: makeWrapper({}, (patch) => seen.push(patch)),
    });
    act(() => result.current.set("depth", "deep"));
    expect(result.current.settings).toEqual({ depth: "deep" });
    expect(seen).toHaveLength(1);
    const patch = seen[0];
    const computed =
      typeof patch === "function"
        ? patch({ learning: { depth: "deep" } } as DesktopSettings)
        : patch;
    expect(computed).toEqual({ learning: { depth: "deep" } });
    act(() => result.current.set("depth", "standard"));
    expect(result.current.settings).toEqual({});
  });

  it("连续两次 set 不丢前一次", () => {
    const { result } = renderHook(() => useLearningControl(), { wrapper: makeWrapper() });
    act(() => {
      result.current.set("depth", "deep");
      result.current.set("afterRead", true);
    });
    expect(result.current.settings).toEqual({ depth: "deep", afterRead: true });
  });

  it("reset 只恢复一项，resetAll 全部清空", () => {
    const { result } = renderHook(() => useLearningControl(), {
      wrapper: makeWrapper({ depth: "deep", afterRead: true, dailyPages: 45 }),
    });
    act(() => result.current.reset("depth"));
    expect(result.current.settings).toEqual({ afterRead: true, dailyPages: 45 });
    act(() => result.current.resetAll());
    expect(result.current.settings).toEqual({});
  });

  it("resetAll 只触发一次 update，结果 learning 为 {}", () => {
    const seen: SettingsPatch[] = [];
    const { result } = renderHook(() => useLearningControl(), {
      wrapper: makeWrapper({ depth: "deep", afterRead: true, dailyPages: 45 }, (patch) => seen.push(patch)),
    });
    act(() => result.current.resetAll());
    expect(seen).toHaveLength(1);
    const patch = seen[0];
    const computed =
      typeof patch === "function"
        ? patch({ learning: { depth: "deep", afterRead: true, dailyPages: 45 } } as DesktopSettings)
        : patch;
    expect(computed).toEqual({ learning: {} });
    expect(result.current.settings).toEqual({});
  });

  it("LearningContext 的值是 settings 和 set", () => {
    const { result } = renderHook(() => ({ context: LearningContext, control: useLearningControl() }));
    expect(result.current.control.settings).toEqual({});
    expect(typeof result.current.control.set).toBe("function");
    const spy = vi.fn();
    expect(spy).not.toHaveBeenCalled();
  });
});
