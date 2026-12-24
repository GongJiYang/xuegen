import { memo, useEffect, useState, type JSX } from "react";
import type { CanvasDocNode } from "@shared/canvas-doc.js";
import type { CanvasColor } from "@shared/lesson-canvas.js";
import type { SectionTone } from "@shared/canvas-tone.js";
import type { AiLinkInfo } from "../../core/canvas/link-view.js";
import type { MaterialKind } from "../../core/canvas/material-view.js";
import {
  conceptBody,
  conceptDefinitionFromMarkdown,
  conceptLinksFromMarkdown,
  conceptMetaText,
  conceptOf,
  normalizeConceptPages,
} from "../../core/canvas/concept-view.js";
import { conceptStrings } from "../../core/canvas/concept-strings.js";
import { canvasStrings } from "../../core/canvas/strings.js";
import { lessonFarSummary } from "../../core/canvas/far-view.js";
import { useWikiPage } from "../../core/lesson-article/use-wiki-page.js";
import { obsidianUrl } from "../../core/board/terms.js";
import { CardLinkBadge } from "./canvas-card-link.js";
import { CanvasFarCard } from "./canvas-far-card.js";
import { NodeFrame } from "./canvas-nodes.js";
import { Markdown } from "./content.js";

export interface ConceptNodeProps {
  node: CanvasDocNode;
  selected: boolean;
  color: CanvasColor | null;
  tone: SectionTone;
  far?: boolean | undefined;
  farTitleLines?: number | undefined;
  farTitleSmall?: boolean | undefined;
  farSummaryLines?: number | undefined;
  materialFile?: string | null | undefined;
  materialKind?: MaterialKind | null | undefined;
  sessionFile?: string | null | undefined;
  link?: AiLinkInfo | undefined;
  linkFresh?: boolean | undefined;
  onSelectLink?: ((linkId: string, nodeId: string) => void) | undefined;
  onOpenMaterial?: ((file: string) => void) | undefined;
  onOpenSession?: ((file: string) => void) | undefined;
  onSetOpen?: ((id: string, open: boolean) => void) | undefined;
  onRemove: (id: string) => void;
  onRelated?: ((id: string, links: string[]) => void) | undefined;
}

function ConceptNodeView({
  node,
  selected,
  color,
  tone,
  far = false,
  farTitleLines,
  farTitleSmall,
  farSummaryLines,
  materialFile,
  materialKind,
  sessionFile,
  link,
  linkFresh,
  onSelectLink,
  onOpenMaterial,
  onOpenSession,
  onSetOpen,
  onRemove,
  onRelated,
}: ConceptNodeProps): JSX.Element | null {
  const concept = conceptOf(node);
  const [revision, setRevision] = useState(0);
  const page = useWikiPage(concept?.path ?? null, revision);
  const nodeId = node.id;
  useEffect(() => {
    if (concept === null || onRelated === undefined) return;
    if (page === null || page.status === "loading") return;
    const links = page.status === "ready" ? conceptLinksFromMarkdown(page.value.markdown) : [];
    onRelated(nodeId, links);
  }, [concept, nodeId, onRelated, page]);
  if (concept === null) return null;

  const open = concept.open === true;
  const ready = page?.status === "ready";
  const failed = page?.status === "error";
  const title = ready ? page.value.title : concept.title;
  const markdown = ready ? page.value.markdown : "";
  const definition = ready
    ? conceptDefinitionFromMarkdown(markdown) || concept.summary
    : concept.summary;
  const body = ready ? conceptBody(markdown) : "";
  const pagesLabel = normalizeConceptPages(concept.pages);
  const summary = failed ? conceptStrings.pageMissing : lessonFarSummary(definition, []);
  const titleLines = farTitleLines ?? 3;
  const summaryLines = farSummaryLines ?? 3;

  const toggleOpen = (): void => {
    const next = !open;
    onSetOpen?.(node.id, next);
    if (next) setRevision((value) => value + 1);
  };

  return (
    <NodeFrame
      id={node.id}
      kind="concept"
      color={color}
      tone={tone}
      selected={selected}
      title={far ? canvasStrings.zoomCardTitle : undefined}
      head={
        <>
          <span className="bear-concept-meta">{conceptMetaText(concept)}</span>
          {link !== undefined && (
            <CardLinkBadge
              link={link}
              fresh={linkFresh}
              onSelect={() => onSelectLink?.(link.edgeId, node.id)}
            />
          )}
        </>
      }
    >
      <div className="bear-concept" data-open={open ? "" : undefined}>
        <h3 className="bear-node-title bear-concept-title" data-title={title}>
          {title}
        </h3>
        {failed ? (
          <div className="bear-concept-missing">
            <p className="bear-mat-note">{conceptStrings.pageMissing}</p>
            <button
              type="button"
              className="bear-btn bear-btn-secondary"
              onClick={() => onRemove(node.id)}
            >
              {conceptStrings.removeCard}
            </button>
          </div>
        ) : (
          <>
            {!far && definition !== "" && (
              <div className="bear-lesson-p bear-concept-def">
                <Markdown markdown={definition} />
              </div>
            )}
            {open && (
              <div className="bear-concept-body bear-lesson-p">
                {ready ? (
                  <Markdown markdown={body} />
                ) : (
                  <p className="bear-mat-note">{conceptStrings.loading}</p>
                )}
              </div>
            )}
            {!far && (
              <div className="bear-concept-foot">
                <button type="button" className="bear-link" onClick={toggleOpen}>
                  {open ? conceptStrings.collapse : conceptStrings.expand}
                </button>
                {materialFile !== null &&
                  materialFile !== undefined &&
                  pagesLabel !== null &&
                  onOpenMaterial !== undefined && (
                    <button
                      type="button"
                      className="bear-link"
                      title={conceptStrings.openOriginalTitle(pagesLabel)}
                      onClick={() => onOpenMaterial(materialFile)}
                    >
                      {conceptStrings.openOriginal(pagesLabel, materialKind)}
                    </button>
                  )}
                {sessionFile !== null && sessionFile !== undefined && onOpenSession !== undefined && (
                  <button
                    type="button"
                    className="bear-link"
                    onClick={() => onOpenSession(sessionFile)}
                  >
                    {conceptStrings.openLessonSession}
                  </button>
                )}
                <a
                  className="bear-link bear-link--soft bear-concept-obsidian"
                  href={obsidianUrl(concept.path)}
                >
                  {conceptStrings.openInObsidian}
                </a>
              </div>
            )}
          </>
        )}
        {far && (
          <CanvasFarCard
            title={title}
            summary={summary}
            titleLines={titleLines}
            titleSmall={farTitleSmall}
            summaryLines={summaryLines}
          />
        )}
      </div>
    </NodeFrame>
  );
}

export function conceptNodePropsEqual(left: ConceptNodeProps, right: ConceptNodeProps): boolean {
  if (left === right) return true;
  if (left.node !== right.node) return false;
  if (left.selected !== right.selected || left.color !== right.color) return false;
  if (left.tone !== right.tone || left.far !== right.far) return false;
  if (
    left.farTitleLines !== right.farTitleLines ||
    left.farTitleSmall !== right.farTitleSmall ||
    left.farSummaryLines !== right.farSummaryLines
  ) {
    return false;
  }
  if (left.materialFile !== right.materialFile || left.materialKind !== right.materialKind) {
    return false;
  }
  if (left.sessionFile !== right.sessionFile) return false;
  if (left.link !== right.link || left.linkFresh !== right.linkFresh) return false;
  if (left.onSelectLink !== right.onSelectLink) return false;
  if (left.onOpenMaterial !== right.onOpenMaterial || left.onOpenSession !== right.onOpenSession) {
    return false;
  }
  if (left.onSetOpen !== right.onSetOpen || left.onRemove !== right.onRemove) return false;
  if (left.onRelated !== right.onRelated) return false;
  return true;
}

export const ConceptNode = memo(ConceptNodeView, conceptNodePropsEqual);
