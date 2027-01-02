import {
  useCallback,
  useLayoutEffect,
  useRef,
  type FocusEvent as ReactFocusEvent,
  type MouseEvent as ReactMouseEvent,
} from "react";

export function useCanvasPageSelection(
  setSelected: (id: string | null) => void,
  viewOnly = false,
  selectedIds: readonly string[] = [],
): {
  onSlotClick: (event: ReactMouseEvent<HTMLDivElement>) => void;
  onFocus: (event: ReactFocusEvent<HTMLDivElement>) => void;
} {
  const selectedIdsRef = useRef(selectedIds);
  useLayoutEffect(() => {
    selectedIdsRef.current = selectedIds;
  }, [selectedIds]);
  const onSlotClick = useCallback(
    (event: ReactMouseEvent<HTMLDivElement>): void => {
      if (viewOnly) return;
      const target = event.target;
      if (!(target instanceof Element)) return;
      if (target.closest("button, a, input, textarea, select") !== null) return;
      const slot = target.closest<HTMLElement>("[data-node-slot]");
      const id = slot?.dataset.nodeSlot;
      if (id === undefined) return;
      const ids = selectedIdsRef.current;
      if (ids.length >= 2 && ids.includes(id)) return;
      setSelected(id);
    },
    [setSelected, viewOnly],
  );
  const onFocus = useCallback(
    (event: ReactFocusEvent<HTMLDivElement>): void => {
      if (viewOnly) return;
      const target = event.target;
      if (!(target instanceof Element)) return;
      if (target.closest(".bear-card-link") !== null) return;
      const slot = target.closest<HTMLElement>("[data-node-slot]");
      const id = slot?.dataset.nodeSlot;
      if (id === undefined) return;
      const ids = selectedIdsRef.current;
      if (ids.length >= 2 && ids.includes(id)) return;
      setSelected(id);
    },
    [setSelected, viewOnly],
  );
  return { onSlotClick, onFocus };
}
