const END_SEEN_KEY = "xuegen.canvas.endSeen";
const END_SEEN_LIMIT = 50;

export function readEndSeen(): string[] {
  try {
    const raw = window.localStorage.getItem(END_SEEN_KEY);
    if (raw === null) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((entry): entry is string => typeof entry === "string")
      .slice(-END_SEEN_LIMIT);
  } catch {
    return [];
  }
}

export function hasSeenEnd(id: string): boolean {
  return readEndSeen().includes(id);
}

export function markEndSeen(id: string): void {
  try {
    const current = readEndSeen().filter((entry) => entry !== id);
    const next = [...current, id].slice(-END_SEEN_LIMIT);
    window.localStorage.setItem(END_SEEN_KEY, JSON.stringify(next));
  } catch {
    return;
  }
}
