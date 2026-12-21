import type { LessonCallReply, LessonCallRequest } from "@shared/lesson-calls.js";
import { send, subscribe } from "../client.js";

type LessonCallPayload =
  | Omit<Extract<LessonCallRequest, { kind: "review" }>, "type" | "requestId">
  | Omit<Extract<LessonCallRequest, { kind: "ask" }>, "type" | "requestId">
  | Omit<Extract<LessonCallRequest, { kind: "canvas-load" }>, "type" | "requestId">
  | Omit<Extract<LessonCallRequest, { kind: "canvas-save" }>, "type" | "requestId">;

let counter = 0;

export function requestLessonCall(
  req: LessonCallPayload,
  timeoutMs = 120000,
): Promise<LessonCallReply> {
  const requestId = `lc-${Date.now()}-${counter++}`;
  return new Promise((resolve) => {
    let done = false;
    const finish = (reply: LessonCallReply): void => {
      if (done) return;
      done = true;
      unsubscribe();
      clearTimeout(timer);
      resolve(reply);
    };
    const unsubscribe = subscribe((event) => {
      if (event.type === "lesson-call-reply" && event.requestId === requestId) finish(event);
    });
    const timer = setTimeout(
      () =>
        finish({
          type: "lesson-call-reply",
          requestId,
          toolCallId: req.toolCallId,
          ok: false,
          error: "超时",
        }),
      timeoutMs,
    );
    send({ type: "lesson-call", requestId, ...req });
  });
}
