export interface ParsedGroup {
  content: string;
  end: number;
}

export interface CommandPiece {
  output: string;
  end: number;
  operator: boolean;
  word?: boolean;
  trimBefore?: boolean;
  space?: boolean;
}

export type ScriptPair = { lower: string | null; upper: string | null; end: number };

export function skipWhitespace(text: string, start: number): number {
  let index = start;
  while (index < text.length && /\s/.test(text[index] ?? "")) index += 1;
  return index;
}

export function readGroup(text: string, start: number): ParsedGroup | null {
  const open = skipWhitespace(text, start);
  const opener = text[open] ?? "";
  if (opener === "") return null;
  if (opener !== "{") {
    if (opener === "\\") {
      let end = open + 1;
      while (end < text.length && /[A-Za-z]/.test(text[end] ?? "")) end += 1;
      if (end === open + 1) end = Math.min(text.length, open + 2);
      return { content: text.slice(open, end), end };
    }
    return { content: opener, end: open + 1 };
  }
  let depth = 1;
  let cursor = open + 1;
  while (cursor < text.length) {
    const char = text[cursor] ?? "";
    if (char === "\\") {
      cursor += 2;
      continue;
    }
    if (char === "{") depth += 1;
    if (char === "}") {
      depth -= 1;
      if (depth === 0) return { content: text.slice(open + 1, cursor), end: cursor + 1 };
    }
    cursor += 1;
  }
  return null;
}

export function readCommand(text: string, start: number): { name: string; end: number } {
  const first = text[start + 1] ?? "";
  if (first === "") return { name: "", end: start + 1 };
  if (!/[A-Za-z]/.test(first)) return { name: first, end: start + 2 };
  let end = start + 2;
  while (end < text.length && /[A-Za-z]/.test(text[end] ?? "")) end += 1;
  return { name: text.slice(start + 1, end), end };
}

export function readScripts(text: string, start: number): ScriptPair {
  let lower: string | null = null;
  let upper: string | null = null;
  let cursor = start;
  for (let count = 0; count < 2; count += 1) {
    const probe = skipWhitespace(text, cursor);
    const marker = text[probe] ?? "";
    if (marker !== "_" && marker !== "^") break;
    if (marker === "_" && lower !== null) break;
    if (marker === "^" && upper !== null) break;
    const group = readGroup(text, probe + 1);
    if (group === null) break;
    if (marker === "_") lower = group.content;
    else upper = group.content;
    cursor = group.end;
  }
  return { lower, upper, end: cursor };
}
