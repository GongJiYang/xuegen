import { inlineMathAt } from "../../../shared/math-segments.js";

type SourceChunk = { text: string; code: boolean };
type Piece = { text: string; next: number };

const URL_RUN = /https?:\/\/[^\s<`]*/uy;

function urlAt(text: string, index: number): string | null {
  URL_RUN.lastIndex = index;
  return URL_RUN.exec(text)?.[0] ?? null;
}

function hasRawDollar(value: string): boolean {
  let index = 0;
  while (index < value.length) {
    const char = value[index];
    if (char === "\\") {
      index += 2;
      continue;
    }
    if (char === "$") return true;
    index += 1;
  }
  return false;
}

function countRun(text: string, start: number, char: string): number {
  let end = start;
  while (text[end] === char) end += 1;
  return end - start;
}

function findClosingRun(text: string, start: number, char: string, length: number): number {
  let index = start;
  while (index < text.length) {
    if (text[index] !== char) {
      index += 1;
      continue;
    }
    const run = countRun(text, index, char);
    if (run === length) return index;
    index += run;
  }
  return -1;
}

function backtickPiece(text: string, index: number, singleLine: boolean): Piece {
  const run = countRun(text, index, "`");
  if (singleLine && run >= 3) {
    return { text: "\\`".repeat(run), next: index + run };
  }
  const close = findClosingRun(text, index + run, "`", run);
  if (close === -1) {
    return { text: text.slice(index, index + run), next: index + run };
  }
  return { text: text.slice(index, close + run), next: close + run };
}

function dollarPiece(text: string, index: number): Piece {
  if (text[index + 1] === "$") {
    const close = text.indexOf("$$", index + 2);
    if (close !== -1) {
      return { text: text.slice(index, close + 2), next: close + 2 };
    }
    return { text: "\\$\\$", next: index + 2 };
  }
  const value = inlineMathAt(text, index);
  if (value === null || value.includes("`") || hasRawDollar(value)) {
    return { text: "\\$", next: index + 1 };
  }
  return { text: text.slice(index, index + value.length + 2), next: index + value.length + 2 };
}

function processProse(text: string, singleLine: boolean): string {
  let out = "";
  let index = 0;
  while (index < text.length) {
    const char = text[index] ?? "";
    if (char === "\\" && index + 1 < text.length) {
      out += text.slice(index, index + 2);
      index += 2;
      continue;
    }
    if (char === "`") {
      const piece = backtickPiece(text, index, singleLine);
      out += piece.text;
      index = piece.next;
      continue;
    }
    if (char === "$") {
      const piece = dollarPiece(text, index);
      out += piece.text;
      index = piece.next;
      continue;
    }
    const url = char === "h" ? urlAt(text, index) : null;
    out += url ?? char;
    index += url?.length ?? 1;
  }
  return out;
}

function lineAt(source: string, start: number): { line: string; end: number } {
  const newline = source.indexOf("\n", start);
  const end = newline === -1 ? source.length : newline + 1;
  const line = source.slice(start, newline === -1 ? source.length : newline).replace(/\r$/u, "");
  return { line, end };
}

function fenceOpening(line: string): { char: string; length: number } | null {
  const match = /^ {0,3}(`{3,}|~{3,})/u.exec(line);
  if (match === null) return null;
  const fence = match[1];
  if (fence === undefined) return null;
  const char = fence[0] ?? "`";
  const rest = line.slice(match[0].length);
  if (char === "`" && rest.includes("`")) return null;
  return { char, length: fence.length };
}

function isClosingFence(line: string, char: string, length: number): boolean {
  let index = 0;
  while (index < line.length && index < 3 && line[index] === " ") index += 1;
  let run = 0;
  while (line[index] === char) {
    run += 1;
    index += 1;
  }
  if (run < length) return false;
  while (line[index] === " " || line[index] === "\t") index += 1;
  return index === line.length;
}

function splitFencedChunks(source: string): SourceChunk[] {
  const chunks: SourceChunk[] = [];
  let proseStart = 0;
  let position = 0;
  while (position < source.length) {
    const { line, end } = lineAt(source, position);
    const opening = fenceOpening(line);
    if (opening !== null) {
      if (position > proseStart) chunks.push({ text: source.slice(proseStart, position), code: false });
      let closePosition = end;
      let blockEnd = source.length;
      while (closePosition < source.length) {
        const next = lineAt(source, closePosition);
        if (isClosingFence(next.line, opening.char, opening.length)) {
          blockEnd = next.end;
          break;
        }
        closePosition = next.end;
      }
      chunks.push({ text: source.slice(position, blockEnd), code: true });
      position = blockEnd;
      proseStart = blockEnd;
      continue;
    }
    position = end;
  }
  if (proseStart < source.length) chunks.push({ text: source.slice(proseStart), code: false });
  return chunks;
}

function escapeLongOrderedMarkers(text: string): string {
  return text.replace(
    /(^|\n)( {0,3})(\d{4,})([.)])(?=[ \t])/gu,
    (_match, lineStart: string, spaces: string, digits: string, marker: string) =>
      `${lineStart}${spaces}${digits}\\${marker}`,
  );
}

function stripSingleLineHeading(text: string): string {
  return text.replace(/^[ \t]*#{1,6}(?:[ \t]+|$)/u, "");
}

export function prepareNoteSource(text: string, singleLine: boolean): string {
  if (singleLine) {
    const line = text.replace(/\r\n|\r|\n/gu, " ");
    return processProse(escapeLongOrderedMarkers(stripSingleLineHeading(line)), true);
  }
  return splitFencedChunks(text)
    .map((chunk) => (chunk.code ? chunk.text : processProse(escapeLongOrderedMarkers(chunk.text), false)))
    .join("");
}
