import type { Root as HastRoot } from "hast";
import type { Root as MdastRoot } from "mdast";
import type { Processor } from "unified";
import type { VFile } from "vfile";
import { plainMath } from "../../../shared/math-text.js";
import { createMarkdownProcessor } from "./markdown-to-hast.js";
import { prepareNoteSource } from "./note-markdown-source.js";

const NOTE_DISABLED = ["htmlFlow", "htmlText", "codeIndented", "setextUnderline"];

const SINGLE_LINE_DISABLED = [
  ...NOTE_DISABLED,
  "codeFenced",
  "headingAtx",
  "thematicBreak",
  "blockQuote",
  "list",
  "definition",
  "mathFlow",
  "gfmFootnoteDefinition",
  "gfmFootnoteCall",
  "table",
];

const BLOCK_TAGS = new Set([
  "blockquote",
  "div",
  "figcaption",
  "figure",
  "h1",
  "h2",
  "h3",
  "h4",
  "h5",
  "h6",
  "hr",
  "li",
  "ol",
  "p",
  "pre",
  "table",
  "tbody",
  "td",
  "tfoot",
  "th",
  "thead",
  "tr",
  "ul",
]);

export type ParsedNote = { tree: HastRoot; plain: string };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function isParent(value: unknown): value is { type: string; children: unknown[] } {
  return isRecord(value) && typeof value.type === "string" && Array.isArray(value.children);
}

function isAsciiAlnum(char: string | undefined): boolean {
  if (char === undefined) return false;
  return (char >= "A" && char <= "Z") || (char >= "a" && char <= "z") || (char >= "0" && char <= "9");
}

function nodeSpan(node: Record<string, unknown>): { start: number; end: number } | null {
  const position = node.position;
  if (!isRecord(position)) return null;
  const start = position.start;
  const end = position.end;
  if (!isRecord(start) || !isRecord(end)) return null;
  if (typeof start.offset !== "number" || typeof end.offset !== "number") return null;
  return { start: start.offset, end: end.offset };
}

function literalDelimiters(node: unknown, source: string): { prefix: string; suffix: string } | null {
  if (!isRecord(node) || (node.type !== "emphasis" && node.type !== "strong")) return null;
  const span = nodeSpan(node);
  if (span === null) return null;
  const raw = source.slice(span.start, span.end);
  const marker = node.type === "strong" ? "**" : "*";
  if (raw.startsWith("_")) {
    const delimiter = node.type === "strong" ? "__" : "_";
    return { prefix: delimiter, suffix: delimiter };
  }
  if (raw.startsWith("*")) {
    const before = source[span.start - 1];
    const after = source[span.start + marker.length];
    if (isAsciiAlnum(before) && isAsciiAlnum(after)) return { prefix: marker, suffix: marker };
  }
  return null;
}

function rewriteDelimiters(parent: { children: unknown[] }, source: string): void {
  const next: unknown[] = [];
  for (const child of parent.children) {
    if (!isParent(child)) {
      next.push(child);
      continue;
    }
    rewriteDelimiters(child, source);
    const delimiters = literalDelimiters(child, source);
    if (delimiters === null) {
      next.push(child);
      continue;
    }
    next.push(
      { type: "text", value: delimiters.prefix },
      ...child.children,
      { type: "text", value: delimiters.suffix },
    );
  }
  parent.children = next;
}

function splitBreaks(parent: { children: unknown[] }): void {
  const next: unknown[] = [];
  for (const child of parent.children) {
    if (isRecord(child) && child.type === "text" && typeof child.value === "string" && child.value.includes("\n")) {
      const parts = child.value.split("\n");
      for (let index = 0; index < parts.length; index += 1) {
        if (index > 0) next.push({ type: "break" });
        const part = parts[index] ?? "";
        if (part !== "") next.push({ type: "text", value: part });
      }
      continue;
    }
    if (isParent(child)) splitBreaks(child);
    next.push(child);
  }
  parent.children = next;
}

function remarkNoteSyntax(disabled: readonly string[]) {
  return function (this: Processor): void {
    const data = this.data() as { micromarkExtensions?: unknown[] };
    const extensions = data.micromarkExtensions ?? (data.micromarkExtensions = []);
    extensions.push({ disable: { null: [...disabled] } });
  };
}

function remarkNoteRewrite() {
  return (tree: MdastRoot, file: VFile): void => {
    const source = typeof file.value === "string" ? file.value : "";
    if (source !== "") rewriteDelimiters(tree, source);
    splitBreaks(tree);
  };
}

function hasClassToken(node: Record<string, unknown>, name: string): boolean {
  const properties = node.properties;
  if (!isRecord(properties)) return false;
  const classes = properties.className;
  return Array.isArray(classes) && classes.includes(name);
}

function textContent(node: unknown): string {
  if (!isRecord(node)) return "";
  if (node.type === "text" && typeof node.value === "string") return node.value;
  if (!Array.isArray(node.children)) return "";
  return node.children.map(textContent).join("");
}

function findAnnotation(node: unknown): string | null {
  if (!isRecord(node)) return null;
  if (node.type === "element" && node.tagName === "annotation") return textContent(node);
  if (!Array.isArray(node.children)) return null;
  for (const child of node.children) {
    const found = findAnnotation(child);
    if (found !== null) return found;
  }
  return null;
}

function appendPlain(node: unknown, out: string[]): void {
  if (!isRecord(node)) return;
  if (node.type === "text" && typeof node.value === "string") {
    out.push(node.value);
    return;
  }
  if (node.type === "element") {
    if (hasClassToken(node, "katex")) {
      const tex = findAnnotation(node);
      if (tex !== null) {
        out.push(plainMath(`$$${tex}$$`));
        return;
      }
    }
    const tagName = typeof node.tagName === "string" ? node.tagName : "";
    if (tagName === "br") {
      out.push(" ");
      return;
    }
    if (BLOCK_TAGS.has(tagName)) out.push(" ");
    if (Array.isArray(node.children)) for (const child of node.children) appendPlain(child, out);
    if (BLOCK_TAGS.has(tagName)) out.push(" ");
    return;
  }
  if (Array.isArray(node.children)) for (const child of node.children) appendPlain(child, out);
}

function plainFromHast(tree: HastRoot): string {
  const chunks: string[] = [];
  appendPlain(tree, chunks);
  return chunks.join("").replace(/\s+/gu, " ").trim();
}

function buildNoteProcessor(singleLine: boolean): Processor<MdastRoot, MdastRoot, HastRoot> {
  return createMarkdownProcessor({
    singleLineDisplayMath: !singleLine,
    extraRemarkPlugins: [
      remarkNoteSyntax(singleLine ? SINGLE_LINE_DISABLED : NOTE_DISABLED),
      remarkNoteRewrite,
    ],
  }).freeze();
}

const fullNoteProcessor = buildNoteProcessor(false);
const singleLineNoteProcessor = buildNoteProcessor(true);

export function parseNote(text: string, singleLine: boolean): ParsedNote {
  const source = prepareNoteSource(text, singleLine);
  const processor = singleLine ? singleLineNoteProcessor : fullNoteProcessor;
  const tree = processor.runSync(processor.parse(source), source) as HastRoot;
  return { tree, plain: plainFromHast(tree) };
}
