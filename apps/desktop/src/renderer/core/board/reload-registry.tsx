import { createContext, useCallback, useContext, useEffect, useMemo, useRef, type ReactNode } from "react";

type Reload = () => void;

interface ReloadRegistry {
  register(reload: Reload): () => void;
  reloadAll(): void;
}

const EMPTY_REGISTRY: ReloadRegistry = {
  register: () => () => undefined,
  reloadAll: () => undefined,
};

const RegistryContext = createContext<ReloadRegistry>(EMPTY_REGISTRY);

export function VaultReloadProvider({ children }: { children: ReactNode }): ReactNode {
  const reloads = useRef(new Set<Reload>());

  const register = useCallback((reload: Reload): (() => void) => {
    reloads.current.add(reload);
    return () => {
      reloads.current.delete(reload);
    };
  }, []);

  const reloadAll = useCallback((): void => {
    for (const reload of [...reloads.current]) reload();
  }, []);

  const value = useMemo<ReloadRegistry>(() => ({ register, reloadAll }), [register, reloadAll]);
  return <RegistryContext.Provider value={value}>{children}</RegistryContext.Provider>;
}

export function useVaultReload(reload: Reload): void {
  const { register } = useContext(RegistryContext);
  const pending = useRef(reload);
  useEffect(() => {
    pending.current = reload;
  }, [reload]);
  useEffect(() => register(() => pending.current()), [register]);
}

export function useVaultReloadAll(): Reload {
  return useContext(RegistryContext).reloadAll;
}
