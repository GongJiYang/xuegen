function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** A hex colour (`#rgb` / `#rrggbb`) from a persisted value, or empty to drop it. */
export function normalizeBackgroundColor(value: unknown): string {
  if (typeof value !== "string") return "";
  return /^#[0-9a-fA-F]{3}([0-9a-fA-F]{3})?$/.test(value.trim()) ? value.trim() : "";
}

/**
 * Coerce a persisted `skinOptions` value into `{ skinId: { key: value } }`.
 *
 * Only string leaves survive: a hand-edited file with a number or a nested
 * object under an option key is dropped rather than crashing a skin that reads
 * it. This is the one place non-string option values are filtered out.
 */
export function normalizeSkinOptions(value: unknown): Record<string, Record<string, string>> {
  if (!isRecord(value)) return {};
  const result: Record<string, Record<string, string>> = {};
  for (const [skinId, options] of Object.entries(value)) {
    if (!isRecord(options)) continue;
    const clean: Record<string, string> = {};
    for (const [key, optionValue] of Object.entries(options)) {
      if (typeof optionValue === "string") clean[key] = optionValue;
    }
    if (Object.keys(clean).length > 0) result[skinId] = clean;
  }
  return result;
}

/** Coerce a persisted `disabledSkills` value into a list of unique skill names. */
export function normalizeDisabledSkills(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  for (const entry of value) {
    if (typeof entry === "string" && entry.trim() !== "") seen.add(entry.trim());
  }
  return [...seen];
}
