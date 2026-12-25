import { useCallback, useEffect, useRef, type RefObject } from "react";
import { useCanvasPlugin } from "../../core/canvas/plugins-context.js";
import { setTeachAhead } from "../../core/canvas/teach-store.js";

export function useCanvasPageTeachPlugins(
  canvasId: string,
  ahead: boolean,
): { aheadRef: RefObject<boolean>; canLink: () => boolean } {
  const teachOn = useCanvasPlugin("teach");
  const linkOn = useCanvasPlugin("link");
  const effectiveAhead = ahead && teachOn;
  const aheadRef = useRef(effectiveAhead);
  const linkRef = useRef(linkOn);
  useEffect(() => {
    aheadRef.current = effectiveAhead;
    setTeachAhead(canvasId, effectiveAhead);
  }, [canvasId, effectiveAhead]);
  useEffect(() => {
    linkRef.current = linkOn;
  }, [linkOn]);
  const canLink = useCallback((): boolean => linkRef.current, []);
  return { aheadRef, canLink };
}
