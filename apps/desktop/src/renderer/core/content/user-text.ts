import { unified } from "unified";
import rehypeKatex from "rehype-katex";
import type { ElementContent, Root as HastRoot } from "hast";
import { userTextSegments, type UserTextSegment } from "../../../shared/math-segments.js";

export { inlineMathAt, userTextSegments } from "../../../shared/math-segments.js";
export type { UserTextSegment } from "../../../shared/math-segments.js";

const processor = unified().use(rehypeKatex).freeze();

function toHastNodes(segments: UserTextSegment[]): ElementContent[] {
  return segments.map((segment) => {
    if (segment.kind === "text") return { type: "text", value: segment.value };
    const math: ElementContent = {
      type: "element",
      tagName: segment.display ? "div" : "span",
      properties: { className: ["math", segment.display ? "math-display" : "math-inline"] },
      children: [{ type: "text", value: segment.value }],
    };
    return math;
  });
}

export function userTextHast(text: string): HastRoot {
  const root: HastRoot = { type: "root", children: toHastNodes(userTextSegments(text)) };
  return processor.runSync(root) as HastRoot;
}
