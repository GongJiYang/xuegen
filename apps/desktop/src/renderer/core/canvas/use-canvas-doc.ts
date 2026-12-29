import { useCallback, useEffect, useRef, useState } from "react";
import { applyCanvasPatch, reuseNodes, type CanvasDoc, type CanvasPatch } from "@shared/canvas-doc.js";
import type { DataResultFor } from "@shared/data-protocol.js";
import * as client from "../client.js";
import { useVaultReload } from "../board/reload-registry.js";
import { realNowIso } from "../today.js";
import { isMissingCanvasError, reasonOf } from "./doc-error.js";
import {
  TEXT_PATCH_DELAY_MS,
  classifyPatch,
  enqueuePatch,
  prependPatch,
  replayPatches,
  type QueuedPatch,
} from "./patch-queue.js";

export type CanvasDocStatus = "idle" | "loading" | "ready" | "missing" | "error";

export interface CanvasDocStore {
  status: CanvasDocStatus;
  doc: CanvasDoc | null;
  error: string | null;
  apply(patch: CanvasPatch): void;
  retry(): void;
  flush(): void;
  reload(): Promise<CanvasDoc | null>;
}

interface Session {
  id: string;
  ticket: number;
  waiting: QueuedPatch[];
  inFlight: QueuedPatch | null;
  timer: ReturnType<typeof setTimeout> | null;
  forceAll: boolean;
  forceHead: boolean;
  failed: boolean;
  reloadPending: boolean;
  reloadPendingForce: boolean;
  skipOwnReload: boolean;
  lastChangeAt: number;
}

function clearTimer(session: Session): void {
  if (session.timer === null) return;
  clearTimeout(session.timer);
  session.timer = null;
}

function armSession(session: Session, pump: (session: Session) => void, immediate: boolean): void {
  clearTimer(session);
  if (session.inFlight !== null || session.waiting.length === 0) return;
  const head = session.waiting[0];
  if (head === undefined) return;
  const bypass = immediate || session.forceAll || session.forceHead;
  if (head.kind === "text" && !bypass) {
    const wait = TEXT_PATCH_DELAY_MS - (Date.now() - session.lastChangeAt);
    if (wait > 0) {
      session.timer = setTimeout(() => {
        session.timer = null;
        pump(session);
      }, wait);
      return;
    }
  }
  session.forceHead = false;
  pump(session);
}

export function useCanvasDoc(id: string | null): CanvasDocStore {
  const [status, setStatus] = useState<CanvasDocStatus>(id === null ? "idle" : "loading");
  const [doc, setDoc] = useState<CanvasDoc | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const docRef = useRef<CanvasDoc | null>(null);
  const sessionRef = useRef<Session | null>(null);
  const ticketRef = useRef(0);

  const reloadDoc = useCallback((session: Session, force = false): Promise<CanvasDoc | null> => {
    const ticket = session.ticket;
    return client
      .data({ kind: "canvas.read", id: session.id })
      .then((result) => {
        if (ticket !== ticketRef.current || sessionRef.current !== session) return null;
        if (session.inFlight !== null || session.waiting.length > 0) {
          session.reloadPending = true;
          if (force) session.reloadPendingForce = true;
          return null;
        }
        if (!result.ok) {
          if (isMissingCanvasError(result.error)) {
            docRef.current = null;
            setDoc(null);
            setStatus("missing");
          }
          setError(result.error);
          return null;
        }
        const current = docRef.current;
        if (!force && current !== null && result.data.xuegen.updated === current.xuegen.updated) return current;
        const nextDoc = current === null ? result.data : reuseNodes(current, result.data);
        docRef.current = nextDoc;
        setDoc(nextDoc);
        setStatus("ready");
        setError(null);
        return nextDoc;
      })
      .catch((reason: unknown) => {
        if (ticket !== ticketRef.current || sessionRef.current !== session) return null;
        setError(reasonOf(reason));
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
          return;
        }
        session.failed = false;
        const remaining = session.waiting.map((entry) => entry.patch);
        const currentDoc = docRef.current;
        const serverDoc = currentDoc === null ? result.data.doc : reuseNodes(currentDoc, result.data.doc);
        const nextDoc = remaining.length === 0 ? serverDoc : replayPatches(serverDoc, remaining, realNowIso());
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

  const flushSession = useCallback(
    (session: Session): void => {
      session.forceAll = true;
      armSession(session, pump, true);
    },
    [pump],
  );

  const apply = useCallback(
    (patch: CanvasPatch): void => {
      const session = sessionRef.current;
      const current = docRef.current;
      if (session === null || current === null) return;
      const result = applyCanvasPatch(current, patch, realNowIso());
      if (!result.ok) {
        setError(result.reason);
        return;
      }
      if (!result.changed) return;
      docRef.current = result.doc;
      setDoc(result.doc);
      setError(null);
      const kind = classifyPatch(patch);
      session.lastChangeAt = Date.now();
      session.waiting = enqueuePatch(session.waiting, patch);
      if (session.failed || kind !== "text") session.forceHead = true;
      session.failed = false;
      if (session.inFlight !== null) return;
      armSession(session, pump, session.forceHead);
    },
    [pump],
  );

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
      session.reloadPending = true; session.reloadPendingForce = true; return Promise.resolve(docRef.current);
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
    const session: Session = {
      id,
      ticket,
      waiting: [],
      inFlight: null,
      timer: null,
      forceAll: false,
      forceHead: false,
      failed: false,
      reloadPending: false,
      reloadPendingForce: false,
      skipOwnReload: false,
      lastChangeAt: 0,
    };
    sessionRef.current = session;
    void client
      .data({ kind: "canvas.read", id })
      .then((result) => {
        if (ticket !== ticketRef.current) return;
        if (!result.ok) {
          setStatus(isMissingCanvasError(result.error) ? "missing" : "error");
          setError(result.error);
          return;
        }
        docRef.current = result.data;
        setDoc(result.data);
        setStatus("ready");
        setError(null);
      })
      .catch((reason: unknown) => {
        if (ticket !== ticketRef.current) return;
        setStatus("error");
        setError(reasonOf(reason));
      });
    return () => {
      ticketRef.current += 1;
      const current = sessionRef.current;
      if (current !== null) {
        flushSession(current);
        sessionRef.current = null;
      }
    };
  }, [id, attempt, flushSession]);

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

  return { status, doc, error, apply, retry, flush, reload };
}
