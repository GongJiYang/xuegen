import {
  useCallback,
  type FocusEvent as ReactFocusEvent,
  type MouseEvent as ReactMouseEvent,
} from "react";

export function useCanvasPageSelection(setSelected: (id: string | null) => void): {
  onSlotClick: (event: ReactMouseEvent<HTMLDivElement>) => void;
  onFocus: (event: ReactFocusEvent<HTMLDivElement>) => void;
} {
  const onSlotClick = useCallback(
    (event: ReactMouseEvent<HTMLDivElement>): void => {
      const target = event.target;
      if (!(target instanceof Element)) return;
      if (target.closest("button, a, input, textarea, select") !== null) return;
      const slot = target.closest<HTMLElement>("[data-node-slot]");
      const id = slot?.dataset.nodeSlot;
      if (id !== undefined) setSelected(id);
    },
    [setSelected],
  );
  const onFocus = useCallback(
    (event: ReactFocusEvent<HTMLDivElement>): void => {
      const target = event.target;
      if (!(target instanceof Element)) return;
      if (target.closest(".bear-card-link") !== null) return;
      const slot = target.closest<HTMLElement>("[data-node-slot]");
      const id = slot?.dataset.nodeSlot;
      if (id !== undefined) setSelected(id);
    },
    [setSelected],
  );
  return { onSlotClick, onFocus };
}
