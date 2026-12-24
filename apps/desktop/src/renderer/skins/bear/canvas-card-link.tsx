import type { JSX } from "react";
import type { AiLinkInfo } from "../../core/canvas/link-view.js";
import { canvasStrings } from "../../core/canvas/strings.js";

export function CardLinkBadge({
  link,
  fresh,
  onSelect,
}: {
  link: AiLinkInfo;
  fresh?: boolean | undefined;
  onSelect: () => void;
}): JSX.Element {
  const count = link.count > 1 ? ` ${canvasStrings.linkMore(link.count)}` : "";
  return (
    <button
      type="button"
      className="bear-link bear-card-link"
      title={canvasStrings.linkRelated(link.otherTitle)}
      data-edge-id={link.edgeId}
      data-fresh={fresh ? "" : undefined}
      onClick={(event) => {
        event.stopPropagation();
        onSelect();
      }}
    >
      <span className="bear-card-link-star" aria-hidden="true">✦</span>
      <span className="bear-card-link-text">{`${link.label}${count}`}</span>
    </button>
  );
}
