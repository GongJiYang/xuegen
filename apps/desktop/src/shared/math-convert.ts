import { TITLE_SYMBOLS } from "./math-symbols.js";
import {
  readCommand,
  readGroup,
  readScripts,
  skipWhitespace,
  type CommandPiece,
} from "./math-parse.js";

const REMOVED_COMMANDS = new Set(["displaystyle", "left", "right", " ", ",", ";", ":", "!"]);
const OPERATOR_SYMBOLS = new Set([
  "≥",
  "≤",
  "≠",
  "=",
  "≡",
  "⇒",
  "⇔",
  "↔",
  "⊆",
  "⊂",
  "⊇",
  "⊃",
  "∈",
  "∉",
  "∪",
  "∩",
  "∧",
  "∨",
  "→",
  "≈",
  "∖",
]);
const SPACED_COMMANDS = new Set(["bmod", "mid"]);
const KEEP_GROUP_COMMANDS = new Set(["text", "mathrm", "mathcal", "mathbf", "mathit", "operatorname"]);
const UNARY_COMMANDS = new Set(["lnot", "neg"]);
const OPEN_DELIMITERS = new Set(["lfloor", "lceil"]);
const CLOSE_DELIMITERS = new Set(["rfloor", "rceil"]);
const SPACE_COMMANDS = new Set(["quad", "qquad"]);
const WORD_COMMANDS = new Set(["log", "ln", "sin", "cos", "tan", "max", "min", "gcd", "lim"]);
const BLACKBOARD: Record<string, string> = {
  R: "ℝ",
  N: "ℕ",
  Z: "ℤ",
  Q: "ℚ",
  C: "ℂ",
  P: "ℙ",
};
const SUPERSCRIPTS: Record<string, string> = {
  "0": "⁰",
  "1": "¹",
  "2": "²",
  "3": "³",
  "4": "⁴",
  "5": "⁵",
  "6": "⁶",
  "7": "⁷",
  "8": "⁸",
  "9": "⁹",
  n: "ⁿ",
};

function appendSpacedOperator(out: string, symbol: string): string {
  return `${out.replace(/[ \t]+$/, "")} ${symbol} `;
}

function isAlnum(char: string | undefined): boolean {
  return char !== undefined && /[\p{L}\p{N}]/u.test(char);
}

function hasTopLevel(text: string, includeSpace: boolean): boolean {
  let depth = 0;
  for (const char of text) {
    if (char === "(" || char === "[" || char === "{") depth += 1;
    else if (char === ")" || char === "]" || char === "}") depth = Math.max(0, depth - 1);
    else if (depth === 0) {
      if ("+-=/".includes(char)) return true;
      if (includeSpace && /\s/u.test(char)) return true;
    }
  }
  return false;
}

function convertFraction(
  text: string,
  start: number,
  spaceOperators: boolean,
): CommandPiece | null {
  const numeratorGroup = readGroup(text, start);
  if (numeratorGroup === null) return null;
  const denominatorGroup = readGroup(text, numeratorGroup.end);
  if (denominatorGroup === null) return null;
  const numerator = convertExpression(numeratorGroup.content.trim(), spaceOperators);
  const denominator = convertExpression(denominatorGroup.content.trim(), spaceOperators);
  const numeratorText = hasTopLevel(numerator, false) ? `(${numerator})` : numerator;
  const denominatorText = [...denominator].length > 1 ? `(${denominator})` : denominator;
  return {
    output: `${numeratorText}/${denominatorText}`,
    end: denominatorGroup.end,
    operator: false,
  };
}

function convertBigOperator(name: string, text: string, start: number): CommandPiece {
  const scripts = readScripts(text, start);
  const symbol = name === "sum" ? "∑" : "∏";
  const lower = scripts.lower === null ? null : convertExpression(scripts.lower.trim(), false);
  const upper = scripts.upper === null ? null : convertExpression(scripts.upper.trim(), false);
  let output = symbol;
  if (lower !== null && upper !== null) output = `${symbol}(${lower}…${upper})`;
  else if (lower !== null) output = `${symbol}(${lower})`;
  else if (upper !== null) output = `${symbol}(${upper})`;
  return { output, end: scripts.end, operator: false };
}

function convertKeepGroup(text: string, end: number): CommandPiece {
  const group = readGroup(text, end);
  if (group === null) return { output: "", end, operator: false };
  const output = group.content.replace(/[{}]/g, "");
  return { output, end: group.end, operator: false };
}

function convertBlackboard(text: string, end: number): CommandPiece {
  const group = readGroup(text, end);
  if (group === null) return { output: "", end, operator: false };
  const letters = group.content.trim().replace(/[{}]/g, "");
  const output = [...letters].map((char) => BLACKBOARD[char] ?? char).join("");
  return { output, end: group.end, operator: false };
}

function convertSqrt(text: string, end: number, spaceOperators: boolean): CommandPiece {
  const group = readGroup(text, end);
  if (group === null) return { output: "√", end, operator: false };
  const content = convertExpression(group.content.trim(), spaceOperators);
  const output = hasTopLevel(content, true) ? `√(${content})` : `√${content}`;
  return { output, end: group.end, operator: false };
}

function convertCommand(text: string, start: number, spaceOperators: boolean): CommandPiece {
  const { name, end } = readCommand(text, start);
  if (REMOVED_COMMANDS.has(name)) return { output: "", end, operator: false };
  if (name === "mathbb") return convertBlackboard(text, end);
  if (KEEP_GROUP_COMMANDS.has(name)) return convertKeepGroup(text, end);
  if (name === "sqrt") return convertSqrt(text, end, spaceOperators);
  if (name === "frac" || name === "dfrac" || name === "tfrac") {
    const fraction = convertFraction(text, end, spaceOperators);
    if (fraction !== null) return fraction;
  }
  if (name === "sum" || name === "prod") return convertBigOperator(name, text, end);
  if (WORD_COMMANDS.has(name)) {
    return { output: TITLE_SYMBOLS[name] ?? name, end, operator: false, word: true };
  }
  if (UNARY_COMMANDS.has(name)) {
    return { output: TITLE_SYMBOLS[name] ?? "", end: skipWhitespace(text, end), operator: false };
  }
  if (OPEN_DELIMITERS.has(name)) {
    return { output: TITLE_SYMBOLS[name] ?? "", end: skipWhitespace(text, end), operator: false };
  }
  if (CLOSE_DELIMITERS.has(name)) {
    return { output: TITLE_SYMBOLS[name] ?? "", end, operator: false, trimBefore: true };
  }
  if (SPACE_COMMANDS.has(name)) {
    return { output: TITLE_SYMBOLS[name] ?? " ", end, operator: false, space: true };
  }
  const symbol = TITLE_SYMBOLS[name];
  if (symbol !== undefined) {
    const operator = spaceOperators && (OPERATOR_SYMBOLS.has(symbol) || SPACED_COMMANDS.has(name));
    return { output: symbol, end, operator };
  }
  return { output: name, end, operator: false };
}

function appendPiece(
  out: string,
  piece: CommandPiece,
  input: string,
): { out: string; index: number } {
  if (piece.operator) {
    return { out: appendSpacedOperator(out, piece.output), index: skipWhitespace(input, piece.end) };
  }
  if (piece.space) {
    return { out: `${out.replace(/[ \t]+$/, "")} `, index: skipWhitespace(input, piece.end) };
  }
  if (piece.word) {
    const before = isAlnum(out.slice(-1)) ? " " : "";
    const after = isAlnum(input[piece.end]) ? " " : "";
    return { out: `${out}${before}${piece.output}${after}`, index: piece.end };
  }
  const trimmed = piece.trimBefore ? out.replace(/[ \t]+$/, "") : out;
  return { out: `${trimmed}${piece.output}`, index: piece.end };
}

function formatScript(content: string, marker: string): string {
  const chars = [...content];
  if (chars.length === 0) return marker;
  if (marker === "^") {
    if (chars.length === 1) {
      const char = chars[0] ?? "";
      return SUPERSCRIPTS[char] ?? `^${char}`;
    }
    return `^(${content})`;
  }
  if (chars.length === 1) return `_${content}`;
  return `_(${content})`;
}

export function convertExpression(input: string, spaceOperators: boolean): string {
  let out = "";
  let index = 0;
  while (index < input.length) {
    const char = input[index] ?? "";
    if (char === "\\") {
      const applied = appendPiece(out, convertCommand(input, index, spaceOperators), input);
      out = applied.out;
      index = applied.index;
      continue;
    }
    if (char === "^" || char === "_") {
      const group = readGroup(input, index + 1);
      if (group !== null) {
        const content = convertExpression(group.content.trim(), false);
        out += formatScript(content, char);
        index = group.end;
        continue;
      }
    }
    if (char === "{" || char === "}") {
      index += 1;
      continue;
    }
    if (spaceOperators && OPERATOR_SYMBOLS.has(char)) {
      out = appendSpacedOperator(out, char);
      index = skipWhitespace(input, index + 1);
      continue;
    }
    out += char;
    index += 1;
  }
  return out;
}
