import { useRef, useState, type CSSProperties, type JSX } from "react";
import { CANVAS_COLORS, type CanvasColor, type CanvasLink } from "@shared/lesson-canvas.js";
import { canvasStrings } from "../../core/lesson-canvas/strings.js";

export interface CanvasLinkToolAnchor {
  left: number;
  top: number;
}

export function CanvasLinkTool({
  link,
  anchor,
  onColor,
  onLabel,
  onRemove,
  boxed = false,
  hidden = false,
}: {
  link: CanvasLink;
  anchor: CanvasLinkToolAnchor;
  onColor: (color: CanvasColor | null) => void;
  onLabel: (label: string) => void;
  onRemove: () => void;
  boxed?: boolean | undefined;
  hidden?: boolean | undefined;
}): JSX.Element {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(link.label);
  const doneRef = useRef(false);

  const startEdit = (): void => {
    setDraft(link.label);
    doneRef.current = false;
    setEditing(true);
  };

  const commit = (): void => {
    if (doneRef.current) return;
    doneRef.current = true;
    setEditing(false);
    onLabel(draft.trim());
  };

  const cancel = (): void => {
    doneRef.current = true;
    setEditing(false);
  };

  const swatches = CANVAS_COLORS.map((entry) => (
    <button
      key={`color:${entry}`}
      type="button"
      className="bear-canvas-sw"
      style={{ "--c": `var(--canvas-${entry})` } as CSSProperties}
      aria-label={canvasStrings.colorNames[entry]}
      aria-pressed={link.color === entry}
      onClick={() => onColor(entry)}
    />
  ));
  swatches.push(
    <button
      key="color:none"
      type="button"
      className="bear-canvas-sw"
      style={{ "--c": "transparent" } as CSSProperties}
      aria-label={canvasStrings.noColor}
      aria-pressed={link.color === null}
      onClick={() => onColor(null)}
    />,
  );

  return (
    <div
      className="bear-float bear-canvas-float bear-canvas-link-tool"
      style={{
        left: anchor.left,
        top: anchor.top,
        ...(boxed ? { transform: "none" } : {}),
        ...(hidden ? { visibility: "hidden", pointerEvents: "none" } : {}),
      }}
    >
      {swatches}
      <span className="bear-float-sep" />
      {editing ? (
        <input
          className="bear-input bear-input--sm"
          aria-label={link.label === "" ? canvasStrings.linkAddLabel : canvasStrings.linkEditLabel}
          placeholder={canvasStrings.linkLabelPlaceholder}
          maxLength={80}
          autoFocus
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          onBlur={commit}
          onKeyDown={(event) => {
            if (event.key === "Escape") {
              event.preventDefault();
              cancel();
              return;
            }
            if (event.key !== "Enter" || event.nativeEvent.isComposing) return;
            event.preventDefault();
            commit();
          }}
        />
      ) : (
        <button type="button" className="bear-float-btn" onClick={startEdit}>
          {link.label === "" ? canvasStrings.linkAddLabel : canvasStrings.linkEditLabel}
        </button>
      )}
      <span className="bear-float-sep" />
      <button type="button" className="bear-float-btn" aria-label={canvasStrings.linkRemove} onClick={onRemove}>
        {canvasStrings.remove}
      </button>
    </div>
  );
}
