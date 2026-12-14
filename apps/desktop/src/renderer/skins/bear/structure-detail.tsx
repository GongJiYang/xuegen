import type { ReactElement, ReactNode } from "react";
import type { ConceptDetail } from "../../core/structure/detail.js";
import { structureStrings } from "../../core/structure/strings.js";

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
  onOpenPage: () => void;
  onAsk: (question: string) => void;
  onClose: () => void;
}): ReactElement {
  const { detail } = props;
  return (
    <aside className="bear-mm-detail">
      <button
        type="button"
        className="bear-mm-close"
        aria-label={structureStrings.close}
        onClick={props.onClose}
      >
        ×
      </button>
      <h4>{detail.title}</h4>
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
      <div className="bear-mm-acts">
        <button type="button" className="bear-mm-btn" onClick={props.onOpenPage}>
          {structureStrings.openPage}
        </button>
        <button
          type="button"
          className="bear-mm-btn is-quiet"
          onClick={() => props.onAsk(structureStrings.askAbout(detail.title))}
        >
          {structureStrings.ask}
        </button>
      </div>
    </aside>
  );
}
