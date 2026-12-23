import { extractJson } from "../route-read.js";

const LATEX_ESCAPE_COMMANDS = new Set([
  "neq", "nabla", "nu", "not", "ne", "ni", "neg", "newline", "notin",
  "times", "theta", "to", "top", "text", "textbf", "textit", "texttt", "tau", "tan", "tilde", "triangle",
  "beta", "bar", "big", "binom", "bmod", "boldsymbol", "bullet",
  "frac", "forall", "flat",
  "rho", "rightarrow", "right", "rangle", "rceil", "rfloor",
]);

interface CodeState {
  fence: boolean;
  inline: boolean;
}

function readWord(text: string, start: number): string {
  let end = start;
  while (end < text.length && /[A-Za-z]/.test(text[end] ?? "")) end += 1;
  return text.slice(start, end);
}

function toggleCode(state: CodeState, run: number): void {
  if (run >= 3) {
    if (!state.inline) state.fence = !state.fence;
    return;
  }
  if (!state.fence) state.inline = !state.inline;
}

function backtickRun(text: string, start: number): number {
  let run = 0;
  while (text[start + run] === "`") run += 1;
  return run;
}

export function repairLatexJson(text: string): string {
  let out = "";
  let inString = false;
  const code: CodeState = { fence: false, inline: false };
  for (let index = 0; index < text.length; index += 1) {
    const char = text[index] ?? "";
    if (!inString) {
      out += char;
      if (char === '"') {
        inString = true;
        code.fence = false;
        code.inline = false;
      }
      continue;
    }
    if (char === '"') {
      out += char;
      inString = false;
      code.fence = false;
      code.inline = false;
      continue;
    }
    if (char === "`") {
      const run = backtickRun(text, index);
      out += text.slice(index, index + run);
      toggleCode(code, run);
      index += run - 1;
      continue;
    }
    if (char !== "\\") {
      out += char;
      continue;
    }
    const next = text[index + 1];
    if (next === undefined) {
      out += "\\\\";
      continue;
    }
    if (next === '"' || next === "\\" || next === "/") {
      out += `\\${next}`;
      index += 1;
      continue;
    }
    if (next === "b" || next === "f" || next === "n" || next === "r" || next === "t") {
      const word = readWord(text, index + 1);
      const isLatex = !(code.fence || code.inline) && LATEX_ESCAPE_COMMANDS.has(word);
      out += isLatex ? `\\\\${next}` : `\\${next}`;
      index += 1;
      continue;
    }
    if (next === "u") {
      const hex = text.slice(index + 2, index + 6);
      if (/^[0-9a-fA-F]{4}$/.test(hex)) out += `\\${next}`;
      else out += "\\\\u";
      index += 1;
      continue;
    }
    out += `\\\\${next}`;
    index += 1;
  }
  return out;
}

export function fixLiteralNewlines(text: string): string {
  let out = "";
  let index = 0;
  const code: CodeState = { fence: false, inline: false };
  while (index < text.length) {
    const char = text[index] ?? "";
    if (char === "`") {
      const run = backtickRun(text, index);
      out += text.slice(index, index + run);
      toggleCode(code, run);
      index += run;
      continue;
    }
    if (char === "\\" && text[index + 1] === "n") {
      const after = text[index + 2];
      if (after !== undefined && /[A-Za-z]/.test(after)) {
        const word = readWord(text, index + 1);
        if (code.fence || code.inline || !LATEX_ESCAPE_COMMANDS.has(word)) {
          out += "\n";
          index += 2;
          continue;
        }
      }
    }
    out += char;
    index += 1;
  }
  return out;
}

export function parseRepairedJson(raw: string): { ok: true; value: unknown } | { ok: false; reason: string } {
  const json = extractJson(raw);
  if (json === null) return { ok: false, reason: "没有读出 JSON" };
  try {
    return { ok: true, value: JSON.parse(repairLatexJson(json)) };
  } catch {
    return { ok: false, reason: "JSON 不合法" };
  }
}
