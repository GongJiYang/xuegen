export const BOX_HINT_KEY = "xuegen.canvas.boxHint";
export const BOX_HINT_MAX = 3;

export interface BoxHintState {
  count: number;
  boxed: boolean;
}

function emptyState(): BoxHintState {
  return { count: 0, boxed: false };
}

function clampCount(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.min(BOX_HINT_MAX, Math.max(0, Math.trunc(value)));
}

function parseStored(raw: string | null): BoxHintState {
  if (raw === null) return emptyState();
  try {
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed === "number") return { count: clampCount(parsed), boxed: false };
    if (typeof parsed === "object" && parsed !== null) {
      const record = parsed as Record<string, unknown>;
      const count = typeof record.count === "number" ? clampCount(record.count) : 0;
      return { count, boxed: record.boxed === true };
    }
    return emptyState();
  } catch {
    return emptyState();
  }
}

export function readBoxHint(): BoxHintState {
  try {
    return parseStored(window.localStorage.getItem(BOX_HINT_KEY));
  } catch {
    return emptyState();
  }
}

export function writeBoxHint(state: BoxHintState): void {
  try {
    window.localStorage.setItem(
      BOX_HINT_KEY,
      JSON.stringify({ count: clampCount(state.count), boxed: state.boxed }),
    );
  } catch {
    return;
  }
}

export function shouldShowBoxHint(state: BoxHintState): boolean {
  return !state.boxed && state.count < BOX_HINT_MAX;
}

export function recordBoxHintShown(state: BoxHintState): BoxHintState {
  return { count: Math.min(BOX_HINT_MAX, state.count + 1), boxed: state.boxed };
}

export function markBoxSelectionSucceeded(state: BoxHintState): BoxHintState {
  return { count: state.count, boxed: true };
}

export function takeBoxHint(): boolean {
  const state = readBoxHint();
  if (!shouldShowBoxHint(state)) return false;
  writeBoxHint(recordBoxHintShown(state));
  return true;
}

export function markBoxSelectionDone(): void {
  const state = readBoxHint();
  if (state.boxed) return;
  writeBoxHint(markBoxSelectionSucceeded(state));
}
