import type { ReactElement, ReactNode } from "react";
import type { ConceptDetail } from "../../core/structure/detail.js";
import { structureStrings } from "../../core/structure/strings.js";
import { InlineText } from "./inline-text.js";

function Row(props: { label: string; children: ReactNode }): ReactElement {
  return (
    <div className="bear-mm-row">
      <b>{props.label}</b>
      <span>{props.children}</span>
    </div>
  );
}

function Terms(props: { terms: string[] }): ReactElement {
  return (
    <span className="bear-mm-tags">
      {props.terms.map((term) => (
        <span key={term}>{term}</span>
      ))}
    </span>
  );
}

export function StructureDetail(props: {
  detail: ConceptDetail;
  onOpenPage?: (() => void) | undefined;
  onAsk?: ((question: string) => void) | undefined;
  onClose?: (() => void) | undefined;
}): ReactElement {
  const { detail } = props;
  return (
    <aside className="bear-card-lg bear-mm-detail">
      {props.onClose !== undefined && (
        <button
          type="button"
          className="bear-mm-close"
          aria-label={structureStrings.close}
          onClick={props.onClose}
        >
          ×
        </button>
      )}
      <h4>
        <InlineText text={detail.title} />
      </h4>
      <div className="bear-mm-path">{detail.path}</div>
      {detail.definition !== "" && (
        <Row label={structureStrings.detailWhat}>{detail.definition}</Row>
      )}
      {detail.terms.length > 0 && (
        <Row label={structureStrings.detailTerms}>
          <Terms terms={detail.terms} />
        </Row>
      )}
      {detail.pages !== "" && <Row label={structureStrings.detailBook}>{detail.pages}</Row>}
      {detail.learned !== null && (
        <Row label={structureStrings.detailLearned}>{detail.learned}</Row>
      )}
      {detail.deps.length > 0 && (
        <Row label={structureStrings.detailDeps}>{structureStrings.list(detail.deps)}</Row>
      )}
      {detail.usedBy.length > 0 && (
        <Row label={structureStrings.detailUsedBy}>{structureStrings.list(detail.usedBy)}</Row>
      )}
      <Row label={structureStrings.detailCard}>{detail.cards}</Row>
      {detail.pending.length > 0 && (
        <Row label={structureStrings.detailPending}>{structureStrings.list(detail.pending)}</Row>
      )}
      {(props.onOpenPage !== undefined || props.onAsk !== undefined) && (
        <div className="bear-mm-acts">
          {props.onOpenPage !== undefined && (
            <button type="button" className="bear-btn bear-btn-secondary bear-mm-btn" onClick={props.onOpenPage}>
              {structureStrings.openPage}
            </button>
          )}
          {props.onAsk !== undefined && (
            <button
              type="button"
              className="bear-btn bear-btn-ghost bear-mm-btn"
              onClick={() => props.onAsk?.(structureStrings.askAbout(detail.title))}
            >
              {structureStrings.ask}
            </button>
          )}
        </div>
      )}
    </aside>
  );
}
