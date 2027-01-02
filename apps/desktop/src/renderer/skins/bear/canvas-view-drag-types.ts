import type { CanvasPoint } from "@shared/lesson-canvas.js";
import type { CanvasAction } from "../../core/lesson-canvas/state.js";
import type { LiveView } from "../../core/lesson-canvas/use-live-view.js";
import type { CanvasView } from "../../core/lesson-canvas/viewport.js";
import type { DragMove, FastDrag } from "./canvas-fast-drag.js";

export type DragState =
  | {
      kind: "pan";
      pointerId: number;
      startX: number;
      startY: number;
      from: CanvasView;
      moved: boolean;
      captured: boolean;
      root: HTMLDivElement;
    }
  | {
      kind: "node";
      pointerId: number;
      startX: number;
      startY: number;
      from: CanvasPoint;
      id: string;
      ids: readonly string[];
      slot: HTMLElement | null;
      moved: boolean;
      captured: boolean;
      point: CanvasPoint | null;
      fast: FastDrag | null;
      root: HTMLDivElement;
    };

export interface PointerOptions {
  live: LiveView;
  positions: ReadonlyMap<string, CanvasPoint>;
  dispatch: (action: CanvasAction) => void;
  stack: { panes: readonly unknown[]; close(index: number): void };
  selected: string | null;
  setSelected: (id: string | null) => void;
  selectedIds?: readonly string[] | undefined;
  onNodeDown?: ((id: string) => void) | undefined;
  onNodeClick?: ((id: string) => void) | undefined;
  onNodeDrop?: ((id: string, to: CanvasPoint) => void) | undefined;
  onNodesDrop?: ((moves: readonly DragMove[]) => void) | undefined;
  onBlankClick?: (() => void) | undefined;
  onEscape?: (() => boolean) | undefined;
  fastDrag?: boolean | undefined;
  viewOnly?: boolean | undefined;
}
