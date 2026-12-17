import { unified } from "unified";
import rehypeKatex from "rehype-katex";
import type { ElementContent, Root as HastRoot } from "hast";

export type UserTextSegment =
  | { kind: "text"; value: string }
  | { kind: "math"; value: string; display: boolean };

const processor = unified().use(rehypeKatex).freeze();

function isSpace(char: string | undefined): boolean {
  return char === undefined || /\s/u.test(char);
}

function isDigit(char: string | undefined): boolean {
  return char !== undefined && char >= "0" && char <= "9";
}

function inlineMathAt(text: string, start: number): string | null {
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

function toHastNodes(segments: UserTextSegment[]): ElementContent[] {
  return segments.map((segment) => {
    if (segment.kind === "text") return { type: "text", value: segment.value };
    const math: ElementContent = {
      type: "element",
      tagName: segment.display ? "div" : "span",
      properties: { className: ["math", segment.display ? "math-display" : "math-inline"] },
      children: [{ type: "text", value: segment.value }],
    };
    return math;
  });
}

export function userTextHast(text: string): HastRoot {
  const root: HastRoot = { type: "root", children: toHastNodes(userTextSegments(text)) };
  return processor.runSync(root) as HastRoot;
}
