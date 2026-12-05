/**
 * The study day of a 总控 session and the handoff note one day leaves the next.
 *
 * A study day starts at 04:00 local time, so a late-night session still belongs
 * to the day it started. Pure: the caller passes the clock and the timezone.
 */

/** 一天从凌晨 4 点算起。 */
export const DAY_START_HOUR = 4;

const FILE_STAMP = /(\d{4})-(\d{2})-(\d{2})T(\d{2})-(\d{2})-(\d{2})-(\d{3})Z/;

const pad = (value: number): string => String(value).padStart(2, "0");

/** The local `YYYY-MM-DD` of an instant shifted into the caller's timezone. */
function localDate(localMs: number): string {
  const date = new Date(localMs - DAY_START_HOUR * 3_600_000);
  return `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())}`;
}

/** 会话文件名开头的 UTC 时间戳（`2026-12-05T07-20-36-588Z_…jsonl`）→ 学习日 `YYYY-MM-DD`（本地时间减 4 小时后的日期）；认不出 → null。 */
export function sessionStudyDay(file: string, tzOffsetMinutes: number): string | null {
  const match = FILE_STAMP.exec(file);
  if (match === null) return null;
  const [, year, month, day, hour, minute, second, millis] = match;
  const utcMs = Date.UTC(
    Number(year),
    Number(month) - 1,
    Number(day),
    Number(hour),
    Number(minute),
    Number(second),
    Number(millis),
  );
  return localDate(utcMs - tzOffsetMinutes * 60_000);
}

/** 现在的学习日。 */
export function studyDay(nowMs: number, tzOffsetMinutes: number): string {
  return localDate(nowMs - tzOffsetMinutes * 60_000);
}

/** 记住的总控会话不是今天开的 → true（null 不算）。 */
export function isStaleControl(file: string | null, nowMs: number, tzOffsetMinutes: number): boolean {
  if (file === null) return false;
  const day = sessionStudyDay(file, tzOffsetMinutes);
  return day !== null && day !== studyDay(nowMs, tzOffsetMinutes);
}

/** 交接条：三段，空段不写，全空 → null；总长截到 600 字（超出在末尾加「…」）。 */
export function handoffText(input: { changes: string[]; owed: string[]; prefs: string[] }): string | null {
  const sections = [
    ["昨天到现在改了什么：", input.changes],
    ["还欠着：", input.owed],
    ["你说过的偏好：", input.prefs],
  ] as const;
  const parts = sections
    .filter(([, lines]) => lines.length > 0)
    .map(([title, lines]) => `${title}\n${lines.map((line) => `- ${line}`).join("\n")}`);
  if (parts.length === 0) return null;
  const text = parts.join("\n\n");
  return text.length > 600 ? `${text.slice(0, 599)}…` : text;
}
