/**
 * Deciding which terms to mark in an answer, and doing the HAST rewrite.
 *
 * `planTerms` splits an answer into its markable text blocks and assigns each
 * term to the first block that contains it, so a word is marked once per answer.
 * `markTerms` then wraps the earliest occurrence in each text node with the
 * `xg-term` span a skin styles. Both are pure; the renderer only hands them the
 * parsed content.
 */

import type { Element, ElementContent, Root, RootContent } from "hast";
import type { TermIndex } from "./term-index.js";

/** Inline code, math, and wikilinks: text a term must never be matched inside. */
const PROTECTED = /`[^`]*`|\$\$[\s\S]*?\$\$|\$[^$\n]*\$|\[\[[^\]]*\]\]/g;

/** Tags whose whole subtree is off-limits for term marks. */
const SKIP_TAGS = new Set(["code", "pre", "a", "kbd"]);

/**
 * Blank inline code, math, and wikilinks with spaces of equal length.
 *
 * Keeping the length means an index found in the result is the same index in the
 * original Markdown, which `terms-view` uses to order terms by appearance.
 */
export function searchableText(text: string): string {
  return text.replace(PROTECTED, (match) => " ".repeat(match.length));
}

/** Replace every occurrence of `key` with spaces so shorter keys cannot match it. */
function blankKey(text: string, key: string): string {
  return text.split(key).join(" ".repeat(key.length));
}

/**
 * Assign each key to the first text block that contains it.
 *
 * Keys are checked longest first, so a longer term claims its span before a
 * shorter term nested inside it can; blanking the claimed key then keeps that
 * shorter term from matching only because it sat inside the long one.
 */
export function planTerms(texts: readonly string[], index: TermIndex): Set<string>[] {
  const visible = texts.map(searchableText);
  const plan: Set<string>[] = texts.map(() => new Set<string>());
  for (const key of index.keys) {
    for (let position = 0; position < visible.length; position += 1) {
      const text = visible[position];
      if (text === undefined || !text.includes(key)) continue;
      plan[position]?.add(key);
      visible[position] = blankKey(text, key);
      break;
    }
  }
  return plan;
}

/** True when an element's subtree must be left unmarked. */
function skipElement(element: Element): boolean {
  if (SKIP_TAGS.has(element.tagName)) return true;
  const className = element.properties?.className;
  const classes = Array.isArray(className) ? className : [];
  return classes.some(
    (name) => typeof name === "string" && (name.includes("katex") || name.includes("math")),
  );
}

/** The span that marks one occurrence of a term. */
function termSpan(key: string, value: string, subjectId: string | null): Element {
  const properties: Record<string, unknown> = {
    className: ["xg-term"],
    dataTerm: key,
    tabIndex: 0,
  };
  if (subjectId !== null) properties["dataSubject"] = subjectId;
  return {
    type: "element",
    tagName: "span",
    properties: properties as Element["properties"],
    children: [{ type: "text", value }],
  };
}

/** Split one text value, wrapping each allowed, not-yet-used term once. */
function markText(
  value: string,
  allowed: ReadonlySet<string>,
  used: Set<string>,
  index: TermIndex | null,
): ElementContent[] {
  const out: ElementContent[] = [];
  let remaining = value;
  while (remaining !== "") {
    let bestKey: string | null = null;
    let bestIndex = -1;
    for (const key of allowed) {
      if (used.has(key)) continue;
      const index = remaining.indexOf(key);
      if (index === -1) continue;
      if (bestKey === null || index < bestIndex || (index === bestIndex && key.length > bestKey.length)) {
        bestKey = key;
        bestIndex = index;
      }
    }
    if (bestKey === null) {
      out.push({ type: "text", value: remaining });
      break;
    }
    if (bestIndex > 0) out.push({ type: "text", value: remaining.slice(0, bestIndex) });
    const matched = remaining.slice(bestIndex, bestIndex + bestKey.length);
    out.push(termSpan(bestKey, matched, index?.byKey.get(bestKey)?.subjectId ?? null));
    used.add(bestKey);
    remaining = remaining.slice(bestIndex + bestKey.length);
  }
  return out;
}

/** Rewrite one element's children, descending unless the subtree is skipped. */
function markElements(
  children: readonly ElementContent[],
  allowed: ReadonlySet<string>,
  used: Set<string>,
  index: TermIndex | null,
): ElementContent[] {
  const out: ElementContent[] = [];
  for (const child of children) {
    if (child.type === "text") {
      for (const piece of markText(child.value, allowed, used, index)) out.push(piece);
      continue;
    }
    if (child.type !== "element") {
      out.push(child);
      continue;
    }
    if (skipElement(child)) {
      out.push(child);
      continue;
    }
    out.push({ ...child, children: markElements(child.children, allowed, used, index) });
  }
  return out;
}

/** Rewrite the root's children, which may also hold a doctype. */
function markRoot(
  children: readonly RootContent[],
  allowed: ReadonlySet<string>,
  used: Set<string>,
  index: TermIndex | null,
): RootContent[] {
  const out: RootContent[] = [];
  for (const child of children) {
    if (child.type === "text") {
      for (const piece of markText(child.value, allowed, used, index)) out.push(piece);
      continue;
    }
    if (child.type !== "element") {
      out.push(child);
      continue;
    }
    if (skipElement(child)) {
      out.push(child);
      continue;
    }
    out.push({ ...child, children: markElements(child.children, allowed, used, index) });
  }
  return out;
}

/**
 * Mark each allowed term once in a copy of `tree` (the input is not changed).
 *
 * With an `index`, each mark also records the subject its definition came from,
 * so the hover box can tell two subjects' same-word entries apart.
 */
export function markTerms(tree: Root, allowed: ReadonlySet<string>, index?: TermIndex | null): Root {
  return { ...tree, children: markRoot(tree.children, allowed, new Set<string>(), index ?? null) };
}
