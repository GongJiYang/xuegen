import { useCallback, useEffect, useRef, useState, type ReactElement } from "react";
import { isSubjectTrashed, type SidebarLayout, type SidebarLayoutOp } from "@shared/sidebar-layout.js";
import type { SidebarUpdateOutcome } from "../../core/nav/use-sidebar-layout.js";
import { navStrings } from "../../core/nav/strings.js";
import { ConfirmDialog } from "./confirm-dialog.js";

interface OpenRequest {
  subjectId: string;
  proceed(): void;
  cancel?(): void;
}

interface PendingPrompt extends OpenRequest {
  title: string;
}

export interface SubjectOpenGuard {
  gate(subjectId: string, proceed: () => void, cancel?: () => void): void;
  dialog: ReactElement;
}

export function useSubjectOpenGuard(input: {
  layout: SidebarLayout | null;
  loaded: boolean;
  titleOf(id: string): string;
  update(op: SidebarLayoutOp): Promise<SidebarUpdateOutcome>;
  onRestoreFailed(reason: string): void;
  onCancelled?(): void;
  onRestored?(): void;
}): SubjectOpenGuard {
  const { layout, loaded, titleOf, update, onRestoreFailed, onCancelled, onRestored } = input;
  const layoutRef = useRef(layout);
  const loadedRef = useRef(loaded);
  const promptRef = useRef<PendingPrompt | null>(null);
  const queueRef = useRef<OpenRequest[]>([]);
  const restoringRef = useRef(false);
  const [prompt, setPrompt] = useState<PendingPrompt | null>(null);
  const [restoring, setRestoring] = useState(false);
  useEffect(() => {
    layoutRef.current = layout;
    loadedRef.current = loaded;
  }, [layout, loaded]);
  const openPrompt = useCallback((request: OpenRequest): void => {
    const next: PendingPrompt = { ...request, title: titleOf(request.subjectId) };
    promptRef.current = next;
    setPrompt(next);
  }, [titleOf]);
  const handleRequest = useCallback(
    (request: OpenRequest): void => {
      if (isSubjectTrashed(layoutRef.current, request.subjectId)) openPrompt(request);
      else request.proceed();
    },
    [openPrompt],
  );
  const drain = useCallback((): void => {
    if (!loadedRef.current || promptRef.current !== null) return;
    while (queueRef.current.length > 0 && promptRef.current === null) {
      const next = queueRef.current.shift();
      if (next !== undefined) handleRequest(next);
    }
  }, [handleRequest]);
  useEffect(() => {
    drain();
  }, [drain, loaded, layout, prompt]);
  const gate = useCallback(
    (subjectId: string, proceed: () => void, cancel?: () => void): void => {
      const request: OpenRequest = { subjectId, proceed, ...(cancel === undefined ? {} : { cancel }) };
      if (!loadedRef.current || promptRef.current !== null) {
        queueRef.current.push(request);
        drain();
        return;
      }
      handleRequest(request);
    },
    [drain, handleRequest],
  );
  const closePrompt = useCallback((): void => {
    promptRef.current = null;
    setPrompt(null);
    drain();
  }, [drain]);
  const cancel = useCallback((): void => {
    const current = promptRef.current;
    closePrompt();
    current?.cancel?.();
    onCancelled?.();
  }, [closePrompt, onCancelled]);
  const confirm = useCallback((): void => {
    const current = promptRef.current;
    if (current === null || restoringRef.current) return;
    promptRef.current = null;
    setPrompt(null);
    restoringRef.current = true;
    setRestoring(true);
    void update({ op: "restoreItem", key: `subject:${current.subjectId}` })
      .then((outcome) => {
        if (outcome.ok) {
          current.proceed();
          onRestored?.();
          return;
        }
        current.cancel?.();
        onRestoreFailed(outcome.error);
      })
      .finally(() => {
        restoringRef.current = false;
        setRestoring(false);
        drain();
      });
  }, [drain, onRestoreFailed, onRestored, update]);
  const dialog = (
    <ConfirmDialog
      open={prompt !== null}
      title={prompt === null ? "" : navStrings.restoreSubjectTitle(prompt.title)}
      description={navStrings.restoreSubjectBody}
      confirmLabel={navStrings.restoreSubjectConfirm}
      cancelLabel={navStrings.cancel}
      busy={restoring}
      onConfirm={confirm}
      onCancel={cancel}
    />
  );
  return { gate, dialog };
}
