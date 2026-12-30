import type { CanvasDoc, CanvasLessonFinish } from "@shared/canvas-doc.js";
import { lessonContentOf } from "@shared/canvas-lesson-content.js";
import { foldPatchForFinish, removeFoldPatch } from "@shared/canvas-fold.js";
import {
  clearErrorChange,
  errorMessageChange,
  getFinishState,
  patchQuietly,
  partsOf,
  reasonOf,
  resetFinishCore,
  setPhase,
  startWrite,
  stateKey,
  type FinishDeps,
} from "./finish-core.js";

export type { FinishDeps, FinishState, FinishPhase } from "./finish-core.js";
export { getFinishState, useFinishState } from "./finish-core.js";
export { assignAndFinish, skipFree } from "./finish-assign.js";

type BackgroundReply = Awaited<ReturnType<FinishDeps["background"]>>;
type UnfinishReply = Awaited<ReturnType<FinishDeps["unfinish"]>>;
type RecordStatusReply = Awaited<ReturnType<FinishDeps["recordStatus"]>>;

const checking = new Map<string, Promise<void>>();

export async function finishLesson(
  canvasId: string,
  key: string,
  stopTeaching: () => void | Promise<void>,
  deps: FinishDeps,
): Promise<void> {
  const sk = stateKey(canvasId, key);
  const current = getFinishState(canvasId, key);
  if (current.phase === "starting" || current.phase === "writing" || current.phase === "undoing") return;
  setPhase(sk, "starting", null);
  try {
    await stopTeaching();
    const doc = await deps.readDoc(canvasId);
    const { slug, lesson } = partsOf(key);
    const result = await deps.finish({
      slug,
      lesson,
      unanswered: !lessonContentOf(doc, key).answered,
    });
    if (!result.ok) {
      deps.notify(result.error);
      setPhase(sk, "none", null);
      return;
    }
    const at = deps.now();
    await deps.patchLesson(
      canvasId,
      key,
      (entry) => ({
        ...entry,
        finish: { record: result.record, at, undoable: result.undoable },
      }),
      (currentDoc) => foldPatchForFinish(currentDoc, key, at),
    );
    await startWrite(canvasId, key, result.record, deps);
  } catch (error) {
    deps.notify(reasonOf(error));
    setPhase(sk, "none", null);
  }
}

export async function retryFinish(canvasId: string, key: string, deps: FinishDeps): Promise<void> {
  if (getFinishState(canvasId, key).phase !== "failed") return;
  let doc: CanvasDoc;
  try {
    doc = await deps.readDoc(canvasId);
  } catch (error) {
    deps.notify(reasonOf(error));
    return;
  }
  const record = doc.xuegen.lessons?.[key]?.finish?.record;
  if (record === undefined) return;
  try {
    await deps.patchLesson(canvasId, key, clearErrorChange);
  } catch (error) {
    deps.notify(reasonOf(error));
    return;
  }
  if (getFinishState(canvasId, key).phase !== "failed") return;
  await startWrite(canvasId, key, record, deps);
}

export async function undoFinish(canvasId: string, key: string, deps: FinishDeps): Promise<void> {
  const sk = stateKey(canvasId, key);
  const current = getFinishState(canvasId, key);
  if (current.phase !== "writing" && current.phase !== "written" && current.phase !== "failed") return;
  const wasWritten = current.phase === "written";
  let doc: CanvasDoc;
  try {
    doc = await deps.readDoc(canvasId);
  } catch (error) {
    deps.notify(reasonOf(error));
    return;
  }
  const finish = doc.xuegen.lessons?.[key]?.finish;
  const record = finish?.record;
  if (record === undefined) return;
  const again = getFinishState(canvasId, key);
  if (again.phase !== "writing" && again.phase !== "written" && again.phase !== "failed") return;
  setPhase(sk, "undoing", null, current.phase === "failed");
  const { slug } = partsOf(key);
  let stop: BackgroundReply;
  try {
    stop = await deps.background({ canvasId, key, record, action: "stop" });
  } catch (error) {
    stop = { ok: false, error: reasonOf(error) };
  }
  let undone: UnfinishReply;
  try {
    undone = await deps.unfinish({ slug, record });
  } catch (error) {
    undone = { ok: false, error: reasonOf(error) };
  }
  if (undone.ok) {
    await clearFinishOnCanvas(canvasId, key, finish, deps);
    setPhase(sk, "none", null);
    return;
  }
  deps.notify(undone.error);
  if (wasWritten || (stop.ok && stop.state === "written")) {
    setPhase(sk, "written", null);
    return;
  }
  setPhase(sk, "failed", "已停下");
  await patchQuietly(canvasId, key, errorMessageChange("已停下"), deps);
}

async function clearFinishOnCanvas(
  canvasId: string,
  key: string,
  finish: CanvasLessonFinish | undefined,
  deps: FinishDeps,
): Promise<void> {
  const { slug, lesson } = partsOf(key);
  const from = finish?.from;
  const assign = finish?.assign;
  if (from !== undefined && deps.unassignSection !== undefined && assign !== undefined) {
    const result = await deps.unassignSection({
      canvasId,
      course: slug,
      lesson,
      from,
      learning: assign.learning,
      previous: assign.previous,
      cards: assign.cards,
    });
    if (!result.ok) deps.notify(result.error);
    return;
  }
  await patchQuietly(
    canvasId,
    key,
    (entry) => {
      if (entry.finish === undefined) return entry;
      const next = { ...entry };
      delete next.finish;
      return next;
    },
    deps,
    (currentDoc) => removeFoldPatch(currentDoc, key),
  );
}

async function runCheck(canvasId: string, key: string, deps: FinishDeps): Promise<void> {
  const sk = stateKey(canvasId, key);
  let doc: CanvasDoc;
  try {
    doc = await deps.readDoc(canvasId);
  } catch (error) {
    deps.notify(reasonOf(error));
    return;
  }
  const finish = doc.xuegen.lessons?.[key]?.finish;
  if (finish === undefined) return;
  if (getFinishState(canvasId, key).phase !== "none") return;
  const { slug } = partsOf(key);
  let status: RecordStatusReply;
  try {
    status = await deps.recordStatus({ slug, record: finish.record });
  } catch (error) {
    status = { ok: false, error: reasonOf(error) };
  }
  if (!status.ok) return;
  if (!status.exists) {
    await clearFinishOnCanvas(canvasId, key, finish, deps);
    return;
  }
  if (!status.pending) {
    if (getFinishState(canvasId, key).phase === "none") setPhase(sk, "written", null);
    return;
  }
  let background: BackgroundReply;
  try {
    background = await deps.background({
      canvasId,
      key,
      record: finish.record,
      action: "status",
    });
  } catch (error) {
    background = { ok: false, error: reasonOf(error) };
  }
  if (getFinishState(canvasId, key).phase !== "none") return;
  if (background.ok && background.state === "writing") {
    await startWrite(canvasId, key, finish.record, deps);
    return;
  }
  setPhase(sk, "failed", finish.error ?? "学根中途关掉了");
}

export function checkFinish(canvasId: string, key: string, deps: FinishDeps): Promise<void> {
  const sk = stateKey(canvasId, key);
  if (getFinishState(canvasId, key).phase !== "none") return Promise.resolve();
  const existing = checking.get(sk);
  if (existing !== undefined) return existing;
  const task = runCheck(canvasId, key, deps).finally(() => {
    checking.delete(sk);
  });
  checking.set(sk, task);
  return task;
}

export function clearFinishState(canvasId: string, key: string): void {
  setPhase(stateKey(canvasId, key), "none", null);
}

export function resetFinishStore(): void {
  checking.clear();
  resetFinishCore();
}
