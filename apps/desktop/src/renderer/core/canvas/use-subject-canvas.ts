import { useCallback, useEffect, useRef, useState } from "react";
import { pickSubjectHomeCanvas } from "@shared/canvas-home.js";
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
  openCanvas(id: string, fitAll?: boolean): void;
  showToast(message: string): void;
  guardOpen?: ((subjectId: string, proceed: () => void) => void) | undefined;
}

export interface SubjectCanvasController {
  open(subjectId: string): void;
  cancel(): void;
  opened: { canvasId: string; subject: string } | null;
  failure: { subject: string; nonce: number } | null;
}

export function useSubjectCanvas(options: SubjectCanvasOptions): SubjectCanvasController {
  const { canvases, openCanvas, page, showToast } = options;
  const { items, reload } = canvases;
  const tokenRef = useRef(0);
  const pendingRef = useRef<string | null>(null);
  const failureRef = useRef(0);
  const [opened, setOpened] = useState<{ canvasId: string; subject: string } | null>(null);
  const [failure, setFailure] = useState<{ subject: string; nonce: number } | null>(null);

  const fail = useCallback((subjectId: string): void => {
    failureRef.current += 1;
    setFailure({ subject: subjectId, nonce: failureRef.current });
  }, []);

  useEffect(() => {
    tokenRef.current += 1;
    pendingRef.current = null;
  }, [page]);

  useEffect(
    () => () => {
      tokenRef.current += 1;
      pendingRef.current = null;
    },
    [],
  );

  const cancel = useCallback((): void => {
    tokenRef.current += 1;
    pendingRef.current = null;
  }, []);

  const guardOpen = options.guardOpen;
  const open = useCallback(
    (subjectId: string): void => {
      const proceed = (): void => {
        const home = pickSubjectHomeCanvas(items, subjectId);
        if (home !== null) {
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
              fail(subjectId);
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
            fail(subjectId);
            showToast(canvasStrings.subjectOpenFailed(reasonOf(reason)));
          });
      };
      if (guardOpen === undefined) proceed();
      else guardOpen(subjectId, proceed);
    },
    [items, openCanvas, reload, showToast, fail, guardOpen],
  );

  return { open, cancel, opened, failure };
}
