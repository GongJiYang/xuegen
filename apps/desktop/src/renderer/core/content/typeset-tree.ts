import type { Element, Root, RootContent } from "hast";

export function classNames(element: Element): string[] {
  const raw: unknown = element.properties?.className;
  if (Array.isArray(raw)) return raw.map(String);
  return typeof raw === "string" ? raw.split(/\s+/).filter(Boolean) : [];
}

export function isKatexSubtree(element: Element): boolean {
  return classNames(element).some((name) => name.includes("katex"));
}

export function mapRootElements(tree: Root, mapElement: (element: Element) => Element): Root {
  const children = tree.children.map((child): RootContent =>
    child.type === "element" ? mapElement(child) : child,
  );
  return { ...tree, children };
}
