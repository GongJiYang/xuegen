import type { CanvasPatch } from "@shared/canvas-doc.js";
import { TEXT_PATCH_DELAY_MS, type QueuedPatch } from "./patch-queue.js";

export interface Session {
  id: string;
  ticket: number;
  waiting: QueuedPatch[];
  pending: CanvasPatch[];
  held: CanvasPatch[];
  waiters: Array<() => void>;
  initialContent: Map<string, string>;
  inFlight: QueuedPatch | null;
  timer: ReturnType<typeof setTimeout> | null;
  forceAll: boolean;
  forceHead: boolean;
  failed: boolean;
  reloadPending: boolean;
  reloadPendingForce: boolean;
  skipOwnReload: boolean;
  lastChangeAt: number;
  readSeq: number;
  savedSeq: number;
}

export function createSession(id: string, ticket: number): Session {
  return {
    id,
    ticket,
    waiting: [],
    pending: [],
    held: [],
    waiters: [],
    initialContent: new Map(),
    inFlight: null,
    timer: null,
    forceAll: false,
    forceHead: false,
    failed: false,
    reloadPending: false,
    reloadPendingForce: false,
    skipOwnReload: false,
    lastChangeAt: 0,
    readSeq: 0,
    savedSeq: 0,
  };
}

function clearTimer(session: Session): void {
  if (session.timer === null) return;
  clearTimeout(session.timer);
  session.timer = null;
}

export function armSession(session: Session, pump: (session: Session) => void, immediate: boolean): void {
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
