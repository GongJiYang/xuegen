import { foldPatchForFinish } from "@shared/canvas-fold.js";
import { lessonContentOf } from "@shared/canvas-lesson-content.js";
import type { CanvasLessonEntry } from "@shared/canvas-doc.js";
import {
  cardsOfFree,
  getFinishState,
  markPartial,
  reasonOf,
  setPhase,
  startWrite,
  stateKey,
  type AssignUndoContext,
  type FinishDeps,
} from "./finish-core.js";

function withoutFinish(entry: CanvasLessonEntry | null): CanvasLessonEntry | null {
  if (entry === null || entry.finish === undefined) return entry;
  const next = { ...entry };
  delete next.finish;
  return next;
}

async function rollbackAssignment(
  canvasId: string,
  course: string,
  lesson: string,
  context: AssignUndoContext,
  deps: FinishDeps,
): Promise<void> {
  if (deps.unassignSection === undefined) {
    deps.notify("退不回点之前");
    return;
  }
  const result = await deps.unassignSection({
    canvasId,
    course,
    lesson,
    from: context.from,
    learning: context.learning,
    previous: context.previous,
    cards: context.cards,
  });
  if (!result.ok) deps.notify(result.error);
}

export async function assignAndFinish(
  canvasId: string,
  course: string,
  lesson: string,
  stopTeaching: () => void | Promise<void>,
  deps: FinishDeps,
): Promise<void> {
  const key = `${course}/${lesson}`;
  const sk = stateKey(canvasId, key);
  const current = getFinishState(canvasId, key);
  if (current.phase === "starting" || current.phase === "writing" || current.phase === "undoing") return;
  setPhase(sk, "starting", null);
  let assigned: AssignUndoContext | null = null;
  let finishStored = false;
  try {
    await stopTeaching();
    const before = await deps.readDoc(canvasId);
    const free = before.xuegen.free;
    if (free === undefined || deps.assignSection === undefined) {
      deps.notify("这一小节已经不在了");
      setPhase(sk, "none", null);
      return;
    }
    const oldLearning = before.xuegen.learning ?? null;
    const oldPrevious = withoutFinish(before.xuegen.lessons?.[key] ?? null);
    const oldCards = cardsOfFree(before, free);
    const result = await deps.assignSection({ canvasId, course, lesson });
    if (!result.ok) {
      deps.notify(result.error);
      setPhase(sk, "none", null);
      return;
    }
    assigned = {
      from: result.from,
      learning: oldLearning,
      previous: oldPrevious,
      cards: oldCards,
    };
    const doc = await deps.readDoc(canvasId);
    const content = lessonContentOf(doc, key);
    const left = content.left.length > 0 ? content.left.join("、") : undefined;
    if (left !== undefined) markPartial(sk);
    const finished = await deps.finish({
      slug: course,
      lesson,
      unanswered: !content.answered,
      ...(left === undefined ? {} : { left, partial: true as const }),
    });
    if (!finished.ok) {
      deps.notify(finished.error);
      await rollbackAssignment(canvasId, course, lesson, assigned, deps);
      assigned = null;
      setPhase(sk, "none", null);
      return;
    }
    const at = deps.now();
    await deps.patchLesson(
      canvasId,
      key,
      (entry) => ({
        ...entry,
        finish: {
          record: finished.record,
          at,
          undoable: finished.undoable,
          from: assigned === null ? result.from : assigned.from,
          ...(left === undefined ? {} : { partial: true as const }),
          ...(assigned === null
            ? {}
            : {
                assign: {
                  learning: assigned.learning,
                  previous: assigned.previous,
                  cards: assigned.cards,
                },
              }),
        },
      }),
      left === undefined ? (currentDoc) => foldPatchForFinish(currentDoc, key, at) : undefined,
    );
    finishStored = true;
    await startWrite(canvasId, key, finished.record, deps);
  } catch (error) {
    if (assigned !== null && !finishStored) {
      await rollbackAssignment(canvasId, course, lesson, assigned, deps);
    }
    deps.notify(reasonOf(error));
    setPhase(sk, "none", null);
  }
}

export async function skipFree(
  canvasId: string,
  deps: FinishDeps,
): Promise<void> {
  if (deps.clearFree === undefined) return;
  const result = await deps.clearFree(canvasId);
  if (!result.ok) deps.notify(result.error);
}
