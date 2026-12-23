import { Fragment, memo, useEffect, useRef, useState, type JSX } from "react";
import type { CanvasDocNode } from "@shared/canvas-doc.js";
import type { CanvasColor } from "@shared/lesson-canvas.js";
import type { MaterialSection } from "@shared/material.js";
import { canvasStrings } from "../../core/canvas/strings.js";
import {
  materialKindOf,
  materialMeta,
  materialOf,
  sameMaterialXuegen,
  sectionGroups,
  sectionRange,
} from "../../core/canvas/material-view.js";
import { NodeFrame } from "./canvas-nodes.js";

export interface MaterialSplitOutcome {
  ok: boolean;
  error?: string;
}

export interface MaterialNodeProps {
  node: CanvasDocNode;
  selected: boolean;
  color: CanvasColor | null;
  onOpen: (file: string) => void;
  onSplit: (nodeId: string) => Promise<MaterialSplitOutcome>;
}

function SectionRow({
  section,
  hasChildren,
  open,
  onToggle,
  format,
}: {
  section: MaterialSection;
  hasChildren: boolean;
  open: boolean;
  onToggle: () => void;
  format: "pdf" | "epub" | "md";
}): JSX.Element {
  const range = sectionRange(section, format);
  return (
    <div className="bear-mat-sec" data-level={String(section.level)}>
      {hasChildren ? (
        <button
          type="button"
          className="bear-mat-tri"
          aria-expanded={open}
          aria-label={
            open
              ? canvasStrings.collapseSection(section.title)
              : canvasStrings.expandSection(section.title)
          }
          onClick={onToggle}
        >
          {open ? "▾" : "▸"}
        </button>
      ) : (
        <span className="bear-mat-tri-gap" aria-hidden="true" />
      )}
      <span className="bear-mat-sec-title">{section.title}</span>
      {range !== null && <span className="bear-mat-range">{range}</span>}
    </div>
  );
}

function MaterialSections({
  sections,
  format,
}: {
  sections: readonly MaterialSection[];
  format: "pdf" | "epub" | "md";
}): JSX.Element {
  const [expanded, setExpanded] = useState<ReadonlySet<string>>(() => new Set());
  const listRef = useRef<HTMLDivElement | null>(null);
  const groups = sectionGroups(sections);

  useEffect(() => {
    const element = listRef.current;
    if (element === null) return;
    const onWheel = (event: WheelEvent): void => {
      event.stopPropagation();
    };
    element.addEventListener("wheel", onWheel, { passive: false });
    return () => element.removeEventListener("wheel", onWheel);
  }, []);

  const toggle = (id: string): void => {
    setExpanded((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  return (
    <div className="bear-mat-list" ref={listRef}>
      {groups.map((group) => {
        const open = expanded.has(group.top.id);
        const topChildren = group.subchildren[group.top.id] ?? [];
        const hasChildren = group.children.length > 0 || topChildren.length > 0;
        return (
          <div key={group.top.id} className="bear-mat-group">
            <SectionRow
              section={group.top}
              hasChildren={hasChildren}
              open={open}
              onToggle={() => toggle(group.top.id)}
              format={format}
            />
            {open && (
              <>
                {group.children.map((child) => {
                  const sub = group.subchildren[child.id] ?? [];
                  const childOpen = expanded.has(child.id);
                  return (
                    <Fragment key={child.id}>
                      <SectionRow
                        section={child}
                        hasChildren={sub.length > 0}
                        open={childOpen}
                        onToggle={() => toggle(child.id)}
                        format={format}
                      />
                      {childOpen &&
                        sub.map((grand) => (
                          <SectionRow
                            key={grand.id}
                            section={grand}
                            hasChildren={false}
                            open={false}
                            onToggle={() => undefined}
                            format={format}
                          />
                        ))}
                    </Fragment>
                  );
                })}
                {topChildren.map((grand) => (
                  <SectionRow
                    key={grand.id}
                    section={grand}
                    hasChildren={false}
                    open={false}
                    onToggle={() => undefined}
                    format={format}
                  />
                ))}
              </>
            )}
          </div>
        );
      })}
    </div>
  );
}

function MaterialNodeView({ node, selected, color, onOpen, onSplit }: MaterialNodeProps): JSX.Element | null {
  const material = materialOf(node);
  const [splitting, setSplitting] = useState(false);
  const [splitError, setSplitError] = useState<string | null>(null);

  if (material === null) return null;
  const kind = materialKindOf(material);
  const meta = materialMeta(material);

  const split = (): void => {
    if (splitting) return;
    setSplitting(true);
    setSplitError(null);
    void onSplit(node.id)
      .then((reply) => {
        if (!reply.ok) setSplitError(reply.error ?? "");
      })
      .catch((reason: unknown) => {
        setSplitError(reason instanceof Error ? reason.message : String(reason));
      })
      .finally(() => setSplitting(false));
  };

  return (
    <NodeFrame
      id={node.id}
      kind="material"
      color={color}
      selected={selected}
      head={
        <>
          <span className="bear-node-dot" aria-hidden="true" />
          <span>{`${canvasStrings.materialLabel} · ${canvasStrings.materialKinds[kind]}`}</span>
        </>
      }
    >
      <div className="bear-mat">
        <h3 className="bear-mat-title">{material.title}</h3>
        <p className="bear-mat-meta">{meta}</p>
        {material.status === "no-text" && <p className="bear-mat-note">{canvasStrings.materialNoText}</p>}
        {material.status === "needs-model" && (
          <div className="bear-mat-model">
            <p className="bear-mat-note">{canvasStrings.materialNoOutline}</p>
            <button type="button" className="bear-btn bear-btn-secondary" disabled={splitting} onClick={split}>
              {splitting ? canvasStrings.materialSplitting : canvasStrings.materialSplit}
            </button>
            {splitError !== null && splitError !== "" && (
              <p className="bear-mat-error" role="status">
                {splitError}
              </p>
            )}
          </div>
        )}
        {material.status === "ready" && material.sections.length > 1 && (
          <MaterialSections sections={material.sections} format={material.format} />
        )}
        <div className="bear-mat-foot">
          <button type="button" className="bear-link" onClick={() => onOpen(material.file)}>
            {canvasStrings.materialOpenOriginal}
          </button>
        </div>
      </div>
    </NodeFrame>
  );
}

export function materialNodePropsEqual(left: MaterialNodeProps, right: MaterialNodeProps): boolean {
  if (left === right) return true;
  if (left.node.id !== right.node.id) return false;
  if (left.selected !== right.selected || left.color !== right.color) return false;
  if (left.onOpen !== right.onOpen || left.onSplit !== right.onSplit) return false;
  const leftMaterial = materialOf(left.node);
  const rightMaterial = materialOf(right.node);
  if (leftMaterial === null || rightMaterial === null) return leftMaterial === rightMaterial;
  return sameMaterialXuegen(leftMaterial, rightMaterial);
}

export const MaterialNode = memo(MaterialNodeView, materialNodePropsEqual);
