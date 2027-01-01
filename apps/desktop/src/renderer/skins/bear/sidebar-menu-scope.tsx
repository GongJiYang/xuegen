import { createContext, useContext, useState, type Dispatch, type ReactNode, type SetStateAction } from "react";

interface SidebarMenuScopeValue {
  openId: string | null;
  setOpenId: Dispatch<SetStateAction<string | null>>;
}

const SidebarMenuScopeContext = createContext<SidebarMenuScopeValue | null>(null);

export function SidebarMenuScope({ children }: { children: ReactNode }): ReactNode {
  const [openId, setOpenId] = useState<string | null>(null);
  return <SidebarMenuScopeContext.Provider value={{ openId, setOpenId }}>{children}</SidebarMenuScopeContext.Provider>;
}

export function useSidebarMenuOpen(id: string): { open: boolean; onOpenChange(open: boolean): void } {
  const scope = useContext(SidebarMenuScopeContext);
  const [local, setLocal] = useState(false);
  if (scope === null) {
    return {
      open: local,
      onOpenChange: (open: boolean): void => setLocal(open),
    };
  }
  return {
    open: scope.openId === id,
    onOpenChange: (open: boolean): void => {
      if (open) scope.setOpenId(id);
      else scope.setOpenId((current) => (current === id ? null : current));
    },
  };
}
