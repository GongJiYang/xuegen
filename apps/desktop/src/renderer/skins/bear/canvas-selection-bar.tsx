import { useCallback, useEffect, useState, type JSX, type RefObject } from "react";
import { canvasStrings } from "../../core/canvas/strings.js";
import { useCanvasPlugin } from "../../core/canvas/plugins-context.js";

interface SelectionBarState {
  text: string;
  nodeId: string;
  left: number;
  top: number;
}

function elementOf(node: Node | null): Element | null {
  if (node === null) return null;
  if (node instanceof Element) return node;
  return node.parentElement;
}

function clearSelection(): void {
  const selection = window.getSelection();
  if (selection === null) return;
  selection.removeAllRanges();
}

export function CanvasSelectionBar({
  viewportRef,
  onAsk,
  onNote,
}: {
  viewportRef: RefObject<HTMLDivElement | null>;
  onAsk: (text: string, nodeId: string) => void;
  onNote: (text: string, nodeId: string) => void;
}): JSX.Element | null {
  const askOn = useCanvasPlugin("ask");
  const [bar, setBar] = useState<SelectionBarState | null>(null);

  const update = useCallback((): void => {
    const selection = window.getSelection();
    if (selection === null || selection.rangeCount === 0 || selection.isCollapsed) {
      setBar(null);
      return;
    }
    const text = selection.toString().trim();
    if (text === "") {
      setBar(null);
      return;
    }
    const range = selection.getRangeAt(0);
    const startElement = elementOf(range.startContainer);
    const endElement = elementOf(range.endContainer);
    const startParagraph = startElement?.closest(".bear-lesson-p") ?? null;
    if (startParagraph === null) {
      setBar(null);
      return;
    }
    const nodeElement = startParagraph.closest(".bear-node");
    if (nodeElement === null) {
      setBar(null);
      return;
    }
    const kind = nodeElement.getAttribute("data-kind");
    if (kind !== "card" && kind !== "answer" && kind !== "concept") {
      setBar(null);
      return;
    }
    const endNode = endElement?.closest(".bear-node") ?? null;
    if (endNode !== nodeElement) {
      setBar(null);
      return;
    }
    const slot = nodeElement.closest<HTMLElement>("[data-node-slot]");
    const nodeId = slot?.dataset.nodeSlot;
    const canvas = viewportRef.current;
    if (nodeId === undefined || canvas === null || !canvas.contains(startParagraph)) {
      setBar(null);
      return;
    }
    const rangeRect = range.getBoundingClientRect();
    const rect =
      rangeRect.width === 0 && rangeRect.height === 0 ? startParagraph.getBoundingClientRect() : rangeRect;
    const canvasRect = canvas.getBoundingClientRect();
    setBar({
      text,
      nodeId,
      left: rect.left - canvasRect.left + rect.width / 2,
      top: rect.top - canvasRect.top - 8,
    });
  }, [viewportRef]);

  useEffect(() => {
    const canvas = viewportRef.current;
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key !== "Escape") return;
      setBar(null);
      clearSelection();
    };
    document.addEventListener("selectionchange", update);
    document.addEventListener("keydown", onKeyDown);
    canvas?.addEventListener("mouseup", update);
    canvas?.addEventListener("keyup", update);
    return () => {
      document.removeEventListener("selectionchange", update);
      document.removeEventListener("keydown", onKeyDown);
      canvas?.removeEventListener("mouseup", update);
      canvas?.removeEventListener("keyup", update);
    };
  }, [update, viewportRef]);

  if (bar === null) return null;

  const act = (action: (text: string, nodeId: string) => void): void => {
    action(bar.text, bar.nodeId);
    setBar(null);
    clearSelection();
  };

  return (
    <div
      className="bear-float bear-canvas-sel-float"
      role="toolbar"
      style={{ left: bar.left, top: bar.top }}
      onMouseDown={(event) => event.preventDefault()}
    >
      {askOn && (
        <button type="button" className="bear-float-btn" onClick={() => act(onAsk)}>
          {canvasStrings.selectionAsk}
        </button>
      )}
      <button type="button" className="bear-float-btn" onClick={() => act(onNote)}>
        {canvasStrings.selectionNote}
      </button>
    </div>
  );
}
