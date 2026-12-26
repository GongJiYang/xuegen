import type { Element, ElementContent, Root, RootContent } from "hast";

export interface TypesetOptions {
  glue?: string;
  number?: string;
  num?: string;
  glueClass?: string;
  glueClassName?: string;
  numberClass?: string;
  numberClassName?: string;
  numClass?: string;
  numClassName?: string;
}

interface ClassNames {
  glue: string;
  number: string;
}

interface InlineQuoteState {
  open: boolean;
}

const BLOCK_TAGS = new Set(["p", "li", "td", "th", "h1", "h2", "h3", "h4", "h5", "h6"]);
const OPENING_PUNCTUATION = "（「『“‘([";
const CLOSING_PUNCTUATION = "，。、；：！？）」』”’…,.;:!?)]";
const NUMERIC_CODE = /^[0-9 ,，.…+\-−×÷*/=()]+$/;

function resolveClasses(
  options: TypesetOptions | string | undefined,
  numberClass: string | undefined,
): ClassNames {
  if (typeof options === "string") return { glue: options, number: numberClass ?? "num" };
  return {
    glue: options?.glue ?? options?.glueClass ?? options?.glueClassName ?? "glue",
    number:
      options?.number ??
      options?.num ??
      options?.numberClass ??
      options?.numberClassName ??
      options?.numClass ??
      options?.numClassName ??
      "num",
  };
}

function classNames(element: Element): string[] {
  const raw: unknown = element.properties?.className;
  if (Array.isArray(raw)) return raw.map(String);
  if (typeof raw === "string") return raw.split(/\s+/).filter(Boolean);
  return [];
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

function isBlockElement(element: Element): boolean {
  return BLOCK_TAGS.has(element.tagName);
}

function quotesSkipped(element: Element): boolean {
  return element.tagName === "pre" || element.tagName === "code" || isKatexSubtree(element);
}

function countInlineQuotes(children: readonly ElementContent[]): number {
  let total = 0;
  for (const child of children) {
    if (child.type === "text") {
      for (const character of child.value) {
        if (character === '"') total += 1;
      }
    } else if (child.type === "element" && !isBlockElement(child) && !quotesSkipped(child)) {
      total += countInlineQuotes(child.children);
    }
  }
  return total;
}

function convertInlineQuotes(children: readonly ElementContent[], state: InlineQuoteState): ElementContent[] {
  const out: ElementContent[] = [];
  for (const child of children) {
    if (child.type === "text") {
      if (!child.value.includes('"')) {
        out.push(child);
        continue;
      }
      let value = "";
      for (const character of child.value) {
        if (character === '"') {
          value += state.open ? "“" : "”";
          state.open = !state.open;
        } else {
          value += character;
        }
      }
      out.push({ ...child, value });
      continue;
    }
    if (child.type === "element" && !isBlockElement(child) && !quotesSkipped(child)) {
      out.push({ ...child, children: convertInlineQuotes(child.children, state) });
      continue;
    }
    out.push(child);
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
  const total = countInlineQuotes(element.children);
  const children =
    total > 0 && total % 2 === 0 ? convertInlineQuotes(element.children, { open: true }) : element.children;
  return { ...element, children: walkNestedQuoteBlocks(children) };
}

function mapRootElements(tree: Root, mapElement: (element: Element) => Element): Root {
  return {
    ...tree,
    children: tree.children.map((child): RootContent =>
      child.type === "element" ? mapElement(child) : child,
    ),
  };
}

function replaceQuotes(tree: Root): Root {
  return mapRootElements(tree, (element) => {
    if (isBlockElement(element)) return quoteBlock(element);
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
  return {
    type: "element",
    tagName: "span",
    properties: { className: [glueClass] },
    children,
  };
}

function wrapGlueSiblings(children: ElementContent[], glueClass: string): ElementContent[] {
  const out = [...children];
  let index = 0;
  while (index < out.length) {
    const node = out[index];
    if (node === undefined || node.type !== "element" || !isKatexFormula(node)) {
      index += 1;
      continue;
    }
    const previous = index > 0 ? out[index - 1] : undefined;
    const following = index + 1 < out.length ? out[index + 1] : undefined;
    const leading = previous?.type === "text" ? takeTrailingOpening(previous.value) : null;
    const trailing = following?.type === "text" ? takeLeadingClosing(following.value) : null;
    const leadingPunctuation = leading?.punctuation ?? "";
    const trailingPunctuation = trailing?.punctuation ?? "";
    if (leadingPunctuation === "" && trailingPunctuation === "") {
      index += 1;
      continue;
    }
    const replacement: ElementContent[] = [];
    if (leading !== null && leadingPunctuation !== "" && leading.prefix !== "" && previous?.type === "text") {
      replacement.push({ ...previous, value: leading.prefix });
    }
    replacement.push(glueElement(glueClass, leadingPunctuation, node, trailingPunctuation));
    if (
      trailing !== null &&
      trailingPunctuation !== "" &&
      trailing.suffix !== "" &&
      following?.type === "text"
    ) {
      replacement.push({ ...following, value: trailing.suffix });
    }
    const start = leading !== null && leadingPunctuation !== "" ? index - 1 : index;
    const end = trailing !== null && trailingPunctuation !== "" ? index + 1 : index;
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

function isNumericCode(value: string): boolean {
  return /[0-9]/.test(value) && NUMERIC_CODE.test(value);
}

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

export function typesetHast(tree: Root, options?: TypesetOptions | string, numberClass?: string): Root {
  const classes = resolveClasses(options, numberClass);
  const quoted = replaceQuotes(tree);
  const glued = wrapGlue(quoted, classes.glue);
  return convertNumericCode(glued, classes.number);
}
