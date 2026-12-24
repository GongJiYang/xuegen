export interface EdgeFocusOptions {
  enterMs: number;
  leaveMs: number;
  isBusy: () => boolean;
  onChange: (id: string | null) => void;
}

export interface EdgeFocus {
  over(id: string): void;
  out(): void;
  cancel(): void;
  dispose(): void;
}

type PendingKind = "enter" | "leave";

interface Pending {
  kind: PendingKind;
  id: string | null;
  delay: number;
  timer: ReturnType<typeof setTimeout>;
}

export function createEdgeFocus({ enterMs, leaveMs, isBusy, onChange }: EdgeFocusOptions): EdgeFocus {
  let current: string | null = null;
  let pending: Pending | null = null;
  let disposed = false;

  const clearPending = (): void => {
    if (pending === null) return;
    clearTimeout(pending.timer);
    pending = null;
  };

  const emit = (next: string | null): void => {
    if (current === next) return;
    current = next;
    onChange(next);
  };

  const schedule = (kind: PendingKind, id: string | null, delay: number): void => {
    clearPending();
    const timer = setTimeout(() => {
      if (pending === null || pending.timer !== timer) return;
      pending = null;
      if (disposed) return;
      if (isBusy()) {
        schedule(kind, id, delay);
        return;
      }
      if (kind === "enter" && id !== null) emit(id);
      else if (kind === "leave") emit(null);
    }, delay);
    pending = { kind, id, delay, timer };
  };

  const over = (id: string): void => {
    if (disposed) return;
    if (current === id) {
      if (pending !== null && pending.kind === "leave") clearPending();
      return;
    }
    if (pending !== null && pending.kind === "enter" && pending.id === id) return;
    schedule("enter", id, enterMs);
  };

  const out = (): void => {
    if (disposed) return;
    if (pending !== null && pending.kind === "enter") clearPending();
    if (current === null) return;
    if (pending !== null && pending.kind === "leave") return;
    schedule("leave", current, leaveMs);
  };

  const cancel = (): void => {
    clearPending();
    if (disposed) return;
    emit(null);
  };

  const dispose = (): void => {
    disposed = true;
    clearPending();
  };

  return { over, out, cancel, dispose };
}
