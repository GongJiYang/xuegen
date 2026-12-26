import { useCallback, useRef } from "react";
import type { LiveView } from "../../core/lesson-canvas/use-live-view.js";

export function useCanvasAttach(live: LiveView): {
  viewportRef: React.RefObject<HTMLDivElement | null>;
  worldRef: React.RefObject<HTMLDivElement | null>;
  attachViewport: (element: HTMLDivElement | null) => void;
  attachWorld: (element: HTMLDivElement | null) => void;
} {
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const worldRef = useRef<HTMLDivElement | null>(null);
  const { attach } = live;
  const attachViewport = useCallback(
    (element: HTMLDivElement | null) => {
      viewportRef.current = element;
      attach(worldRef.current, element);
    },
    [attach],
  );
  const attachWorld = useCallback(
    (element: HTMLDivElement | null) => {
      worldRef.current = element;
      attach(element, viewportRef.current);
    },
    [attach],
  );
  return { viewportRef, worldRef, attachViewport, attachWorld };
}
