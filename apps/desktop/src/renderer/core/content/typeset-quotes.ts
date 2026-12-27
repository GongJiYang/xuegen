import type { Element, ElementContent, Root } from "hast";
import { isKatexSubtree, mapRootElements } from "./typeset-tree.js";

interface InlineQuoteState {
  open: boolean;
  previous: string | null;
  eligible: number;
}

const BLOCK_TAGS = new Set(["p", "li", "td", "th", "h1", "h2", "h3", "h4", "h5", "h6"]);

function isBlockElement(element: Element): boolean {
  return BLOCK_TAGS.has(element.tagName);
}

function quotesSkipped(element: Element): boolean {
  return element.tagName === "pre" || element.tagName === "code" || isKatexSubtree(element);
}

function isDigit(character: string | null): boolean {
  return character !== null && character >= "0" && character <= "9";
}

function countQuotesIn(children: readonly ElementContent[], state: InlineQuoteState): void {
  for (const child of children) {
    if (child.type === "text") {
      for (const character of child.value) {
        if (character !== '"' || (!state.open && isDigit(state.previous))) state.previous = character;
        else {
          state.eligible += 1;
          state.open = !state.open;
          state.previous = character;
        }
      }
      continue;
    }
    if (child.type === "element" && !isBlockElement(child) && !quotesSkipped(child)) {
      countQuotesIn(child.children, state);
      continue;
    }
    state.previous = null;
  }
}

function convertQuotesIn(
  children: readonly ElementContent[],
  state: InlineQuoteState,
  total: number,
): ElementContent[] {
  const out: ElementContent[] = [];
  for (const child of children) {
    if (child.type === "text") {
      let value = "";
      for (const character of child.value) {
        if (character !== '"' || (!state.open && isDigit(state.previous))) {
          value += character;
          state.previous = character;
          continue;
        }
        state.eligible += 1;
        if (total % 2 === 1 && state.eligible === total) {
          value += character;
          state.previous = character;
          continue;
        }
        const quote = state.open ? "”" : "“";
        value += quote;
        state.previous = quote;
        state.open = !state.open;
      }
      out.push(value === child.value ? child : { ...child, value });
      continue;
    }
    if (child.type === "element" && !isBlockElement(child) && !quotesSkipped(child)) {
      out.push({ ...child, children: convertQuotesIn(child.children, state, total) });
      continue;
    }
    out.push(child);
    state.previous = null;
  }
  return out;
}

function walkNestedQuoteBlocks(children: readonly ElementContent[]): ElementContent[] {
  return children.map((child) => {
    if (child.type !== "element") return child;
    if (quotesSkipped(child)) return child;
    if (isBlockElement(child)) return quoteBlock(child);
    return { ...child, children: walkNestedQuoteBlocks(child.children) };
  });
}

function quoteBlock(element: Element): Element {
  const state: InlineQuoteState = { open: false, previous: null, eligible: 0 };
  countQuotesIn(element.children, state);
  const children =
    state.eligible === 0
      ? element.children
      : convertQuotesIn(element.children, { open: false, previous: null, eligible: 0 }, state.eligible);
  return { ...element, children: walkNestedQuoteBlocks(children) };
}

export function replaceQuotes(tree: Root): Root {
  return mapRootElements(tree, (element) => {
    if (isBlockElement(element) || element.tagName === "span") return quoteBlock(element);
    return { ...element, children: walkNestedQuoteBlocks(element.children) };
  });
}
