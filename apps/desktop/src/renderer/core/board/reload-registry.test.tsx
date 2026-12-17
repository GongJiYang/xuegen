import { useEffect } from "react";
import { describe, expect, it, vi } from "vitest";
import { act, render } from "@testing-library/react";
import { useVaultReload, useVaultReloadAll, VaultReloadProvider } from "./reload-registry.js";

let reloadAll: (() => void) | null = null;

function Trigger(): null {
  const trigger = useVaultReloadAll();
  useEffect(() => {
    reloadAll = trigger;
  });
  return null;
}

function Registered({ reload }: { reload: () => void }): null {
  useVaultReload(reload);
  return null;
}

function renderRail(first: () => void, second: () => void, third: () => void): void {
  render(
    <VaultReloadProvider>
      <Trigger />
      <Registered reload={first} />
      <Registered reload={second} />
      <Registered reload={third} />
    </VaultReloadProvider>,
  );
}

describe("reload-registry", () => {
  it("触发一次，三个登记的回调各调一次", () => {
    const first = vi.fn();
    const second = vi.fn();
    const third = vi.fn();
    renderRail(first, second, third);
    act(() => reloadAll?.());
    expect(first).toHaveBeenCalledTimes(1);
    expect(second).toHaveBeenCalledTimes(1);
    expect(third).toHaveBeenCalledTimes(1);
  });

  it("卸载后不再回调", () => {
    const first = vi.fn();
    const second = vi.fn();
    const third = vi.fn();
    const { rerender } = render(
      <VaultReloadProvider>
        <Trigger />
        <Registered reload={first} />
        <Registered reload={second} />
      </VaultReloadProvider>,
    );
    rerender(
      <VaultReloadProvider>
        <Trigger />
        <Registered reload={third} />
      </VaultReloadProvider>,
    );
    act(() => reloadAll?.());
    expect(first).not.toHaveBeenCalled();
    expect(second).not.toHaveBeenCalled();
    expect(third).toHaveBeenCalledTimes(1);
  });

  it("登记的函数换成新的时调新的", () => {
    const first = vi.fn();
    const second = vi.fn();
    const { rerender } = render(
      <VaultReloadProvider>
        <Trigger />
        <Registered reload={first} />
      </VaultReloadProvider>,
    );
    rerender(
      <VaultReloadProvider>
        <Trigger />
        <Registered reload={second} />
      </VaultReloadProvider>,
    );
    act(() => reloadAll?.());
    expect(first).not.toHaveBeenCalled();
    expect(second).toHaveBeenCalledTimes(1);
  });

  it("没有 Provider 时登记与触发都是空操作", () => {
    const reload = vi.fn();
    render(<Registered reload={reload} />);
    expect(() => act(() => reloadAll?.())).not.toThrow();
    expect(reload).not.toHaveBeenCalled();
  });
});
