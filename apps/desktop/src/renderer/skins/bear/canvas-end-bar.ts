import { useCallback, useEffect, useState } from "react";

interface EndBarState {
  id: string | null;
  open: boolean;
}

export function useCanvasEndBar(
  endingId: string | null,
  active: boolean,
): {
  open: boolean;
  setOpen: (open: boolean) => void;
  close: () => void;
} {
  const [state, setState] = useState<EndBarState>({ id: endingId, open: false });
  if (state.id !== endingId) setState({ id: endingId, open: false });
  else if (!active && state.open) setState({ id: endingId, open: false });
  const open = active && state.id === endingId && state.open;
  const setOpen = useCallback(
    (next: boolean): void => {
      setState((previous) =>
        previous.id === endingId && previous.open === next
          ? previous
          : { id: endingId, open: next },
      );
    },
    [endingId],
  );
  const close = useCallback((): void => setOpen(false), [setOpen]);
  useEffect(() => {
    if (!active || endingId === null) return;
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === "Escape" && !event.defaultPrevented) close();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [active, endingId, close]);
  return { open, setOpen, close };
}
