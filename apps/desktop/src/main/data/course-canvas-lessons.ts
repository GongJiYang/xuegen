import type { DataResponse } from "../../shared/data-protocol.js";
import type { CanvasCourseRequest } from "../../shared/canvas-course.js";
import type { SubjectOutline } from "../../shared/subject-outline.js";
import {
  assignSection,
  courseCanvasDeps,
  sectionLessons,
  startLesson,
  unassignSection,
  type LessonDeps,
} from "../../agent/canvas-course/index.js";
import { runScript } from "./scripts.js";

type LessonRequest = Extract<
  CanvasCourseRequest,
  {
    kind:
      | "canvas.startLesson"
      | "canvas.sectionLessons"
      | "canvas.assignSection"
      | "canvas.unassignSection";
  }
>;

function errorResponse(error: unknown): DataResponse {
  return {
    ok: false,
    code: "invalid-request",
    error: error instanceof Error ? error.message : String(error),
  };
}

function lessonDepsOf(vault: string, home: string): LessonDeps {
  const base = courseCanvasDeps(vault, home);
  return {
    ...base,
    loadOutline: async (subject, today) => {
      const result = await runScript("domain/domain.mjs", [
        "outline",
        vault,
        subject,
        "--today",
        today,
        "--json",
      ]);
      if (!result.ok) throw new Error(result.error);
      return result.data as SubjectOutline;
    },
  };
}

async function runLesson(request: LessonRequest, vault: string, home: string): Promise<DataResponse> {
  try {
    const deps = lessonDepsOf(vault, home);
    if (request.kind === "canvas.startLesson") {
      const data = await startLesson(
        { id: request.id, course: request.course, lesson: request.lesson, today: request.today },
        deps,
      );
      return { ok: true, data };
    }
    if (request.kind === "canvas.sectionLessons") {
      const data = await sectionLessons(
        {
          id: request.id,
          material: request.material,
          section: request.section,
          today: request.today,
        },
        deps,
      );
      return { ok: true, data };
    }
    if (request.kind === "canvas.assignSection") {
      const data = await assignSection(
        { id: request.id, course: request.course, lesson: request.lesson, today: request.today },
        deps,
      );
      return { ok: true, data };
    }
    const data = await unassignSection(
      {
        id: request.id,
        course: request.course,
        lesson: request.lesson,
        from: request.from,
        learning: request.learning,
        previous: request.previous,
        cards: request.cards,
      },
      deps,
    );
    return { ok: true, data };
  } catch (error) {
    return errorResponse(error);
  }
}

const queues = new Map<string, Promise<DataResponse>>();

function queued(key: string, task: () => Promise<DataResponse>): Promise<DataResponse> {
  const prior: Promise<unknown> = queues.get(key) ?? Promise.resolve();
  const next = prior.then(task, task);
  queues.set(key, next);
  const done = (): void => {
    if (queues.get(key) === next) queues.delete(key);
  };
  next.then(done, done);
  return next;
}

export function lessonCanvasRun(
  request: LessonRequest,
  vault: string,
  home: string,
): Promise<DataResponse> {
  if (request.kind === "canvas.sectionLessons") {
    return runLesson(request, vault, home);
  }
  return queued(`${vault}\u0000${request.id}`, () => runLesson(request, vault, home));
}
