import type { JSX } from "react";
import type { ChatMessage } from "@shared/protocol.js";
import type { ThreadProps } from "../contract.js";
import { endingMaxHeight } from "../../core/lesson-canvas/ending-height.js";
import { CanvasEndBarContext, CanvasEndContext } from "./canvas-end-context.js";

export function CanvasEndBarLayer({
  ending,
  renderMessage,
  open,
  setOpen,
  overlay,
  composerTop,
}: {
  ending: ChatMessage;
  renderMessage: ThreadProps["renderMessage"];
  open: boolean;
  setOpen(open: boolean): void;
  overlay: HTMLElement | null;
  composerTop: number | null;
}): JSX.Element {
  return (
    <CanvasEndContext.Provider value={renderMessage}>
      <CanvasEndBarContext.Provider value={{ open, setOpen, overlay, composerTop }}>
        {renderMessage(ending, false)}
      </CanvasEndBarContext.Provider>
    </CanvasEndContext.Provider>
  );
}

export function CanvasEndWideLayer({
  ending,
  renderMessage,
  composerTop,
  waiting,
}: {
  ending: ChatMessage;
  renderMessage: ThreadProps["renderMessage"];
  composerTop: number | null;
  waiting: boolean;
}): JSX.Element {
  return (
    <CanvasEndContext.Provider value={renderMessage}>
      <div
        className="bear-canvas-ending"
        style={
          composerTop === null
            ? undefined
            : { maxHeight: endingMaxHeight(composerTop, 56, waiting) }
        }
      >
        {renderMessage(ending, false)}
      </div>
    </CanvasEndContext.Provider>
  );
}
