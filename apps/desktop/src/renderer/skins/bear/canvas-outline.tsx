import { Fragment, memo, useCallback, useEffect, useState, type JSX } from "react";
import type { CanvasColor } from "@shared/lesson-canvas.js";
import { clip } from "@shared/clip.js";
import type { CanvasNodeView } from "../../core/lesson-canvas/graph.js";
import { canvasStrings } from "../../core/lesson-canvas/strings.js";
import { InlineText } from "./inline-text.js";

export function readOutlineOpen(): boolean {
  try {
    return window.localStorage.getItem("xuegen.canvas.outline") !== "0";
  } catch {
    return true;
  }
}

export function writeOutlineOpen(open: boolean): void {
  try {
    window.localStorage.setItem("xuegen.canvas.outline", open ? "1" : "0");
  } catch {
    return;
  }
}

export function useOutlineOpen(): {
  persistedOpen: boolean;
  narrowOpen: boolean;
  togglePersisted(): void;
  toggleNarrow(): void;
  closeNarrow(): void;
} {
  const [persistedOpen, setPersistedOpen] = useState(readOutlineOpen);
  const [narrowOpen, setNarrowOpen] = useState(false);
  const togglePersisted = useCallback(() => {
    setPersistedOpen((previous) => {
      const next = !previous;
      writeOutlineOpen(next);
      return next;
    });
  }, []);
  const toggleNarrow = useCallback(() => {
    setNarrowOpen((previous) => !previous);
  }, []);
  const closeNarrow = useCallback(() => {
    setNarrowOpen(false);
  }, []);
  return { persistedOpen, narrowOpen, togglePersisted, toggleNarrow, closeNarrow };
}

function short(value: string): string {
  return clip(value.trim(), 16);
}

function cardOfNote(node: Extract<CanvasNodeView, { kind: "note" }>, byId: ReadonlyMap<string, CanvasNodeView>): string | null {
  const seen = new Set<string>();
  let parent = node.note.parent;
  while (parent !== null && !seen.has(parent)) {
    seen.add(parent);
    const entry = byId.get(parent);
    if (entry === undefined) return parent.startsWith("card:") ? parent : null;
    if (entry.kind === "card") return entry.id;
    if (entry.kind === "ask" || entry.kind === "question") return entry.cardId;
    parent = entry.kind === "note" ? entry.note.parent : null;
  }
  return null;
}

function kidLabel(node: Exclude<CanvasNodeView, { kind: "card" | "root" }>): string {
  if (node.kind === "ask") {
    const question = node.asks[0]?.question ?? "";
    if (question.trim() === "") return canvasStrings.askPara(node.paragraph + 1);
    return `问 ${short(question)}`;
  }
  if (node.kind === "question") return `问 ${short(node.note.question)}`;
  const body = node.note.text.trim() !== "" ? node.note.text : (node.note.quote ?? "");
  return `笔记 ${body.trim() === "" ? canvasStrings.emptyNote : short(body)}`;
}

export const CanvasOutline = memo(function CanvasOutline({
  nodes,
  total,
  selected,
  focusN,
  onGo,
  onGenerate,
  held = false,
  writing,
  open,
  onToggle,
  colors,
  narrow = false,
  onClose,
}: {
  nodes: readonly CanvasNodeView[];
  total: number | null;
  selected: string | null;
  focusN: number | null;
  onGo(id: string): void;
  onGenerate(): void;
  held?: boolean;
  writing: boolean;
  open: boolean;
  onToggle(): void;
  colors?: Readonly<Record<string, CanvasColor>> | undefined;
  narrow?: boolean | undefined;
  onClose?: (() => void) | undefined;
}): JSX.Element {
  const byId = new Map(nodes.map((node) => [node.id, node]));
  const shown = nodes.filter((node) => node.kind === "card").length;
  useEffect(() => {
    if (!narrow || !open || onClose === undefined) return;
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === "Escape" && !event.defaultPrevented) onClose();
    };
    const onPointerDown = (event: PointerEvent): void => {
      const target = event.target;
      if (!(target instanceof Element)) return;
      if (target.closest(".bear-canvas") === null) return;
      if (
        target.closest(
          ".bear-canvas-outline, .bear-canvas-ending, .bear-canvas-ask, button, a, input, textarea, select",
        ) !== null
      ) {
        return;
      }
      onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    document.addEventListener("pointerdown", onPointerDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("pointerdown", onPointerDown);
    };
  }, [narrow, open, onClose]);
  if (narrow && !open) {
    const count = total === null ? `${shown}` : `${shown} / ${total}`;
    return (
      <button
        type="button"
        className="bear-canvas-ol-btn"
        aria-label={canvasStrings.showOutline}
        onClick={onToggle}
      >
        {canvasStrings.outline} {count}{total === null ? "" : " ›"}
      </button>
    );
  }
  const go = (id: string): void => {
    onGo(id);
    if (narrow) onClose?.();
  };
  const orphanIds = new Set(
    nodes
      .filter((node) => node.kind === "note" && cardOfNote(node, byId) === null)
      .map((node) => node.id),
  );
  const firstOrphanId = nodes.find((node) => orphanIds.has(node.id))?.id ?? null;
  const renderKid = (node: Exclude<CanvasNodeView, { kind: "card" | "root" }>): JSX.Element => {
    const color = colors?.[node.id];
    return (
      <button
        type="button"
        key={node.id}
        className="bear-canvas-ol-kid"
        data-selected={selected === node.id ? "" : undefined}
        onClick={() => go(node.id)}
      >
        <span className="bear-node-dot" data-color={color ?? undefined} />
        <span>{kidLabel(node)}</span>
      </button>
    );
  };
  return (
    <nav className="bear-canvas-outline" aria-label={canvasStrings.outline} data-open={open ? "" : undefined}>
      <header>
        <span>{canvasStrings.outline}</span>
        <span>{shown}{total !== null ? ` / ${total}` : ""}</span>
        <button
          type="button"
          className="bear-link bear-link--soft"
          aria-label={open ? canvasStrings.hideOutline : canvasStrings.showOutline}
          onClick={onToggle}
        >
          {open ? "‹" : "›"}
        </button>
      </header>
      {open && (
        <>
          {nodes.map((node) => {
            if (node.kind === "root") return null;
            if (node.kind === "card") {
              const color = colors?.[node.id];
              return (
                <button
                  type="button"
                  key={node.id}
                  className="bear-canvas-ol-card"
                  data-current={focusN === node.card.card.n ? "" : undefined}
                  data-selected={selected === node.id ? "" : undefined}
                  onClick={() => go(node.id)}
                >
                  <span className="n">{node.card.card.n}</span>
                  <span className="t">
                    <InlineText text={node.card.card.title} />
                  </span>
                  {color !== undefined && <span className="bear-node-dot" data-color={color} />}
                </button>
              );
            }
            if (node.kind === "note" && orphanIds.has(node.id)) {
              return (
                <Fragment key={node.id}>
                  {node.id === firstOrphanId && (
                    <p className="bear-canvas-ol-sep">{canvasStrings.otherNodes}</p>
                  )}
                  {renderKid(node)}
                </Fragment>
              );
            }
            return renderKid(node);
          })}
          {total !== null && shown < total && (
            <>
              <p className="bear-canvas-ol-left">{canvasStrings.left(total - shown)}</p>
              <button type="button" className="bear-btn bear-btn-ghost" disabled={writing || held} onClick={onGenerate}>
                {writing ? canvasStrings.writing : canvasStrings.generate}
              </button>
            </>
          )}
        </>
      )}
    </nav>
  );
});
