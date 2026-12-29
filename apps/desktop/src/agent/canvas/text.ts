import { userTextSegments } from "../../shared/math-segments.js";
import { TITLE_SYMBOLS, decodeEscapes, plainMath } from "../../shared/math-text.js";

const TEXT_TTT_OPEN = "\\texttt{";
const ESCAPED_CHARS = new Set(["{", "}", "$", "_"]);

interface ParsedTexttt {
  content: string;
  end: number;
}

function parseTextttAt(text: string, start: number): ParsedTexttt | null {
  if (!text.startsWith(TEXT_TTT_OPEN, start)) return null;
  let depth = 1;
  let index = start + TEXT_TTT_OPEN.length;
  while (index < text.length) {
    const char = text[index] ?? "";
    if (char === "\\") {
      if (index + 1 >= text.length) return null;
      index += 2;
      continue;
    }
    if (char === "{") {
      depth += 1;
      index += 1;
      continue;
    }
    if (char === "}") {
      depth -= 1;
      if (depth === 0) {
        return { content: text.slice(start + TEXT_TTT_OPEN.length, index), end: index + 1 };
      }
      index += 1;
      continue;
    }
    index += 1;
  }
  return null;
}

function unescapeTexttt(content: string): string {
  let out = "";
  for (let index = 0; index < content.length; index += 1) {
    const char = content[index] ?? "";
    if (char === "\\" && ESCAPED_CHARS.has(content[index + 1] ?? "")) {
      out += content[index + 1] ?? "";
      index += 1;
      continue;
    }
    out += char;
  }
  return out;
}

function inlineCode(content: string): string {
  const runs = content.match(/`+/g) ?? [];
  const longest = runs.reduce((max, run) => Math.max(max, run.length), 0);
  const fence = "`".repeat(longest + 1);
  const pad = content.startsWith("`") || content.endsWith("`") ? " " : "";
  return `${fence}${pad}${content}${pad}${fence}`;
}

function codeFor(content: string, block: boolean): string {
  if (!block || !content.includes("\n")) return inlineCode(content);
  const runs = content.match(/`+/g) ?? [];
  const longest = runs.reduce((max, run) => Math.max(max, run.length), 0);
  const fence = "`".repeat(Math.max(3, longest + 1));
  return `${fence}\n${content}\n${fence}`;
}

function findMathClose(text: string, start: number, double: boolean): number {
  for (let index = start; index < text.length; index += 1) {
    const char = text[index] ?? "";
    if (char === "\\") {
      index += 1;
      continue;
    }
    if (double) {
      if (char === "$" && text[index + 1] === "$") return index;
      continue;
    }
    if (char === "$") return index;
  }
  return -1;
}

function exactTextttContent(inner: string): string | null {
  const parsed = parseTextttAt(inner, 0);
  if (parsed === null || parsed.end !== inner.length) return null;
  if (parsed.content.includes(TEXT_TTT_OPEN)) return null;
  return unescapeTexttt(parsed.content);
}

export function fixTextttCode(text: string): string {
  let out = "";
  let index = 0;
  while (index < text.length) {
    if (text[index] === "$") {
      const double = text.startsWith("$$", index);
      const openLength = double ? 2 : 1;
      const close = findMathClose(text, index + openLength, double);
      if (close !== -1) {
        const inner = text.slice(index + openLength, close);
        const content = exactTextttContent(inner);
        out += content === null ? text.slice(index, close + openLength) : codeFor(content, double);
        index = close + openLength;
        continue;
      }
    }
    if (text.startsWith(TEXT_TTT_OPEN, index)) {
      const parsed = parseTextttAt(text, index);
      if (parsed !== null && !parsed.content.includes(TEXT_TTT_OPEN)) {
        out += codeFor(unescapeTexttt(parsed.content), false);
        index = parsed.end;
        continue;
      }
    }
    out += text[index] ?? "";
    index += 1;
  }
  return out;
}

export function trimCheckAnswer(check: string): string {
  const first = check.indexOf("？");
  if (first === -1) return check;
  const tail = check.slice(first + 1);
  if ([...tail.replace(/\s/g, "")].length <= 6) return check;
  const last = check.lastIndexOf("？");
  if (last < first) return check;
  return check.slice(0, last + 1).trim();
}

export function visibleChars(text: string): number {
  const withoutBlocks = text.replace(/```[\s\S]*?```|~~~[\s\S]*?~~~/g, "");
  return [...withoutBlocks.replace(/\s/g, "")].length;
}

export function cardVisibleLength(paragraphs: readonly string[]): number {
  let total = 0;
  for (const paragraph of paragraphs) total += visibleChars(paragraph);
  return total;
}

export function cardLengthProblem(paragraphs: readonly string[]): string | null {
  const total = cardVisibleLength(paragraphs);
  if (total <= 560) return null;
  return `现在 ${total} 字，压到 450 字以内；一张卡只讲一件事`;
}

interface CodeScan {
  fence: boolean;
  inline: boolean;
}

function toggleCode(scan: CodeScan, char: string, run: number): void {
  if (run >= 3) {
    if (!scan.inline) scan.fence = !scan.fence;
    return;
  }
  if (char === "`" && !scan.fence) scan.inline = !scan.inline;
}

function findClose(text: string, start: number, close: string): number {
  for (let index = start; index < text.length; index += 1) {
    if (text[index] === "\\") {
      if (text.startsWith(close, index)) return index;
      index += 1;
      continue;
    }
    if (text.startsWith(close, index)) return index;
  }
  return -1;
}

function findDollarClose(text: string, start: number, double: boolean): number {
  for (let index = start; index < text.length; index += 1) {
    const char = text[index] ?? "";
    if (char === "\\") {
      index += 1;
      continue;
    }
    if (double) {
      if (char === "$" && text[index + 1] === "$") return index;
      continue;
    }
    if (char === "$") return index;
  }
  return -1;
}

function convertMath(text: string, inlineDisplay: boolean): string[] {
  const parts: string[] = [];
  let current = "";
  let hadBlock = false;
  let index = 0;
  const scan: CodeScan = { fence: false, inline: false };
  while (index < text.length) {
    const char = text[index] ?? "";
    if (char === "`" || text.startsWith("~~~", index)) {
      let run = 0;
      while (text[index + run] === char) run += 1;
      const segment = text.slice(index, index + run);
      current += segment;
      toggleCode(scan, char, run);
      index += run;
      continue;
    }
    if (scan.fence || scan.inline) {
      current += char;
      index += 1;
      continue;
    }
    if (char === "$") {
      const double = text.startsWith("$$", index);
      const openLength = double ? 2 : 1;
      const close = findDollarClose(text, index + openLength, double);
      if (close !== -1) {
        current += text.slice(index, close + openLength);
        index = close + openLength;
        continue;
      }
    }
    if (text.startsWith("\\(", index)) {
      const close = findClose(text, index + 2, "\\)");
      if (close !== -1) {
        const inner = text.slice(index + 2, close).trim();
        current += `$${inner}$`;
        index = close + 2;
        continue;
      }
    }
    if (text.startsWith("\\[", index)) {
      const close = findClose(text, index + 2, "\\]");
      if (close !== -1) {
        const inner = text.slice(index + 2, close).trim();
        if (inlineDisplay) {
          current += `$${inner}$`;
        } else {
          const before = current.trim();
          if (before !== "") parts.push(before);
          parts.push(`$$${inner}$$`);
          current = "";
          hadBlock = true;
        }
        index = close + 2;
        continue;
      }
    }
    current += char;
    index += 1;
  }
  if (hadBlock) {
    const tail = current.trim();
    if (tail !== "") parts.push(tail);
    return parts;
  }
  if (current !== "") parts.push(current);
  return parts;
}

export function normalizeMathParagraphs(paragraphs: readonly string[]): string[] {
  const split = paragraphs.flatMap((paragraph) => convertMath(paragraph, false));
  if (split.length <= 8) return split;
  return paragraphs.flatMap((paragraph) => convertMath(paragraph, true));
}

function cleanTitleText(text: string): string {
  let out = text.replace(/\\\(|\\\)|\\\[|\\\]/g, "");
  let previous = "";
  while (previous !== out) {
    previous = out;
    out = out.replace(/\\frac\s*\{([^{}]*)\}\s*\{([^{}]*)\}/g, "$1/$2");
  }
  out = out.replace(/\\([A-Za-z]+)/g, (_, name: string) => TITLE_SYMBOLS[name] ?? "");
  out = out.replace(/\\[ ,;:!]/g, "");
  out = out.replace(/[{}]/g, "");
  return out;
}

export function cleanCardTitle(title: string): string {
  const decoded = decodeEscapes(title);
  const segments = userTextSegments(decoded);
  let out = segments
    .map((segment) => {
      if (segment.kind === "text") return cleanTitleText(segment.value);
      const delimiter = segment.display ? "$$" : "$";
      return plainMath(`${delimiter}${segment.value}${delimiter}`);
    })
    .join("");
  out = out.replace(/√\s+/g, "√");
  out = out.replace(/\s+/g, " ").trim();
  return out === "" ? title.trim() : out;
}

const REWRITE_PATTERNS = [
  /(?:^|[，。；：！？!?…;,\s])(?:哦|哎|啊|呀|嗯)?不对(?![：:？?吗称应等齐])/,
  /(?:^|[，。；：！？!?…;,\s])(?:哦|哎|啊|呀|嗯)?(?:等等|等一下|慢着)(?=[，,！!…])/,
  /(?:^|[，。；：！？!?…;,\s])(?:我(?:刚才|刚刚|前面|上面|这里)?|刚才|刚刚|前面|上面|这里)?(?:说错|算错|写错|搞错|想错|看错|记错)了/,
  /(?:^|[。；！？!?…;\n])\s*重新算(?=[，,：:一])/,
];

function proseOf(text: string): string {
  const noCode = text
    .replace(/```[\s\S]*?```|~~~[\s\S]*?~~~/g, " ")
    .replace(/`+[^`\n]*`+/g, " ")
    .replace(/\\\([\s\S]*?\\\)|\\\[[\s\S]*?\\\]/g, " ");
  return userTextSegments(noCode)
    .flatMap((segment) => (segment.kind === "text" ? [segment.value] : []))
    .join("");
}

export function selfCorrectionProblem(text: string): string | null {
  const prose = proseOf(text);
  return REWRITE_PATTERNS.some((pattern) => pattern.test(prose))
    ? "不要写改口：发现写错了就直接写对的，不留改口"
    : null;
}
