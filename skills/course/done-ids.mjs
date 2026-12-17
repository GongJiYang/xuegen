const FLEX_ID = "机动";
const DONE_LINE_RE = /^\s*(?:(?:[-*+]|\d+[.、)])\s*)?(?:\*\*)?完成(?:\*\*)?\s*[:：]\s*(.+)$/;
const ARCHIVE_DONE_LINE_RE = /^\s*-\s*归档：.*·\s*完成[:：]\s*(.+)$/;
const BRACKET_RE = /（[^（）]*）|\([^()]*\)/g;
const SEPARATOR_RE = /[，,、;；/\s]+/;
const EDGE_RE = /^[\s*_`~"'“”‘’《》〈〉\[\]【】（）()、，,;；:：。.！!？?·…—]+|[\s*_`~"'“”‘’《》〈〉\[\]【】（）()、，,;：。.！!？?·…—]+$/g;
const WORD_RE = /[\p{L}\p{N}]/u;

export function knownIdsOf(rows) {
  if (!Array.isArray(rows)) return null;
  const ids = new Set();
  for (const row of rows) {
    const id = typeof row?.id === "string" ? row.id.trim() : "";
    if (id === "" || id === FLEX_ID) continue;
    ids.add(id);
  }
  return ids;
}

export function parseDoneIds(value, knownIds = null) {
  if (typeof value !== "string") return [];
  const filter = knownIds instanceof Set && knownIds.size > 0 ? knownIds : null;
  let text = value;
  for (;;) {
    const next = text.replace(BRACKET_RE, " ");
    if (next === text) break;
    text = next;
  }
  const ids = [];
  for (const raw of text.split(SEPARATOR_RE)) {
    const token = raw.replace(EDGE_RE, "").trim();
    if (!WORD_RE.test(token)) continue;
    if (filter && !filter.has(token)) continue;
    if (!ids.includes(token)) ids.push(token);
  }
  return ids;
}

export function doneValue(line) {
  if (typeof line !== "string") return null;
  const match = DONE_LINE_RE.exec(line);
  return match ? match[1].trim() : null;
}

function archiveDoneValue(line) {
  if (typeof line !== "string") return null;
  const match = ARCHIVE_DONE_LINE_RE.exec(line);
  return match ? match[1].trim() : null;
}

export function doneIdsInLines(lines, knownIds = null) {
  const ids = new Set();
  for (const line of lines) {
    const value = doneValue(line) ?? archiveDoneValue(line);
    if (value === null) continue;
    for (const id of parseDoneIds(value, knownIds)) ids.add(id);
  }
  return ids;
}
