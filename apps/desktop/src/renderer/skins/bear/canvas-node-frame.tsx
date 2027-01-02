import type { JSX, ReactNode, Ref } from "react";
import type { CanvasColor, NoteShape } from "@shared/lesson-canvas.js";
import type { SectionTone } from "@shared/canvas-tone.js";

export function NodeFrame({
  id,
  kind,
  color,
  shape,
  selected,
  head,
  children,
  nodeRef,
  tone,
  title,
  open,
  dragAll = false,
}: {
  id: string;
  kind: "card" | "ask" | "question" | "note" | "material" | "answer" | "concept" | "fold";
  color: CanvasColor | null;
  shape?: NoteShape;
  selected: boolean;
  head: ReactNode;
  children: ReactNode;
  nodeRef?: Ref<HTMLElement>;
  tone?: SectionTone | undefined;
  title?: string | undefined;
  open?: boolean | undefined;
  dragAll?: boolean | undefined;
}): JSX.Element {
  return (
    <section
      className="bear-node"
      data-kind={kind}
      data-color={color ?? undefined}
      data-tone={tone}
      data-shape={shape}
      data-selected={selected ? "" : undefined}
      data-node={id}
      data-open={open === true ? "" : undefined}
      data-drag={dragAll ? "" : undefined}
      title={title}
      ref={nodeRef}
    >
      <header className="bear-node-head" data-drag="">
        {head}
      </header>
      {children}
    </section>
  );
}
