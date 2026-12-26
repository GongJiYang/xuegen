export const TITLE_SYMBOLS: Record<string, string> = {
  sqrt: "√",
  cdot: "·",
  times: "×",
  div: "÷",
  pm: "±",
  mp: "∓",
  le: "≤",
  leq: "≤",
  ge: "≥",
  geq: "≥",
  ne: "≠",
  neq: "≠",
  approx: "≈",
  infty: "∞",
  partial: "∂",
  nabla: "∇",
  sum: "∑",
  prod: "∏",
  int: "∫",
  to: "→",
  rightarrow: "→",
  leftarrow: "←",
  in: "∈",
  forall: "∀",
  exists: "∃",
  emptyset: "∅",
  cdots: "⋯",
  ldots: "…",
  dots: "…",
  alpha: "α",
  beta: "β",
  gamma: "γ",
  delta: "δ",
  epsilon: "ε",
  theta: "θ",
  lambda: "λ",
  mu: "μ",
  pi: "π",
  rho: "ρ",
  sigma: "σ",
  tau: "τ",
  phi: "φ",
  omega: "ω",
  Delta: "Δ",
  Sigma: "Σ",
  Omega: "Ω",
};

const REMOVED_COMMANDS = new Set(["displaystyle", "left", "right", " ", ",", ";", ":", "!"]);
const OPERATOR_SYMBOLS = new Set(["≥", "≤", "≠", "="]);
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

interface ParsedGroup {
  content: string;
  end: number;
}

interface CommandPiece {
  output: string;
  end: number;
  operator: boolean;
}

type ScriptPair = { lower: string | null; upper: string | null; end: number };

export function decodeEscapes(text: string): string {
  return text.replace(/\\u([0-9a-fA-F]{4})/g, (_, hex: string) =>
    String.fromCharCode(Number.parseInt(hex, 16)),
  );
}

function skipWhitespace(text: string, start: number): number {
  let index = start;
  while (index < text.length && /\s/.test(text[index] ?? "")) index += 1;
  return index;
}

function readGroup(text: string, start: number): ParsedGroup | null {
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

function readCommand(text: string, start: number): { name: string; end: number } {
  const first = text[start + 1] ?? "";
  if (first === "") return { name: "", end: start + 1 };
  if (!/[A-Za-z]/.test(first)) return { name: first, end: start + 2 };
  let end = start + 2;
  while (end < text.length && /[A-Za-z]/.test(text[end] ?? "")) end += 1;
  return { name: text.slice(start + 1, end), end };
}

function appendSpacedOperator(out: string, symbol: string): string {
  return `${out.replace(/[ \t]+$/, "")} ${symbol} `;
}

function hasTopLevelOperator(text: string): boolean {
  let depth = 0;
  for (const char of text) {
    if (char === "(" || char === "[" || char === "{") depth += 1;
    else if (char === ")" || char === "]" || char === "}") depth = Math.max(0, depth - 1);
    else if (depth === 0 && (char === "+" || char === "-" || char === "=")) return true;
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
  const numeratorText = hasTopLevelOperator(numerator) ? `(${numerator})` : numerator;
  const denominatorText = [...denominator].length > 1 ? `(${denominator})` : denominator;
  return {
    output: `${numeratorText}/${denominatorText}`,
    end: denominatorGroup.end,
    operator: false,
  };
}

function readScripts(text: string, start: number): ScriptPair {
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

function convertGroupCommand(
  name: string,
  text: string,
  end: number,
  spaceOperators: boolean,
): CommandPiece {
  const group = readGroup(text, end);
  if (group === null) return { output: name === "sqrt" ? "√" : "", end, operator: false };
  const content =
    name === "sqrt"
      ? `√${convertExpression(group.content.trim(), spaceOperators)}`
      : group.content.replace(/[{}]/g, "");
  return { output: content, end: group.end, operator: false };
}

function convertCommand(text: string, start: number, spaceOperators: boolean): CommandPiece {
  const { name, end } = readCommand(text, start);
  if (REMOVED_COMMANDS.has(name)) return { output: "", end, operator: false };
  if (name === "text" || name === "mathrm" || name === "sqrt") {
    return convertGroupCommand(name, text, end, spaceOperators);
  }
  if (name === "frac" || name === "dfrac" || name === "tfrac") {
    const fraction = convertFraction(text, end, spaceOperators);
    if (fraction !== null) return fraction;
  }
  if (name === "sum" || name === "prod") return convertBigOperator(name, text, end);
  const symbol = TITLE_SYMBOLS[name];
  if (symbol !== undefined) {
    return { output: symbol, end, operator: spaceOperators && OPERATOR_SYMBOLS.has(symbol) };
  }
  return { output: name, end, operator: false };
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

function convertExpression(input: string, spaceOperators: boolean): string {
  let out = "";
  let index = 0;
  while (index < input.length) {
    const char = input[index] ?? "";
    if (char === "\\") {
      const piece = convertCommand(input, index, spaceOperators);
      if (piece.operator) {
        out = appendSpacedOperator(out, piece.output);
        index = skipWhitespace(input, piece.end);
      } else {
        out += piece.output;
        index = piece.end;
      }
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

export function plainMath(text: string): string {
  const decoded = decodeEscapes(text);
  let out = "";
  let index = 0;
  while (index < decoded.length) {
    if (decoded[index] === "$") {
      const double = decoded.startsWith("$$", index);
      const openLength = double ? 2 : 1;
      const close = findDollarClose(decoded, index + openLength, double);
      if (close !== -1) {
        const inner = decoded.slice(index + openLength, close);
        out += convertExpression(inner.trim(), true);
        index = close + openLength;
        continue;
      }
    }
    out += decoded[index] ?? "";
    index += 1;
  }
  return out;
}
