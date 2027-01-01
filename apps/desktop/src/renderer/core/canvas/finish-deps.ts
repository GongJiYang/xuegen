import type { CanvasDoc } from "@shared/canvas-doc.js";
import { now, todayKey } from "../today.js";
import * as client from "../client.js";
import type { FinishDeps } from "./finish-store.js";
import { sendAfterCanvasWrites, waitForCanvasWrites } from "./write-gate.js";

let counter = 0;

function nextRequestId(): string {
  counter += 1;
  return `cfn-${Date.now()}-${counter}`;
}

async function readCanvas(canvasId: string): Promise<CanvasDoc> {
  const result = await client.data({ kind: "canvas.read", id: canvasId });
  if (!result.ok) throw new Error(result.error);
  return result.data;
}

function sendBackground(
  input: Parameters<FinishDeps["background"]>[0],
  requestId: string,
  resolve: (value: Awaited<ReturnType<FinishDeps["background"]>>) => void,
): void {
  let unsubscribe = (): void => undefined;
  const cleanup = (): void => {
    unsubscribe();
  };
  unsubscribe = client.subscribe((event) => {
    if (event.type === "canvas-finish-reply" && event.requestId === requestId) {
      cleanup();
      resolve(event.ok ? { ok: true, state: event.state } : { ok: false, error: event.error });
      return;
    }
    if (event.type === "fatal" || (event.type === "agent-status" && event.status !== "ready")) {
      cleanup();
      resolve({ ok: false, error: "学根中途关掉了" });
    }
  });
  client.send({
    type: "canvas-finish",
    requestId,
    canvasId: input.canvasId,
    lesson: input.key,
    record: input.record,
    action: input.action,
  });
}

function backgroundOf(
  input: Parameters<FinishDeps["background"]>[0],
): Promise<Awaited<ReturnType<FinishDeps["background"]>>> {
  const requestId = nextRequestId();
  return new Promise((resolve) => {
    if (input.action === "write") {
      sendAfterCanvasWrites(input.canvasId, () => sendBackground(input, requestId, resolve));
      return;
    }
    sendBackground(input, requestId, resolve);
  });
}

export function createFinishDeps(
  notify: (message: string) => void = () => undefined,
  gateCanvasId?: string,
): FinishDeps {
  const gate = async (canvasId: string | undefined): Promise<void> => {
    if (canvasId !== undefined) await waitForCanvasWrites(canvasId);
  };
  return {
    async readDoc(canvasId: string): Promise<CanvasDoc> {
      return readCanvas(canvasId);
    },
    async patchLesson(canvasId, key, change, extra) {
      await gate(canvasId);
      const doc = await readCanvas(canvasId);
      const entry = doc.xuegen.lessons?.[key];
      if (entry === undefined) return;
      const next = change(entry);
      if (next === entry) return;
      const extraPatch = extra === undefined ? null : extra(doc, next);
      const result = await client.data({
        kind: "canvas.patch",
        id: canvasId,
        patch: { ...(extraPatch ?? {}), lessons: { [key]: next } },
      });
      if (!result.ok) throw new Error(result.error);
    },
    async assignSection(input) {
      await gate(input.canvasId);
      const result = await client.data({
        kind: "canvas.assignSection",
        id: input.canvasId,
        course: input.course,
        lesson: input.lesson,
        today: todayKey(),
      });
      if (!result.ok) return { ok: false, error: result.error };
      return { ok: true, key: result.data.key, from: result.data.from };
    },
    async unassignSection(input) {
      await gate(input.canvasId);
      const result = await client.data({
        kind: "canvas.unassignSection",
        id: input.canvasId,
        course: input.course,
        lesson: input.lesson,
        from: input.from,
        learning: input.learning,
        previous: input.previous,
        cards: [...input.cards],
      });
      return result.ok ? { ok: true } : { ok: false, error: result.error };
    },
    async clearFree(canvasId) {
      await gate(canvasId);
      const result = await client.data({
        kind: "canvas.patch",
        id: canvasId,
        patch: { free: null },
      });
      return result.ok ? { ok: true } : { ok: false, error: result.error };
    },
    async finish(input) {
      await gate(gateCanvasId);
      const result = await client.data({
        kind: "course.finish",
        slug: input.slug,
        lesson: input.lesson,
        today: todayKey(),
        unanswered: input.unanswered,
        ...(input.left === undefined ? {} : { left: input.left }),
        ...(input.partial === undefined ? {} : { partial: input.partial }),
      });
      if (!result.ok) return { ok: false, error: result.error };
      return { ok: true, record: result.data.record, undoable: result.data.undoable };
    },
    async unfinish(input) {
      await gate(gateCanvasId);
      const result = await client.data({
        kind: "course.unfinish",
        slug: input.slug,
        record: input.record,
      });
      return result.ok ? { ok: true } : { ok: false, error: result.error };
    },
    async recordStatus(input) {
      const result = await client.data({
        kind: "course.recordStatus",
        slug: input.slug,
        record: input.record,
      });
      if (!result.ok) return { ok: false, error: result.error };
      return { ok: true, exists: result.data.exists, pending: result.data.pending };
    },
    background: backgroundOf,
    notify,
    now(): string {
      return now().toISOString();
    },
  };
}
