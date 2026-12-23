import { memo, useState, type JSX } from "react";
import type { CanvasDocNode } from "@shared/canvas-doc.js";
import type { CanvasColor } from "@shared/lesson-canvas.js";
import { canvasStrings } from "../../core/canvas/strings.js";
import {
  materialKindOf,
  materialMeta,
  materialOf,
  sameMaterialXuegen,
} from "../../core/canvas/material-view.js";
import { getTeachRequest, teachKey } from "../../core/canvas/teach-store.js";
import type { SectionProgress } from "../../core/canvas/teach-view.js";
import { NodeFrame } from "./canvas-nodes.js";
import { MaterialSections, type MaterialListStore } from "./material-sections.js";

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
  canvasId?: string | undefined;
  teachVersion?: number | undefined;
  sectionProgress?: Readonly<Record<string, SectionProgress>> | undefined;
  onTeachSection?: ((materialId: string, sectionId: string) => void) | undefined;
  onShowSection?: ((materialId: string, sectionId: string) => void) | undefined;
  listStore?: MaterialListStore | undefined;
}

function MaterialNodeView({
  node,
  selected,
  color,
  onOpen,
  onSplit,
  canvasId = "",
  sectionProgress = {},
  onTeachSection,
  onShowSection,
  listStore,
}: MaterialNodeProps): JSX.Element | null {
  const material = materialOf(node);
  const [splitting, setSplitting] = useState(false);
  const [splitError, setSplitError] = useState<string | null>(null);

  if (material === null) return null;
  const kind = materialKindOf(material);
  const meta = materialMeta(material);
  const wholeSection = material.sections.length <= 1 ? material.sections[0] : undefined;
  const wholeRequest =
    canvasId === "" || wholeSection === undefined
      ? undefined
      : getTeachRequest(teachKey(canvasId, node.id, wholeSection.id));
  const wholePending = wholeRequest !== undefined && (wholeRequest.pendingNext || wholeRequest.skeleton);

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
        <h3 className="bear-mat-title" data-title={material.title}>{material.title}</h3>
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
          <MaterialSections
            sections={material.sections}
            format={material.format}
            canvasId={canvasId}
            materialId={node.id}
            progress={sectionProgress}
            onTeach={onTeachSection === undefined ? undefined : (sectionId) => onTeachSection(node.id, sectionId)}
            onShow={onShowSection === undefined ? undefined : (sectionId) => onShowSection(node.id, sectionId)}
            listStore={listStore}
          />
        )}
        <div className="bear-mat-foot">
          {material.status === "ready" && wholeSection !== undefined && (
            <button
              type="button"
              className="bear-btn bear-btn-secondary"
              disabled={wholePending}
              onClick={() => onTeachSection?.(node.id, wholeSection.id)}
            >
              {canvasStrings.teachWhole}
            </button>
          )}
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
  if (left.canvasId !== right.canvasId || left.teachVersion !== right.teachVersion) return false;
  if (left.onTeachSection !== right.onTeachSection || left.onShowSection !== right.onShowSection) return false;
  if (left.listStore !== right.listStore) return false;
  if (JSON.stringify(left.sectionProgress ?? {}) !== JSON.stringify(right.sectionProgress ?? {})) return false;
  const leftMaterial = materialOf(left.node);
  const rightMaterial = materialOf(right.node);
  if (leftMaterial === null || rightMaterial === null) return leftMaterial === rightMaterial;
  return sameMaterialXuegen(leftMaterial, rightMaterial);
}

export const MaterialNode = memo(MaterialNodeView, materialNodePropsEqual);
