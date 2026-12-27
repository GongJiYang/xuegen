import { unified } from "unified";
import rehypeKatex from "rehype-katex";
import type { ElementContent, Root as HastRoot } from "hast";
import {
  fixDoubledSlashes,
  userTextSegments,
  type UserTextSegment,
} from "../../../shared/math-segments.js";

export { inlineMathAt, userTextSegments } from "../../../shared/math-segments.js";
export type { UserTextSegment } from "../../../shared/math-segments.js";

const processor = unified().use(rehypeKatex).freeze();

function toHastNodes(segments: UserTextSegment[]): ElementContent[] {
  return segments.map((segment) => {
    if (segment.kind === "text") return { type: "text", value: segment.value };
    const value = fixDoubledSlashes(segment.value);
    const math: ElementContent = {
      type: "element",
      tagName: segment.display ? "div" : "span",
      properties: { className: ["math", segment.display ? "math-display" : "math-inline"] },
      children: [{ type: "text", value }],
    };
    return math;
  });
}

export function userTextHastFromSegments(segments: UserTextSegment[]): HastRoot {
  const root: HastRoot = { type: "root", children: toHastNodes(segments) };
  return processor.runSync(root) as HastRoot;
}

export function userTextHast(text: string): HastRoot {
  return userTextHastFromSegments(userTextSegments(text));
}
