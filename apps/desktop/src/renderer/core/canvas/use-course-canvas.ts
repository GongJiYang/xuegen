import { useCallback, useEffect, useRef, useState } from "react";
import type {
  CanvasFromCoursePreviewResult,
  CanvasFromCourseResult,
} from "@shared/canvas-course.js";
import * as client from "../client.js";
import { useBoardResource } from "../board/use-resource.js";

function reasonOf(reason: unknown): string {
  return reason instanceof Error ? reason.message : String(reason);
}

export interface CourseCanvasController {
  preview: CanvasFromCoursePreviewResult | null;
  placing: boolean;
  error: string | null;
  place(): void;
}

export function useCourseCanvas({
  subject,
  today,
  onPlaced,
}: {
  subject: string;
  today: string;
  onPlaced?: ((result: CanvasFromCourseResult) => void) | undefined;
}): CourseCanvasController {
  const resource = useBoardResource(
    () => client.data({ kind: "canvas.fromCoursePreview", subject, today }),
    [subject, today],
    "canvas",
  );
  const key = `${subject}\u0000${today}`;
  const [placing, setPlacing] = useState(false);
  const [errorState, setErrorState] = useState<{ key: string; message: string | null }>({
    key,
    message: null,
  });
  const error = errorState.key === key ? errorState.message : null;
  const inFlight = useRef(false);
  const alive = useRef(true);
  const onPlacedRef = useRef(onPlaced);
  const reloadRef = useRef(resource.reload);
  useEffect(() => {
    onPlacedRef.current = onPlaced;
    reloadRef.current = resource.reload;
  }, [onPlaced, resource.reload]);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
  const place = useCallback((): void => {
    if (inFlight.current) return;
    inFlight.current = true;
    setPlacing(true);
    setErrorState({ key, message: null });
    void client
      .data({ kind: "canvas.fromCourse", subject, today })
      .then((result) => {
        if (!alive.current) return;
        if (!result.ok) {
          setErrorState({ key, message: result.error });
          return;
        }
        reloadRef.current();
        onPlacedRef.current?.(result.data);
      })
      .catch((reason: unknown) => {
        if (alive.current) setErrorState({ key, message: reasonOf(reason) });
      })
      .finally(() => {
        inFlight.current = false;
        if (alive.current) setPlacing(false);
      });
  }, [key, subject, today]);

  const preview = resource.state.status === "ready" ? resource.state.value : null;
  return { preview, placing, error, place };
}
