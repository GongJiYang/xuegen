import { useCallback, useEffect, useRef, useState } from "react";
import { reuseNodes, type CanvasDoc, type CanvasPatch } from "@shared/canvas-doc.js";
import type { DataResultFor } from "@shared/data-protocol.js";
import * as client from "../client.js";
import { useVaultReload } from "../board/reload-registry.js";
import { realNowIso } from "../today.js";
import { isMissingCanvasError, reasonOf } from "./doc-error.js";
import { applyPendingPatches, prependPatch, replayPatches } from "./patch-queue.js";
import { armSession, createSession, type Session } from "./canvas-doc-session.js";
import { snapshotNodeContent } from "./held-patches.js";
import { applyLocalPatch, enqueueAccepted, flushForSend as startFlushForSend, maybeReleaseWaiters, overlayHeld, releaseWaiters } from "./canvas-doc-held.js";
import { registerCanvasWriteGate } from "./write-gate.js";
import { useCanvasUndo, type UndoOutcome } from "./use-canvas-undo.js";
import type { StepKind } from "./undo-step.js";

export type CanvasDocStatus = "idle" | "loading" | "ready" | "missing" | "error";

export interface CanvasDocStore {
  status: CanvasDocStatus;
  doc: CanvasDoc | null;
  error: string | null;
  apply(patch: CanvasPatch): void;
  applyStep(patch: CanvasPatch, kind: StepKind): string | null;
  undoStep(id?: string | undefined): UndoOutcome | null;
  redoStep(): UndoOutcome | null;
  retry(): void;
  flush(): void;
  reload(): Promise<CanvasDoc | null>;
}

export function useCanvasDoc(id: string | null): CanvasDocStore {
  const [status, setStatus] = useState<CanvasDocStatus>(id === null ? "idle" : "loading");
  const [doc, setDoc] = useState<CanvasDoc | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const docRef = useRef<CanvasDoc | null>(null);
  const sessionRef = useRef<Session | null>(null);
  const ticketRef = useRef(0);
  const pumpRef = useRef<(session: Session) => void>(() => undefined);
  const reloadRef = useRef<(session: Session, force: boolean) => Promise<CanvasDoc | null>>(() => Promise.resolve(null));

  const flushForSend = useCallback(
    (session: Session): Promise<void> | null =>
      startFlushForSend(session, () => armSession(session, pumpRef.current, true)),
    [],
  );

  const reloadDoc = useCallback((session: Session, force = false): Promise<CanvasDoc | null> => {
    const ticket = session.ticket;
    session.readSeq += 1;
    const readSeq = session.readSeq;
    const savedSeq = session.savedSeq;
    return client
      .data({ kind: "canvas.read", id: session.id })
      .then((result) => {
        if (ticket !== ticketRef.current || sessionRef.current !== session) return null;
        if (readSeq !== session.readSeq) return null;
        if (session.inFlight !== null || session.waiting.length > 0) {
          session.reloadPending = true;
          if (force) session.reloadPendingForce = true;
          return null;
        }
        if (savedSeq !== session.savedSeq) return reloadRef.current(session, force);
        const current = docRef.current;
        if (!result.ok) {
          if (current === null) {
            if (isMissingCanvasError(result.error)) {
              docRef.current = null;
              setDoc(null);
              setStatus("missing");
            } else {
              setStatus("error");
            }
          } else if (isMissingCanvasError(result.error)) {
            docRef.current = null;
            setDoc(null);
            setStatus("missing");
          }
          setError(result.error);
          releaseWaiters(session);
          return null;
        }
        if (!force && current !== null && result.data.xuegen.updated === current.xuegen.updated) return current;
        let nextDoc: CanvasDoc;
        let problem: string | null = null;
        if (current === null) {
          session.initialContent = snapshotNodeContent(result.data);
          const applied = applyPendingPatches(result.data, session.pending, realNowIso());
          session.pending = [];
          nextDoc = applied.doc;
          problem = applied.problem;
          enqueueAccepted(session, applied.accepted);
        } else {
          nextDoc = overlayHeld(reuseNodes(current, result.data), session);
        }
        docRef.current = nextDoc;
        setDoc(nextDoc);
        setStatus("ready");
        setError(problem);
        if (session.waiting.length > 0) armSession(session, pumpRef.current, true);
        maybeReleaseWaiters(session);
        return nextDoc;
      })
      .catch((reason: unknown) => {
        if (ticket !== ticketRef.current || sessionRef.current !== session) return null;
        if (readSeq !== session.readSeq) return null;
        if (docRef.current === null) setStatus("error");
        setError(reasonOf(reason));
        releaseWaiters(session);
        return null;
      });
  }, []);

  const pump = useCallback(
    function runPump(session: Session): void {
      if (session.inFlight !== null) return;
      const item = session.waiting[0];
      if (item === undefined) {
        session.forceAll = false;
        session.forceHead = false;
        return;
      }
      session.waiting = session.waiting.slice(1);
      session.inFlight = item;
      const ticket = session.ticket;
      const finish = (result: DataResultFor<"canvas.patch">): void => {
        session.inFlight = null;
        const current = ticket === ticketRef.current && sessionRef.current === session;
        if (!result.ok) {
          session.waiting = prependPatch(session.waiting, item.patch);
          session.failed = true;
          if (current) setError(result.error);
          maybeReleaseWaiters(session);
          return;
        }
        session.failed = false;
        session.savedSeq += 1;
        const remaining = session.waiting.map((entry) => entry.patch);
        const currentDoc = docRef.current;
        const serverDoc = currentDoc === null ? result.data.doc : reuseNodes(currentDoc, result.data.doc);
        const baseDoc = remaining.length === 0 ? serverDoc : replayPatches(serverDoc, remaining, realNowIso());
        const nextDoc = overlayHeld(baseDoc, session);
        if (current) {
          docRef.current = nextDoc;
          setDoc(nextDoc);
          setError(null);
        }
        if (session.waiting.length === 0) {
          session.forceAll = false;
          session.forceHead = false;
          if (result.data.changed) session.skipOwnReload = true;
          if (current && session.reloadPending) {
            const force = session.reloadPendingForce;
            session.reloadPending = false;
            session.reloadPendingForce = false;
            session.skipOwnReload = false;
            reloadDoc(session, force);
          }
          maybeReleaseWaiters(session);
          return;
        }
        armSession(session, runPump, false);
      };
      void client
        .data({ kind: "canvas.patch", id: session.id, patch: item.patch })
        .then(finish)
        .catch((reason: unknown) => {
          finish({ ok: false, code: "unknown", error: reasonOf(reason) });
        });
    },
    [reloadDoc],
  );

  useEffect(() => {
    pumpRef.current = pump;
    reloadRef.current = reloadDoc;
  }, [pump, reloadDoc]);

  const flushSession = useCallback(
    (session: Session): void => {
      session.held = [];
      session.forceAll = true;
      armSession(session, pump, true);
      if (session.waiting.length === 0 && session.inFlight === null) releaseWaiters(session);
    },
    [pump],
  );

  const applyPatch = useCallback(
    (patch: CanvasPatch): { changed: boolean; doc: CanvasDoc | null } => {
      const session = sessionRef.current;
      if (session === null) return { changed: false, doc: docRef.current };
      const current = docRef.current;
      if (current === null) {
        session.pending.push(patch);
        return { changed: false, doc: null };
      }
      const result = applyLocalPatch(session, current, patch, realNowIso());
      if (result.error !== undefined) {
        setError(result.error);
        return { changed: false, doc: current };
      }
      if (!result.changed) return { changed: false, doc: current };
      docRef.current = result.doc;
      setDoc(result.doc);
      setError(null);
      if (result.held === true) return { changed: true, doc: result.doc };
      if (session.inFlight === null) armSession(session, pump, session.forceHead);
      maybeReleaseWaiters(session);
      return { changed: true, doc: result.doc };
    },
    [pump],
  );

  const apply = useCallback((patch: CanvasPatch): void => {
    applyPatch(patch);
  }, [applyPatch]);

  const { applyStep, undoStep, redoStep } = useCanvasUndo({ canvasId: id, docRef, applyPatch });

  const retry = useCallback((): void => {
    const session = sessionRef.current;
    if (session !== null && docRef.current !== null) {
      session.forceHead = true;
      session.failed = false;
      setError(null);
      armSession(session, pump, true);
      return;
    }
    setAttempt((value) => value + 1);
  }, [pump]);

  const flush = useCallback((): void => {
    const session = sessionRef.current;
    if (session === null) return;
    flushSession(session);
  }, [flushSession]);

  const reload = useCallback((): Promise<CanvasDoc | null> => {
    const session = sessionRef.current;
    if (session === null) return Promise.resolve(null);
    session.skipOwnReload = false;
    if (session.inFlight !== null || session.waiting.length > 0) {
      session.reloadPending = true;
      session.reloadPendingForce = true;
      return Promise.resolve(docRef.current);
    }
    return reloadDoc(session, true);
  }, [reloadDoc]);

  useEffect(() => {
    const previous = sessionRef.current;
    if (previous !== null) {
      flushSession(previous);
      sessionRef.current = null;
    }
    ticketRef.current += 1;
    const ticket = ticketRef.current;
    docRef.current = null;
    setDoc(null);
    setError(null);
    if (id === null) {
      setStatus("idle");
      return;
    }
    setStatus("loading");
    const session = createSession(id, ticket);
    sessionRef.current = session;
    const unregister = registerCanvasWriteGate(id, () =>
      sessionRef.current === session ? flushForSend(session) : null,
    );
    void reloadDoc(session, true);
    return () => {
      unregister();
      ticketRef.current += 1;
      const current = sessionRef.current;
      if (current !== null) {
        flushSession(current);
        sessionRef.current = null;
      }
    };
  }, [id, attempt, flushSession, reloadDoc, flushForSend]);

  const onVaultReload = useCallback((scope?: "canvas"): void => {
    const session = sessionRef.current;
    if (session === null) return;
    if (session.inFlight !== null || session.waiting.length > 0) {
      if (scope !== "canvas") session.reloadPending = true;
      return;
    }
    if (scope === "canvas" && session.skipOwnReload) {
      session.skipOwnReload = false;
      return;
    }
    reloadDoc(session);
  }, [reloadDoc]);

  useVaultReload(onVaultReload, "canvas");

  useEffect(() => {
    const onPageHide = (): void => {
      const session = sessionRef.current;
      if (session !== null) flushSession(session);
    };
    window.addEventListener("pagehide", onPageHide);
    return () => window.removeEventListener("pagehide", onPageHide);
  }, [flushSession]);

  return { status, doc, error, apply, applyStep, undoStep, redoStep, retry, flush, reload };
}
