import { useMemo, type JSX } from "react";
import type { Element, ElementContent, Root as HastRoot, RootContent } from "hast";
import { decodeEscapes } from "@shared/math-text.js";
import { userTextSegments, type UserTextSegment } from "@shared/math-segments.js";
import { markdownToHastCached } from "../../core/content/markdown-cache.js";
import { hastToReact } from "../../core/content/hast-react.js";
import { typesetHast } from "../../core/content/typeset.js";
import { userTextHastFromSegments } from "../../core/content/user-text.js";

const TYPESET_CLASSES = { glue: "bear-glue", number: "bear-num" };
const BLOCK_TAGS = new Set([
  "p",
  "div",
  "blockquote",
  "ul",
  "ol",
  "li",
  "pre",
  "h1",
  "h2",
  "h3",
  "h4",
  "h5",
  "h6",
  "table",
  "thead",
  "tbody",
  "tfoot",
  "tr",
  "td",
  "th",
  "hr",
]);

function inlineSegments(text: string): UserTextSegment[] {
  return userTextSegments(decodeEscapes(text)).map((segment) =>
    segment.kind === "text"
      ? segment
      : {
          kind: "math",
          value: segment.value.replace(/\\displaystyle(?![A-Za-z])/g, ""),
          display: false,
        },
  );
}

function wrapInSpan(children: ElementContent[]): HastRoot {
  return {
    type: "root",
    children: [
      {
        type: "element",
        tagName: "span",
        properties: {},
        children,
      },
    ],
  };
}

function classList(element: Element): string[] {
  const raw: unknown = element.properties?.className;
  if (Array.isArray(raw)) return raw.map(String);
  if (typeof raw === "string") return raw.split(/\s+/).filter(Boolean);
  return [];
}

function hasClass(element: Element, name: string): boolean {
  return classList(element).includes(name);
}

function collapseWhitespace(value: string): string {
  return value.replace(/\s+/g, " ");
}

function isBlockElement(element: Element): boolean {
  return BLOCK_TAGS.has(element.tagName);
}

function hasBlockChild(element: Element): boolean {
  return element.children.some(
    (child) => child.type === "element" && isBlockElement(child),
  );
}

function trimChunk(chunk: readonly ElementContent[]): ElementContent[] {
  const out = [...chunk];
  while (out.length > 0) {
    const first = out[0];
    if (first?.type !== "text") break;
    const value = first.value.replace(/^\s+/, "");
    if (value === "") {
      out.shift();
      continue;
    }
    if (value !== first.value) out[0] = { ...first, value };
    break;
  }
  while (out.length > 0) {
    const last = out[out.length - 1];
    if (last?.type !== "text") break;
    const value = last.value.replace(/\s+$/, "");
    if (value === "") {
      out.pop();
      continue;
    }
    if (value !== last.value) out[out.length - 1] = { ...last, value };
    break;
  }
  return out;
}

function joinChunks(chunks: readonly ElementContent[][]): ElementContent[] {
  const out: ElementContent[] = [];
  for (const chunk of chunks) {
    const trimmed = trimChunk(chunk);
    if (trimmed.length === 0) continue;
    if (out.length > 0) out.push({ type: "text", value: " " });
    out.push(...trimmed);
  }
  return out;
}

function flattenInline(nodes: readonly RootContent[]): ElementContent[] {
  const out: ElementContent[] = [];
  for (const node of nodes) {
    if (node.type === "text") {
      out.push({ ...node, value: collapseWhitespace(node.value) });
      continue;
    }
    if (node.type !== "element") continue;
    if (node.tagName === "a") {
      out.push(...flattenInline(node.children));
      continue;
    }
    if (node.tagName === "br") {
      out.push({ type: "text", value: " " });
      continue;
    }
    if (hasClass(node, "katex-display")) {
      out.push(...flattenInline(node.children));
      continue;
    }
    if (hasClass(node, "katex")) {
      out.push(node);
      continue;
    }
    if (isBlockElement(node)) {
      const inner = blockContent(node);
      if (inner.length > 0) {
        if (out.length > 0) out.push({ type: "text", value: " " });
        out.push(...inner);
      }
      continue;
    }
    out.push({ ...node, children: flattenInline(node.children) });
  }
  return out;
}

function blockContent(element: Element): ElementContent[] {
  if (!hasBlockChild(element)) return flattenInline(element.children);
  return flattenBlocks(element.children);
}

function flattenBlocks(nodes: readonly RootContent[]): ElementContent[] {
  const chunks: ElementContent[][] = [];
  for (const node of nodes) {
    if (node.type === "text") {
      const value = collapseWhitespace(node.value);
      if (value.trim() === "") continue;
      chunks.push([{ ...node, value }]);
      continue;
    }
    if (node.type !== "element") continue;
    if (isBlockElement(node)) {
      const inner = blockContent(node);
      if (inner.length > 0) chunks.push(inner);
      continue;
    }
    const inner = flattenInline([node]);
    if (inner.length > 0) chunks.push(inner);
  }
  return joinChunks(chunks);
}

function inlineMarkdownSource(markdown: string): string {
  return markdown
    .replace(/\\displaystyle(?![A-Za-z])/g, "")
    .replace(/\$\$([\s\S]+?)\$\$/g, (_match: string, body: string) => `$${body}$`);
}

function inlineMarkdownTree(markdown: string): HastRoot {
  const parsed = markdownToHastCached(inlineMarkdownSource(markdown));
  return wrapInSpan(flattenBlocks(parsed.children));
}

export function InlineText({ text }: { text: string }): JSX.Element {
  const output = useMemo(() => {
    if (text === "") return null;
    const tree = userTextHastFromSegments(inlineSegments(text));
    const wrapped = wrapInSpan(tree.children as ElementContent[]);
    return hastToReact(typesetHast(wrapped, TYPESET_CLASSES));
  }, [text]);
  return <>{output}</>;
}

export function InlineMarkdown({ markdown }: { markdown: string }): JSX.Element {
  const output = useMemo(() => {
    const tree = inlineMarkdownTree(markdown);
    return hastToReact(typesetHast(tree, TYPESET_CLASSES));
  }, [markdown]);
  return <>{output}</>;
}
