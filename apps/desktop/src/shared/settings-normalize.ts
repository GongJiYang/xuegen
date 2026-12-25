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

/** Coerce a persisted `courseSessions` value into `{ slug: sessionFile }`. */
export function normalizeCourseSessions(value: unknown): Record<string, string> {
  if (!isRecord(value)) return {};
  const result: Record<string, string> = {};
  for (const [slug, file] of Object.entries(value)) {
    if (slug.trim() !== "" && typeof file === "string" && file.endsWith(".jsonl")) result[slug] = file;
  }
  return result;
}

/** True for a real `YYYY-MM-DD` calendar date (rejects `2026-13-40`). */
function isIsoDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [yearText = "", monthText = "", dayText = ""] = value.split("-");
  const year = Number(yearText);
  const month = Number(monthText);
  const day = Number(dayText);
  const date = new Date(year, month - 1, day);
  return date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === day;
}

/**
 * Coerce a persisted `courseStartedOn` value into `{ slug: YYYY-MM-DD }`.
 *
 * Only real calendar dates survive, so a hand-edited file cannot make a course
 * look "started today" with a malformed string. Keys must be non-empty slugs.
 */
export function normalizeCourseStartedOn(value: unknown): Record<string, string> {
  if (!isRecord(value)) return {};
  const result: Record<string, string> = {};
  for (const [slug, day] of Object.entries(value)) {
    if (slug.trim() !== "" && typeof day === "string" && isIsoDate(day)) result[slug] = day;
  }
  return result;
}

/**
 * Coerce a persisted `bookShorts` value into `{ 书页 slug: 书短名 }`.
 *
 * The 会话列表 and the sidebar title a book session with this short name when its
 * opening message carries none; only non-empty strings survive, so a hand-edited
 * file cannot title a row with whitespace.
 */
export function normalizeBookShorts(value: unknown): Record<string, string> {
  if (!isRecord(value)) return {};
  const result: Record<string, string> = {};
  for (const [slug, short] of Object.entries(value)) {
    if (slug.trim() !== "" && typeof short === "string" && short.trim() !== "") result[slug] = short;
  }
  return result;
}

export function normalizeCourseLessonSessions(
  value: unknown,
): Record<string, { day: string; lessons: Record<string, string> }> {
  if (!isRecord(value)) return {};
  const result: Record<string, { day: string; lessons: Record<string, string> }> = {};
  for (const [slug, entry] of Object.entries(value)) {
    if (slug.trim() === "" || !isRecord(entry)) continue;
    if (typeof entry.day !== "string" || !isIsoDate(entry.day) || !isRecord(entry.lessons)) continue;
    const lessons: Record<string, string> = {};
    for (const [lessonId, file] of Object.entries(entry.lessons)) {
      if (lessonId.trim() !== "" && typeof file === "string" && file.endsWith(".jsonl")) {
        lessons[lessonId] = file;
      }
    }
    if (Object.keys(lessons).length > 0) result[slug] = { day: entry.day, lessons };
  }
  return result;
}
