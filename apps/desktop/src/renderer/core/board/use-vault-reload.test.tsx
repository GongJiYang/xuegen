import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, render } from "@testing-library/react";
import type { AgentToHostMessage } from "@shared/protocol.js";
import { useVaultReload, VaultReloadProvider } from "./reload-registry.js";
import { useVaultReloadTriggers } from "./use-vault-reload.js";

const clientMock = vi.hoisted(() => {
  const listeners: ((event: unknown) => void)[] = [];
  return { listeners };
});

vi.mock("../client.js", () => ({
  subscribe: (listener: (event: unknown) => void) => {
    clientMock.listeners.push(listener);
    return () => {
      const index = clientMock.listeners.indexOf(listener);
      if (index >= 0) clientMock.listeners.splice(index, 1);
    };
  },
}));

function emit(event: AgentToHostMessage): void {
  act(() => {
    for (const listener of [...clientMock.listeners]) listener(event);
  });
}

function ScopeHarness({ normal, canvas }: { normal: () => void; canvas: () => void }): null {
  useVaultReloadTriggers(false);
  useVaultReload(normal);
  useVaultReload(canvas, "canvas");
  return null;
}

describe("useVaultReloadTriggers 画布范围", () => {
  it("scope canvas 只触发画布范围，普通范围不重载", () => {
    const normal = vi.fn();
    const canvas = vi.fn();
    render(
      <VaultReloadProvider>
        <ScopeHarness normal={normal} canvas={canvas} />
      </VaultReloadProvider>,
    );
    emit({ type: "vault-changed", scope: "canvas" });
    expect(canvas).toHaveBeenCalledTimes(1);
    expect(normal).not.toHaveBeenCalled();
  });

  it("没有 scope 的库变化触发全部范围", () => {
    const normal = vi.fn();
    const canvas = vi.fn();
    render(
      <VaultReloadProvider>
        <ScopeHarness normal={normal} canvas={canvas} />
      </VaultReloadProvider>,
    );
    emit({ type: "vault-changed" });
    expect(normal).toHaveBeenCalledTimes(1);
    expect(canvas).toHaveBeenCalledTimes(1);
  });
});

function setVisibility(state: "visible" | "hidden"): void {
  Object.defineProperty(document, "visibilityState", { configurable: true, get: () => state });
}

let reload: ReturnType<typeof vi.fn>;

function Harness(): null {
  useVaultReloadTriggers(false);
  useVaultReload(reload as () => void);
  return null;
}

function mount(): void {
  render(
    <VaultReloadProvider>
      <Harness />
    </VaultReloadProvider>,
  );
}

beforeEach(() => {
  clientMock.listeners.length = 0;
  reload = vi.fn();
  setVisibility("visible");
});

afterEach(() => {
  Reflect.deleteProperty(document, "visibilityState");
  vi.useRealTimers();
});

describe("useVaultReloadTriggers", () => {
  it("收到 vault-changed 立即重载", () => {
    mount();
    emit({ type: "vault-changed" });
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it("一秒内连发五次：首次立即，末次补一次", () => {
    vi.useFakeTimers();
    mount();
    for (let index = 0; index < 5; index += 1) emit({ type: "vault-changed" });
    expect(reload).toHaveBeenCalledTimes(1);
    act(() => {
      vi.advanceTimersByTime(1000);
    });
    expect(reload).toHaveBeenCalledTimes(2);
    act(() => {
      vi.advanceTimersByTime(5000);
    });
    expect(reload).toHaveBeenCalledTimes(2);
  });

  it("窗口在后台时不刷，回到前台补一次", () => {
    mount();
    setVisibility("hidden");
    emit({ type: "vault-changed" });
    emit({ type: "vault-changed" });
    expect(reload).not.toHaveBeenCalled();
    setVisibility("visible");
    act(() => {
      document.dispatchEvent(new Event("visibilitychange"));
    });
    expect(reload).toHaveBeenCalledTimes(1);
    act(() => {
      document.dispatchEvent(new Event("visibilitychange"));
    });
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it("别的事件不触发重载", () => {
    mount();
    emit({ type: "agent-status", status: "ready" });
    expect(reload).not.toHaveBeenCalled();
  });
});
