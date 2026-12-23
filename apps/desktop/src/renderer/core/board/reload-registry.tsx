import { createContext, useCallback, useContext, useEffect, useMemo, useRef, type ReactNode } from "react";

export type VaultReloadScope = "all" | "canvas";
type Reload = (scope?: "canvas") => void;

interface Entry {
  reload: Reload;
  scope: VaultReloadScope;
}

interface ReloadRegistry {
  register(reload: Reload, scope: VaultReloadScope): () => void;
  reloadAll(): void;
  reloadCanvas(): void;
}

const EMPTY_REGISTRY: ReloadRegistry = {
  register: () => () => undefined,
  reloadAll: () => undefined,
  reloadCanvas: () => undefined,
};

const RegistryContext = createContext<ReloadRegistry>(EMPTY_REGISTRY);

export function VaultReloadProvider({ children }: { children: ReactNode }): ReactNode {
  const reloads = useRef(new Set<Entry>());

  const register = useCallback((reload: Reload, scope: VaultReloadScope): (() => void) => {
    const entry: Entry = { reload, scope };
    reloads.current.add(entry);
    return () => {
      reloads.current.delete(entry);
    };
  }, []);

  const reloadAll = useCallback((): void => {
    for (const entry of [...reloads.current]) entry.reload();
  }, []);

  const reloadCanvas = useCallback((): void => {
    for (const entry of [...reloads.current]) {
      if (entry.scope === "canvas") entry.reload("canvas");
    }
  }, []);

  const value = useMemo<ReloadRegistry>(
    () => ({ register, reloadAll, reloadCanvas }),
    [register, reloadAll, reloadCanvas],
  );
  return <RegistryContext.Provider value={value}>{children}</RegistryContext.Provider>;
}

export function useVaultReload(reload: Reload, scope: VaultReloadScope = "all"): void {
  const { register } = useContext(RegistryContext);
  const pending = useRef(reload);
  useEffect(() => {
    pending.current = reload;
  }, [reload]);
  useEffect(() => register((nextScope) => pending.current(nextScope), scope), [register, scope]);
}

export function useVaultReloadAll(): Reload {
  return useContext(RegistryContext).reloadAll;
}

export function useVaultReloadCanvas(): Reload {
  return useContext(RegistryContext).reloadCanvas;
}
