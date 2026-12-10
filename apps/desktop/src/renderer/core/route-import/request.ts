import type { RouteReadReply, RouteReadRequest } from "@shared/route-read.js";
import { send, subscribe } from "../client.js";

let counter = 0;

export function requestRouteRead(
  req: { slug: string; path?: string; text?: string },
  timeoutMs = 180000,
): Promise<RouteReadReply> {
  const requestId = `rr-${Date.now()}-${counter++}`;
  const request: RouteReadRequest = { type: "route-read", requestId, ...req };
  return new Promise((resolve) => {
    let done = false;
    const finish = (reply: RouteReadReply): void => {
      if (done) return;
      done = true;
      unsubscribe();
      clearTimeout(timer);
      resolve(reply);
    };
    const unsubscribe = subscribe((event) => {
      if (event.type === "route-read-reply" && event.requestId === requestId) finish(event);
    });
    const timer = setTimeout(
      () => finish({ type: "route-read-reply", requestId, ok: false, error: "读计划超时" }),
      timeoutMs,
    );
    send(request);
  });
}
