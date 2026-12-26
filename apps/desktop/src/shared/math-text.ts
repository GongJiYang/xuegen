import { convertExpression } from "./math-convert.js";
import { fixDoubledSlashes, userTextSegments } from "./math-segments.js";

export { TITLE_SYMBOLS } from "./math-symbols.js";

export function decodeEscapes(text: string): string {
  return text.replace(/\\u([0-9a-fA-F]{4})/g, (_, hex: string) =>
    String.fromCharCode(Number.parseInt(hex, 16)),
  );
}

export function plainMath(text: string): string {
  const segments = userTextSegments(decodeEscapes(text));
  return segments
    .map((segment) =>
      segment.kind === "text"
        ? segment.value
        : convertExpression(fixDoubledSlashes(segment.value.trim()), true).trim(),
    )
    .join("");
}
