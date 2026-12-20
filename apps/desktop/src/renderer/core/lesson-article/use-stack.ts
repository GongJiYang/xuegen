import { useCallback, useMemo, useState } from "react";
import { closePane, openPane, type Pane, type PaneTarget } from "./stack.js";

export interface StackState {
  panes: Pane[];
  open(target: PaneTarget, fromIndex: number, linkKey: string | null): void;
  close(index: number): void;
  closeAll(): void;
  activeLinks: ReadonlySet<string>;
}

interface StackStore {
  key: string | null;
  panes: Pane[];
}

const EMPTY_PANES: Pane[] = [];

export function useStack(sessionKey: string | null): StackState {
  const [store, setStore] = useState<StackStore>(() => ({ key: sessionKey, panes: [] }));

  if (store.key !== sessionKey) {
    setStore({ key: sessionKey, panes: [] });
  }

  const panes = store.key === sessionKey ? store.panes : EMPTY_PANES;

  const open = useCallback(
    (target: PaneTarget, fromIndex: number, linkKey: string | null) => {
      setStore((previous) => {
        const base = previous.key === sessionKey ? previous.panes : [];
        return { key: sessionKey, panes: openPane(base, target, fromIndex, linkKey) };
      });
    },
    [sessionKey],
  );

  const close = useCallback(
    (index: number) => {
      setStore((previous) => {
        const base = previous.key === sessionKey ? previous.panes : [];
        return { key: sessionKey, panes: closePane(base, index) };
      });
    },
    [sessionKey],
  );

  const closeAll = useCallback(() => {
    setStore({ key: sessionKey, panes: [] });
  }, [sessionKey]);

  const activeLinks = useMemo(() => {
    const links = new Set<string>();
    for (const pane of panes) {
      if (pane.from !== null) links.add(pane.from);
    }
    return links;
  }, [panes]);

  return useMemo(
    () => ({ panes, open, close, closeAll, activeLinks }),
    [activeLinks, close, closeAll, open, panes],
  );
}
