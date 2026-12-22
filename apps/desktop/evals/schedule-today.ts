const WEEKDAYS = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];

const MARK_START = "<!-- xuegen:schedule:start";

export function scheduleWithToday(text: string, today: string): string {
  const lines = text.split("\n");
  const index = lines.findIndex((line) => line.startsWith(MARK_START));
  if (index === -1) return text;
  const line = lines[index];
  if (line === undefined) return text;
  const weekday = WEEKDAYS[new Date(`${today}T00:00:00Z`).getUTCDay()];
  if (weekday === undefined) return text;
  const next = rewriteMarker(line, weekday);
  if (next === line) return text;
  lines[index] = next;
  return lines.join("\n");
}

function rewriteMarker(line: string, today: string): string {
  const withoutEnd = line.replace(/ end=\d{4}-\d{2}-\d{2}/, "");
  const withRest = replaceValue(withoutEnd, "rest", (value) => restWithout(value, today));
  return replaceValue(withRest, "days", (value) => daysWith(value, today));
}

function replaceValue(line: string, key: string, change: (value: string) => string): string {
  const pattern = new RegExp(` ${key}=([a-z,]+)`);
  const match = pattern.exec(line);
  if (match === null) return line;
  const current = match[1];
  if (current === undefined) return line;
  return line.replace(pattern, ` ${key}=${change(current)}`);
}

function restWithout(value: string, today: string): string {
  const parts = value === "none" ? [] : value.split(",");
  const kept = parts.filter((part) => part !== today);
  return kept.length === 0 ? "none" : kept.join(",");
}

function daysWith(value: string, today: string): string {
  const parts = value.split(",");
  if (parts.includes(today)) return value;
  const all = [...parts, today].sort((left, right) => WEEKDAYS.indexOf(left) - WEEKDAYS.indexOf(right));
  return all.join(",");
}
