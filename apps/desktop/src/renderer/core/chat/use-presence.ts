/**
 * Hold a value that just went null on screen for `leaveMs` so the skin can play
 * a leave animation before it unmounts. A new non-null value cancels the leave.
 */

import { useEffect, useState } from "react";

interface PresenceState<T> {
  last: T | null;
  leaving: boolean;
}

export function usePresence<T>(
  value: T | null,
  leaveMs: number,
): { shown: T | null; leaving: boolean } {
  const [state, setState] = useState<PresenceState<T>>(() => ({ last: value, leaving: false }));

  // Adjust during render (React's derived-state pattern): a new value replaces
  // the held one, and going null starts the leave.
  if (value !== null) {
    if (state.last !== value || state.leaving) setState({ last: value, leaving: false });
  } else if (state.last !== null && !state.leaving) {
    setState({ last: state.last, leaving: true });
  }

  const leaving = value === null && state.leaving;

  useEffect(() => {
    if (!leaving) return;
    const id = setTimeout(() => {
      setState({ last: null, leaving: false });
    }, leaveMs);
    return () => clearTimeout(id);
  }, [leaving, leaveMs]);

  return {
    shown: value !== null ? value : state.last,
    leaving,
  };
}
