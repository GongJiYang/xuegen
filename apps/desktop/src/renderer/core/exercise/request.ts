/**
 * Renderer-side request for one 「检查理解」 backend call (grade / hint / followup).
 * Subscribes before sending so a fast reply is not missed, and resolves a
 * timeout reply instead of hanging.
 */

import type { ExerciseReply, ExerciseRequest } from "@shared/exercise.js";
import { send, subscribe } from "../client.js";

let counter = 0;

export function requestExercise(
  req: Omit<ExerciseRequest, "type" | "requestId">,
  timeoutMs = 120000,
): Promise<ExerciseReply> {
  const requestId = `ex-${Date.now()}-${counter++}`;
  return new Promise((resolve) => {
    let done = false;
    const finish = (reply: ExerciseReply): void => {
      if (done) return;
      done = true;
      unsubscribe();
      clearTimeout(timer);
      resolve(reply);
    };
    const unsubscribe = subscribe((event) => {
      if (event.type === "exercise-reply" && event.requestId === requestId) finish(event);
    });
    const timer = setTimeout(
      () => finish({ type: "exercise-reply", requestId, ok: false, error: "批改超时" }),
      timeoutMs,
    );
    send({ type: "exercise", requestId, ...req });
  });
}
