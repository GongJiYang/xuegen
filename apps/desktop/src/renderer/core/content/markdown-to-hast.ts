/**
 * Markdown → HAST pipeline (pure).
 *
 * Turns a Markdown *fragment* (a `markdown` content node's body) into a HAST
 * tree that a skin can render with its own components. This is deliberately in
 * core: *what* the text is — headings, emphasis, inline code, links, lists,
 * footnotes, inline math — is content, not styling. A skin only decides how each
 * element looks.
 *
 * The parse is pure and runs no scripts from the input: `remark-rehype` with
 * `allowDangerousHtml: false` drops raw HTML. `rehype-sanitize` runs on the
 * user-authored tree (before KaTeX) so any hostile markup is removed while the
 * structure is still plain; `rehype-katex` then typesets the trusted inline math
 * it produces. Sanitizing after KaTeX would strip its `class`/`style` attributes
 * and MathML, flattening every formula. The sanitize schema must keep the
 * `math-inline` / `math-display` classes remark-math puts on the math elements,
 * or `rehype-katex` cannot find them. The KaTeX output carries no colour of its
 * own, so a 1-bit skin stays two-colour.
 *
 * `remarkWikilink` runs on the mdast between math and `remark-rehype`, so a
 * `[[target|label]]` citation in an answer becomes a small chip instead of
 * showing its brackets (see `wikilink.ts`); the sanitize schema keeps that
 * chip's class and its `#wiki:` href.
 */

import { unified } from "unified";
import remarkParse from "remark-parse";
import remarkGfm from "remark-gfm";
import remarkCjkFriendly from "remark-cjk-friendly";
import remarkMath from "remark-math";
import remarkRehype from "remark-rehype";
import rehypeKatex from "rehype-katex";
import rehypeSanitize, { defaultSchema } from "rehype-sanitize";
import type { Schema } from "hast-util-sanitize";
import type { PluggableList, Processor } from "unified";
import type { Root as HastRoot } from "hast";
import type { Root as MdastRoot } from "mdast";
import type { VFile } from "vfile";
import { fixDoubledSlashes } from "../../../shared/math-segments.js";
import { remarkWikilink, WIKILINK_CLASS } from "./wikilink.js";

/**
 * The sanitize schema.
 *
 * The default (GitHub) schema, extended so the `math-inline` and `math-display`
 * classes remark-math writes survive sanitizing — `rehype-katex` selects math by
 * those classes, so dropping them silently un-typesets every formula. The default
 * schema still removes `<script>`, event handlers, and other raw HTML.
 *
 * The `a` entry keeps `remarkWikilink`'s chip class; its `#wiki:<target>` href
 * needs no change here — the default `href` protocol list only filters URLs with
 * a scheme, and a `#…` fragment has none.
 *
 * The chip class has to merge into the existing `className` rule instead of being
 * appended as a second one: `hast-util-sanitize` uses the *first* rule it finds
 * for a property, so an appended `["className", …]` would be ignored and only
 * GFM's footnote classes would survive.
 */
type LinkAttributes = NonNullable<NonNullable<Schema["attributes"]>["a"]>;

/** The default `a` attribute rules, each `className` rule widened by `extra`. */
function linkAttributes(extra: string): LinkAttributes {
  const rules: LinkAttributes = defaultSchema.attributes?.a ?? [];
  return rules.map((rule) => {
    if (typeof rule === "string" || rule[0] !== "className") return rule;
    const merged: LinkAttributes[number] = ["className", ...rule.slice(1), extra];
    return merged;
  });
}

const SANITIZE_SCHEMA: Schema = {
  ...defaultSchema,
  attributes: {
    ...defaultSchema.attributes,
    code: [...(defaultSchema.attributes?.code ?? []), ["className", "math-inline", "math-display"]],
    a: linkAttributes(WIKILINK_CLASS),
  },
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function isParentNode(value: unknown): value is { type: string; children: unknown[] } {
  return isRecord(value) && typeof value.type === "string" && Array.isArray(value.children);
}

function displayMathNode(value: string): Record<string, unknown> {
  return {
    type: "math",
    meta: null,
    value,
    data: {
      hName: "pre",
      hChildren: [
        {
          type: "element",
          tagName: "code",
          properties: { className: ["language-math", "math-display"] },
          children: [{ type: "text", value }],
        },
      ],
    },
  };
}

function singleLineMathValue(node: unknown, source: string): string | null {
  if (!isRecord(node) || node.type !== "inlineMath" || typeof node.value !== "string") return null;
  const position = node.position;
  if (!isRecord(position)) return null;
  const start = position.start;
  const end = position.end;
  if (!isRecord(start) || !isRecord(end)) return null;
  if (typeof start.line !== "number" || typeof end.line !== "number" || start.line !== end.line) return null;
  if (typeof start.offset !== "number" || typeof end.offset !== "number") return null;
  const raw = source.slice(start.offset, end.offset);
  if (raw.length < 4 || !raw.startsWith("$$") || !raw.endsWith("$$")) return null;
  return node.value;
}

function rewriteSingleLineDisplayMath(parent: { children: unknown[] }, source: string): void {
  const next: unknown[] = [];
  for (const child of parent.children) {
    if (
      isRecord(child) &&
      child.type === "paragraph" &&
      Array.isArray(child.children) &&
      child.children.length === 1
    ) {
      const value = singleLineMathValue(child.children[0], source);
      if (value !== null) {
        next.push(displayMathNode(value));
        continue;
      }
    }
    if (isParentNode(child)) rewriteSingleLineDisplayMath(child, source);
    next.push(child);
  }
  parent.children = next;
}

function remarkSingleLineDisplayMath() {
  return (tree: MdastRoot, file: VFile): void => {
    const source = typeof file.value === "string" ? file.value : "";
    if (source !== "") rewriteSingleLineDisplayMath(tree, source);
  };
}

function fixMathHChildren(children: unknown[], fixed: string): void {
  for (const child of children) {
    if (!isRecord(child)) continue;
    if (child.type === "text") child.value = fixed;
    if (Array.isArray(child.children)) fixMathHChildren(child.children, fixed);
  }
}

function fixMathNodes(node: unknown): void {
  if (!isRecord(node)) return;
  if ((node.type === "inlineMath" || node.type === "math") && typeof node.value === "string") {
    const fixed = fixDoubledSlashes(node.value);
    node.value = fixed;
    if (isRecord(node.data) && Array.isArray(node.data.hChildren)) {
      fixMathHChildren(node.data.hChildren, fixed);
    }
  }
  if (Array.isArray(node.children)) for (const child of node.children) fixMathNodes(child);
}

function remarkFixDoubledSlashes() {
  return (tree: MdastRoot): void => fixMathNodes(tree);
}

type MarkdownProcessorOptions = {
  extraRemarkPlugins?: PluggableList;
  singleLineDisplayMath?: boolean;
};

export function createMarkdownProcessor(options: MarkdownProcessorOptions = {}): Processor<MdastRoot, MdastRoot, HastRoot> {
  const chain = unified()
    .use(remarkParse)
    .use(remarkGfm)
    .use(remarkCjkFriendly)
    .use(remarkMath)
    .use(remarkFixDoubledSlashes);
  if (options.singleLineDisplayMath !== false) chain.use(remarkSingleLineDisplayMath);
  chain.use(remarkWikilink);
  if (options.extraRemarkPlugins !== undefined) chain.use(options.extraRemarkPlugins);
  return chain
    .use(remarkRehype, { allowDangerousHtml: false })
    .use(rehypeSanitize, SANITIZE_SCHEMA)
    .use(rehypeKatex);
}

/**
 * The shared processor.
 *
 * One instance is reused for every render: the plugin chain is stateless, so
 * building it once avoids re-instantiating unified per message block.
 */
const processor = createMarkdownProcessor().freeze();

/** Parse a Markdown fragment to a HAST tree. Never throws on partial input. */
export function markdownToHast(markdown: string): HastRoot {
  return processor.runSync(processor.parse(markdown), markdown) as HastRoot;
}
