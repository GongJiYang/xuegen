import type { Element, ElementContent, Root, RootContent } from "hast";

interface InlineQuoteState {
  open: boolean;
  previous: string | null;
  eligible: number;
}

type Edge = "first" | "last";

const BLOCK_TAGS = new Set(["p", "li", "td", "th", "h1", "h2", "h3", "h4", "h5", "h6"]);
const OPENING_PUNCTUATION = "（「『“‘([";
const CLOSING_PUNCTUATION = "，。、；：！？）」』”’…,.;:!?)]";
const NUMERIC_CODE = /^[0-9 ,，.…+\-−×÷*/=()]+$/;

function classNames(element: Element): string[] {
  const raw: unknown = element.properties?.className;
  if (Array.isArray(raw)) return raw.map(String);
  return typeof raw === "string" ? raw.split(/\s+/).filter(Boolean) : [];
}

function hasClass(element: Element, name: string): boolean {
  return classNames(element).includes(name);
}

function isKatexSubtree(element: Element): boolean {
  return classNames(element).some((name) => name.includes("katex"));
}

function isKatexFormula(element: Element): boolean {
  return classNames(element).includes("katex");
}

function isEmphasis(element: Element): boolean {
  return element.tagName === "strong" || element.tagName === "em";
}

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

function mapRootElements(tree: Root, mapElement: (element: Element) => Element): Root {
  const children = tree.children.map((child): RootContent =>
    child.type === "element" ? mapElement(child) : child,
  );
  return { ...tree, children };
}

function replaceQuotes(tree: Root): Root {
  return mapRootElements(tree, (element) => {
    if (isBlockElement(element) || element.tagName === "span") return quoteBlock(element);
    return { ...element, children: walkNestedQuoteBlocks(element.children) };
  });
}

function takeTrailingOpening(value: string): { prefix: string; punctuation: string } {
  let index = value.length;
  while (index > 0 && OPENING_PUNCTUATION.includes(value[index - 1] ?? "")) index -= 1;
  return { prefix: value.slice(0, index), punctuation: value.slice(index) };
}

function takeLeadingClosing(value: string): { punctuation: string; suffix: string } {
  let index = 0;
  while (index < value.length && CLOSING_PUNCTUATION.includes(value[index] ?? "")) index += 1;
  return { punctuation: value.slice(0, index), suffix: value.slice(index) };
}

function glueElement(glueClass: string, leading: string, formula: Element, trailing: string): Element {
  const children: ElementContent[] = [];
  if (leading !== "") children.push({ type: "text", value: leading });
  children.push(formula);
  if (trailing !== "") children.push({ type: "text", value: trailing });
  return { type: "element", tagName: "span", properties: { className: [glueClass] }, children };
}

function boundaryFormula(element: Element, side: Edge, glueClass: string): boolean {
  if (isKatexFormula(element) || hasClass(element, glueClass)) return true;
  if (!isEmphasis(element)) return false;
  const child = side === "first" ? element.children[0] : element.children[element.children.length - 1];
  return child?.type === "element" && boundaryFormula(child, side, glueClass);
}

function addText(children: readonly ElementContent[], text: string, side: Edge): ElementContent[] {
  const index = side === "first" ? 0 : children.length - 1;
  const edge = children[index];
  if (edge?.type === "text") {
    const next = [...children];
    next[index] = { ...edge, value: side === "first" ? text + edge.value : edge.value + text };
    return next;
  }
  return side === "first"
    ? [{ type: "text", value: text }, ...children]
    : [...children, { type: "text", value: text }];
}

function katexSegment(formula: Element, html: Element, bases: ElementContent[], withOthers: boolean): Element {
  const nextHtml = { ...html, children: bases };
  const children = withOthers ? formula.children.map((child) => (child === html ? nextHtml : child)) : [nextHtml];
  return { ...formula, children };
}

function splitGlue(formula: Element, leading: string, trailing: string, glueClass: string): ElementContent[] | null {
  const html = formula.children.find((child) => child.type === "element" && hasClass(child, "katex-html"));
  if (html?.type !== "element") return null;
  const bases = html.children;
  if (bases.length < 2 || (leading === "" && trailing === "")) return null;
  if (!bases.every((child) => child.type === "element" && hasClass(child, "base"))) return null;
  const middle = bases.slice(leading === "" ? 0 : 1, trailing === "" ? bases.length : bases.length - 1);
  const out: ElementContent[] = [];
  if (leading !== "") {
    out.push(glueElement(glueClass, leading, katexSegment(formula, html, [bases[0] as ElementContent], true), ""));
  }
  if (middle.length > 0) out.push(katexSegment(formula, html, middle, out.length === 0));
  if (trailing !== "") {
    const last = bases[bases.length - 1] as ElementContent;
    out.push(glueElement(glueClass, "", katexSegment(formula, html, [last], out.length === 0), trailing));
  }
  return out;
}

function attachPunctuation(
  element: Element,
  leading: string,
  trailing: string,
  glueClass: string,
): ElementContent[] {
  if (hasClass(element, glueClass)) {
    let children = element.children;
    if (leading !== "") children = addText(children, leading, "first");
    if (trailing !== "") children = addText(children, trailing, "last");
    return [{ ...element, children }];
  }
  if (isKatexFormula(element)) {
    return splitGlue(element, leading, trailing, glueClass) ?? [glueElement(glueClass, leading, element, trailing)];
  }
  if (!isEmphasis(element)) return [element];
  const children = [...element.children];
  if (children.length === 1) {
    const child = children[0];
    if (child?.type !== "element") return [element];
    return [{ ...element, children: attachPunctuation(child, leading, trailing, glueClass) }];
  }
  if (leading !== "") {
    const child = children[0];
    if (child?.type === "element") children.splice(0, 1, ...attachPunctuation(child, leading, "", glueClass));
  }
  if (trailing !== "") {
    const index = children.length - 1;
    const child = children[index];
    if (child?.type === "element") children.splice(index, 1, ...attachPunctuation(child, "", trailing, glueClass));
  }
  return [{ ...element, children }];
}

function wrapGlueSiblings(children: ElementContent[], glueClass: string): ElementContent[] {
  const out = [...children];
  let index = 0;
  while (index < out.length) {
    const node = out[index];
    if (node === undefined || node.type !== "element" || (!isKatexFormula(node) && !isEmphasis(node))) {
      index += 1;
      continue;
    }
    const previous = index > 0 ? out[index - 1] : undefined;
    const following = index + 1 < out.length ? out[index + 1] : undefined;
    const previousText = previous?.type === "text" ? previous : undefined;
    const followingText = following?.type === "text" ? following : undefined;
    const leading = previousText === undefined ? null : takeTrailingOpening(previousText.value);
    const trailing = followingText === undefined ? null : takeLeadingClosing(followingText.value);
    const leadingPunctuation = leading !== null && boundaryFormula(node, "first", glueClass) ? leading.punctuation : "";
    const trailingPunctuation = trailing !== null && boundaryFormula(node, "last", glueClass) ? trailing.punctuation : "";
    if (leadingPunctuation === "" && trailingPunctuation === "") {
      index += 1;
      continue;
    }
    const updated = attachPunctuation(node, leadingPunctuation, trailingPunctuation, glueClass);
    const replacement: ElementContent[] = [];
    if (leadingPunctuation !== "" && leading !== null && leading.prefix !== "" && previousText !== undefined) {
      replacement.push({ ...previousText, value: leading.prefix });
    }
    replacement.push(...updated);
    if (trailingPunctuation !== "" && trailing !== null && trailing.suffix !== "" && followingText !== undefined) {
      replacement.push({ ...followingText, value: trailing.suffix });
    }
    const start = leadingPunctuation !== "" ? index - 1 : index;
    const end = trailingPunctuation !== "" ? index + 1 : index;
    out.splice(start, end - start + 1, ...replacement);
    index = start + replacement.length;
  }
  return out;
}

function wrapGlueElement(element: Element, glueClass: string): Element {
  if (element.tagName === "pre" || element.tagName === "code" || isKatexSubtree(element)) return element;
  if (hasClass(element, glueClass)) return element;
  const children = element.children.map((child): ElementContent =>
    child.type === "element" ? wrapGlueElement(child, glueClass) : child,
  );
  return { ...element, children: wrapGlueSiblings(children, glueClass) };
}

function wrapGlue(tree: Root, glueClass: string): Root {
  return mapRootElements(tree, (element) => wrapGlueElement(element, glueClass));
}

function codeText(element: Element): string | null {
  let value = "";
  for (const child of element.children) {
    if (child.type !== "text") return null;
    value += child.value;
  }
  return value;
}

function isNumericCode(value: string): boolean { return /[0-9]/.test(value) && NUMERIC_CODE.test(value); }

function convertNumericCodeElement(element: Element, numberClass: string): Element {
  if (element.tagName === "pre" || isKatexSubtree(element)) return element;
  if (element.tagName === "code") {
    const value = codeText(element);
    if (value === null || !isNumericCode(value)) return element;
    return {
      type: "element",
      tagName: "span",
      properties: { className: [numberClass] },
      children: element.children,
    };
  }
  return {
    ...element,
    children: element.children.map((child): ElementContent =>
      child.type === "element" ? convertNumericCodeElement(child, numberClass) : child,
    ),
  };
}

function convertNumericCode(tree: Root, numberClass: string): Root {
  return mapRootElements(tree, (element) => convertNumericCodeElement(element, numberClass));
}

export function typesetHast(tree: Root, classes: { glue: string; number: string }): Root {
  const quoted = replaceQuotes(tree);
  const glued = wrapGlue(quoted, classes.glue);
  return convertNumericCode(glued, classes.number);
}
