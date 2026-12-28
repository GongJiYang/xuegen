import { useCallback, useEffect, useRef, useState } from "react";
import * as client from "../client.js";
import type { NavPage } from "../nav/use-nav-page.js";
import { todayKey } from "../today.js";
import { canvasStrings } from "./strings.js";
import type { CanvasesResource } from "./use-canvases.js";

function reasonOf(reason: unknown): string {
  return reason instanceof Error ? reason.message : String(reason);
}

export interface SubjectCanvasOptions {
  canvases: Pick<CanvasesResource, "items" | "reload">;
  page: NavPage;
  activeCanvasId: string | null;
  openCanvas(id: string, fitAll?: boolean): void;
  showToast(message: string): void;
}

export interface SubjectCanvasController {
  open(subjectId: string): void;
  opened: { canvasId: string; subject: string } | null;
}

export function useSubjectCanvas(options: SubjectCanvasOptions): SubjectCanvasController {
  const { canvases, openCanvas, page, activeCanvasId, showToast } = options;
  const { items, reload } = canvases;
  const tokenRef = useRef(0);
  const pendingRef = useRef<string | null>(null);
  const [opened, setOpened] = useState<{ canvasId: string; subject: string } | null>(null);

  useEffect(() => {
    tokenRef.current += 1;
    pendingRef.current = null;
  }, [page, activeCanvasId]);

  useEffect(
    () => () => {
      tokenRef.current += 1;
      pendingRef.current = null;
    },
    [],
  );

  const open = useCallback(
    (subjectId: string): void => {
      const home = items.find((item) => item.home === true && item.subject === subjectId);
      if (home !== undefined) {
        tokenRef.current += 1;
        pendingRef.current = null;
        setOpened({ canvasId: home.id, subject: subjectId });
        openCanvas(home.id);
        return;
      }
      if (pendingRef.current === subjectId) return;
      pendingRef.current = subjectId;
      const token = (tokenRef.current += 1);
      void client
        .data({ kind: "canvas.openSubject", subject: subjectId, today: todayKey() })
        .then((result) => {
          if (token !== tokenRef.current) return;
          pendingRef.current = null;
          if (!result.ok) {
            showToast(canvasStrings.subjectOpenFailed(result.error));
            return;
          }
          setOpened({ canvasId: result.data.canvasId, subject: subjectId });
          reload();
          openCanvas(result.data.canvasId, result.data.created);
        })
        .catch((reason: unknown) => {
          if (token !== tokenRef.current) return;
          pendingRef.current = null;
          showToast(canvasStrings.subjectOpenFailed(reasonOf(reason)));
        });
    },
    [items, openCanvas, reload, showToast],
  );

  return { open, opened };
}
