export type UserTextSegment =
  | { kind: "text"; value: string }
  | { kind: "math"; value: string; display: boolean };

export function fixDoubledSlashes(math: string): string {
  if (math.includes("\\begin{")) return math;
  let out = "";
  let index = 0;
  while (index < math.length) {
    if (math[index] === "\\" && math[index + 1] === "\\") {
      const next = math[index + 2];
      const collapses =
        next !== undefined &&
        (/[A-Za-z]/.test(next) || next === " " || ",;!{}".includes(next));
      out += collapses ? "\\" : "\\\\";
      index += 2;
      continue;
    }
    out += math[index];
    index += 1;
  }
  return out;
}

function isSpace(char: string | undefined): boolean {
  return char === undefined || /\s/u.test(char);
}

function isDigit(char: string | undefined): boolean {
  return char !== undefined && char >= "0" && char <= "9";
}

export function inlineMathAt(text: string, start: number): string | null {
  if (isSpace(text[start + 1])) return null;
  let index = start + 1;
  while (index < text.length) {
    const char = text[index];
    if (char === "\\") {
      index += 2;
      continue;
    }
    if (char === "$") {
      if (text[index + 1] === "$") {
        index += 2;
        continue;
      }
      const value = text.slice(start + 1, index);
      const closes =
        value !== "" &&
        !isSpace(text[index - 1]) &&
        !isDigit(text[index + 1]) &&
        !value.includes("\n") &&
        !value.includes("\r");
      if (closes) return value;
    }
    index += 1;
  }
  return null;
}

export function userTextSegments(text: string): UserTextSegment[] {
  const segments: UserTextSegment[] = [];
  let buffer = "";
  const flush = (): void => {
    if (buffer === "") return;
    segments.push({ kind: "text", value: buffer });
    buffer = "";
  };
  let index = 0;
  while (index < text.length) {
    const char = text[index];
    if (char === "\\" && text[index + 1] === "$") {
      buffer += "$";
      index += 2;
      continue;
    }
    if (char === "$" && text[index + 1] === "$") {
      const close = text.indexOf("$$", index + 2);
      if (close === -1) {
        buffer += text.slice(index);
        index = text.length;
        continue;
      }
      const value = text.slice(index + 2, close);
      if (value === "") {
        buffer += "$$";
        index = close + 2;
        continue;
      }
      flush();
      segments.push({ kind: "math", value, display: true });
      index = close + 2;
      continue;
    }
    if (char === "$") {
      const value = inlineMathAt(text, index);
      if (value === null) {
        buffer += "$";
        index += 1;
        continue;
      }
      flush();
      segments.push({ kind: "math", value, display: false });
      index += value.length + 2;
      continue;
    }
    buffer += char;
    index += 1;
  }
  flush();
  return segments;
}
