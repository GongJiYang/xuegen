import { useCallback, useEffect, useRef, useState } from "react";
import { CANVAS_CALL_ID, type LessonCallReply } from "@shared/lesson-calls.js";
import { emptyCanvasState, type CanvasState } from "@shared/lesson-canvas.js";
import { requestLessonCall } from "../lesson-article/request.js";
import { canvasReduce, type CanvasAction } from "./state.js";
import { canvasStrings } from "./strings.js";

export interface CanvasStore {
  state: CanvasState;
  ready: boolean;
  dispatch(action: CanvasAction): void;
  saving: boolean;
  error: string | null;
}

export const CANVAS_SAVE_DELAY = 1500;

function canvasReplyState(reply: LessonCallReply): CanvasState {
  return reply.ok && reply.kind === "canvas" ? reply.state : emptyCanvasState();
}

export function useCanvasState(sessionKey: string | null, enabled: boolean): CanvasStore {
  const active = enabled && sessionKey !== null;
  const [state, setState] = useState<CanvasState>(emptyCanvasState);
  const [ready, setReady] = useState(!active);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const currentRef = useRef(state);
  const readyRef = useRef(!active);
  const pendingRef = useRef(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const ticketRef = useRef(0);
  const generationRef = useRef(0);
  const inFlightRef = useRef(0);

  const clearTimer = useCallback(() => {
    if (timerRef.current === null) return;
    clearTimeout(timerRef.current);
    timerRef.current = null;
  }, []);

  const sendSave = useCallback((value: CanvasState, quiet: boolean) => {
    if (quiet) {
      void requestLessonCall({
        kind: "canvas-save",
        toolCallId: CANVAS_CALL_ID,
        state: value,
      }).catch(() => undefined);
      return;
    }
    const generation = generationRef.current;
    inFlightRef.current += 1;
    setSaving(true);
    void requestLessonCall({
      kind: "canvas-save",
      toolCallId: CANVAS_CALL_ID,
      state: value,
    })
      .then((reply) => {
        if (generation !== generationRef.current) return;
        const saved = reply.ok && reply.kind === "canvas";
        setError(saved ? null : canvasStrings.saveFailed);
      })
      .catch(() => {
        if (generation !== generationRef.current) return;
        setError(canvasStrings.saveFailed);
      })
      .finally(() => {
        if (generation !== generationRef.current) return;
        inFlightRef.current = Math.max(0, inFlightRef.current - 1);
        if (inFlightRef.current === 0) setSaving(false);
      });
  }, []);

  const flush = useCallback(() => {
    clearTimer();
    if (!pendingRef.current) return;
    pendingRef.current = false;
    sendSave(currentRef.current, true);
  }, [clearTimer, sendSave]);

  const dispatch = useCallback(
    (action: CanvasAction) => {
      const next = canvasReduce(currentRef.current, action);
      if (next === currentRef.current) return;
      currentRef.current = next;
      setState(next);
      if (!readyRef.current) return;
      pendingRef.current = true;
      clearTimer();
      timerRef.current = setTimeout(() => {
        timerRef.current = null;
        if (!pendingRef.current) return;
        pendingRef.current = false;
        sendSave(currentRef.current, false);
      }, CANVAS_SAVE_DELAY);
    },
    [clearTimer, sendSave],
  );

  useEffect(() => {
    const ticket = (ticketRef.current += 1);
    generationRef.current += 1;
    currentRef.current = emptyCanvasState();
    setState(currentRef.current);
    setSaving(false);
    setError(null);
    pendingRef.current = false;
    clearTimer();
    if (!active) {
      readyRef.current = true;
      setReady(true);
    } else {
      readyRef.current = false;
      setReady(false);
      void requestLessonCall({ kind: "canvas-load", toolCallId: CANVAS_CALL_ID }, 10000)
        .then((reply) => {
          if (ticket !== ticketRef.current) return;
          const next = canvasReplyState(reply);
          currentRef.current = next;
          setState(next);
          readyRef.current = true;
          setReady(true);
        })
        .catch(() => {
          if (ticket !== ticketRef.current) return;
          const next = emptyCanvasState();
          currentRef.current = next;
          setState(next);
          readyRef.current = true;
          setReady(true);
        });
    }
    return () => {
      ticketRef.current += 1;
      generationRef.current += 1;
      flush();
    };
  }, [active, sessionKey, enabled, clearTimer, flush]);

  return { state, ready, dispatch, saving, error };
}
