import { memo, useState, type JSX } from "react";
import type { CanvasDocNode } from "@shared/canvas-doc.js";
import type { CanvasColor } from "@shared/lesson-canvas.js";
import { canvasStrings } from "../../core/canvas/strings.js";
import { useCanvasPlugin } from "../../core/canvas/plugins-context.js";
import { materialFarMeta } from "../../core/canvas/far-view.js";
import { sectionToneMap } from "@shared/canvas-tone.js";
import {
  materialKindOf,
  materialMeta,
  materialOf,
  sameMaterialXuegen,
} from "../../core/canvas/material-view.js";
import { getTeachRequest, teachKey } from "../../core/canvas/teach-store.js";
import type { SectionProgress } from "../../core/canvas/teach-view.js";
import { plainMath } from "@shared/math-text.js";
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
  sectionConcepts?: ReadonlyMap<string, CanvasDocNode> | undefined;
  onShowConcept?: ((nodeId: string) => void) | undefined;
  listStore?: MaterialListStore | undefined;
  far?: boolean | undefined;
  farTitleLines?: number | undefined;
  farTitleSmall?: boolean | undefined;
  farMetaLines?: number | undefined;
  farMetaText?: string | undefined;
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
  sectionConcepts,
  onShowConcept,
  listStore,
  far = false,
  farTitleLines,
  farTitleSmall,
  farMetaLines,
  farMetaText,
}: MaterialNodeProps): JSX.Element | null {
  const material = materialOf(node);
  const teachOn = useCanvasPlugin("teach");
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
  const activeIds = material.sections
    .filter((section) => {
      const state = sectionProgress[section.id];
      return state !== undefined && state.status !== "none";
    })
    .map((section) => section.id);
  const tones = sectionToneMap(material.sections, node.xuegen.teach, activeIds);
  const farMeta = farMetaText ?? materialFarMeta(material, sectionProgress);
  const titleLines = farTitleLines ?? 3;
  const metaLines = farMetaLines ?? 1;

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
      title={far ? canvasStrings.zoomCardTitle : undefined}
      head={
        <>
          <span className="bear-node-dot" aria-hidden="true" />
          <span>{`${canvasStrings.materialLabel} · ${canvasStrings.materialKinds[kind]}`}</span>
        </>
      }
    >
      <div className="bear-mat">
        <h3 className="bear-mat-title" data-title={plainMath(material.title)}>{material.title}</h3>
        {far && (
          <div className="bear-mat-far">
            <div
              className="bear-mat-far-title"
              data-title={plainMath(material.title)}
              data-small={farTitleSmall === true ? "" : undefined}
              style={titleLines > 0 ? { WebkitLineClamp: titleLines } : { display: "none" }}
            />
            <div
              className="bear-mat-far-meta"
              style={metaLines > 0 ? { WebkitLineClamp: metaLines } : { display: "none" }}
            >
              {farMeta}
            </div>
          </div>
        )}
        <p className="bear-mat-meta">{meta}</p>
        {material.status === "no-text" && <p className="bear-mat-note">{canvasStrings.materialNoText}</p>}
        {material.status === "needs-model" && (
          <div className="bear-mat-model">
            <p className="bear-mat-note">{canvasStrings.materialNoOutline}</p>
            {teachOn && (
              <button type="button" className="bear-btn bear-btn-secondary" disabled={splitting} onClick={split}>
                {splitting ? canvasStrings.materialSplitting : canvasStrings.materialSplit}
              </button>
            )}
            {teachOn && splitError !== null && splitError !== "" && (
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
            pageOffset={material.pageOffset}
            canvasId={canvasId}
            materialId={node.id}
            progress={sectionProgress}
            onTeach={onTeachSection === undefined ? undefined : (sectionId) => onTeachSection(node.id, sectionId)}
            onShow={onShowSection === undefined ? undefined : (sectionId) => onShowSection(node.id, sectionId)}
            listStore={listStore}
            tones={tones}
            concepts={sectionConcepts}
            onShowConcept={onShowConcept}
          />
        )}
        <div className="bear-mat-foot">
          {teachOn && material.status === "ready" && wholeSection !== undefined && (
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

function sameConceptMap(
  left: ReadonlyMap<string, CanvasDocNode> | undefined,
  right: ReadonlyMap<string, CanvasDocNode> | undefined,
): boolean {
  if (left === right) return true;
  if (left === undefined || right === undefined || left.size !== right.size) return false;
  for (const [key, value] of left) {
    if (right.get(key) !== value) return false;
  }
  return true;
}

export function materialNodePropsEqual(left: MaterialNodeProps, right: MaterialNodeProps): boolean {
  if (left === right) return true;
  if (left.node.id !== right.node.id) return false;
  if (left.selected !== right.selected || left.color !== right.color) return false;
  if (left.far !== right.far) return false;
  if (
    left.farTitleLines !== right.farTitleLines ||
    left.farTitleSmall !== right.farTitleSmall ||
    left.farMetaLines !== right.farMetaLines ||
    left.farMetaText !== right.farMetaText
  ) {
    return false;
  }
  if (left.onOpen !== right.onOpen || left.onSplit !== right.onSplit) return false;
  if (left.canvasId !== right.canvasId || left.teachVersion !== right.teachVersion) return false;
  if (left.onTeachSection !== right.onTeachSection || left.onShowSection !== right.onShowSection) return false;
  if (left.onShowConcept !== right.onShowConcept) return false;
  if (!sameConceptMap(left.sectionConcepts, right.sectionConcepts)) return false;
  if (left.listStore !== right.listStore) return false;
  if (JSON.stringify(left.sectionProgress ?? {}) !== JSON.stringify(right.sectionProgress ?? {})) return false;
  const leftMaterial = materialOf(left.node);
  const rightMaterial = materialOf(right.node);
  if (leftMaterial === null || rightMaterial === null) return leftMaterial === rightMaterial;
  return sameMaterialXuegen(leftMaterial, rightMaterial);
}

export const MaterialNode = memo(MaterialNodeView, materialNodePropsEqual);
