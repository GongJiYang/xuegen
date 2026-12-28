import type { DataResponse } from "../../shared/data-protocol.js";
import type { CanvasCourseRequest } from "../../shared/canvas-course.js";
import type { SubjectOutline } from "../../shared/subject-outline.js";
import type { SubjectStructure } from "../../shared/subject-structure.js";
import {
  courseCanvasDeps,
  findHomeCanvas,
  fromCourse,
  fromCoursePreview,
  openSubject,
  startLesson,
  type CourseInfo,
  type LessonDeps,
} from "../../agent/canvas-course/index.js";
import { runScript } from "./scripts.js";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function storedPathsOf(data: unknown, slug: string): Set<string> | undefined {
  if (!Array.isArray(data)) return undefined;
  const out = new Set<string>();
  for (const group of data) {
    if (!isRecord(group) || group.course !== slug || !Array.isArray(group.terms)) continue;
    for (const term of group.terms) {
      if (isRecord(term) && typeof term.path === "string" && term.path !== "") out.add(term.path);
    }
  }
  return out;
}

function fallbackCourseOf(data: unknown): CourseInfo | null {
  if (!isRecord(data) || !Array.isArray(data.courses)) return null;
  for (const course of data.courses) {
    if (!isRecord(course)) continue;
    if (typeof course.slug !== "string" || typeof course.title !== "string") continue;
    const book =
      typeof course.book === "string" && course.book !== "" ? course.book : null;
    return { slug: course.slug, title: course.title, book };
  }
  return null;
}

function errorResponse(error: unknown): DataResponse {
  return {
    ok: false,
    code: "invalid-request",
    error: error instanceof Error ? error.message : String(error),
  };
}

async function openSubjectNow(
  request: Extract<CanvasCourseRequest, { kind: "canvas.openSubject" }>,
  vault: string,
  home: string,
): Promise<DataResponse> {
  try {
    const deps = courseCanvasDeps(vault, home);
    const existing = findHomeCanvas(deps, request.subject);
    if (existing !== null) {
      return {
        ok: true,
        data: { canvasId: existing.id, title: existing.doc.xuegen.title, created: false },
      };
    }
    const outlineResult = await runScript("domain/domain.mjs", [
      "outline",
      vault,
      request.subject,
      "--today",
      request.today,
      "--json",
    ]);
    if (!outlineResult.ok) return outlineResult;
    const outline = outlineResult.data as SubjectOutline;
    const structureResult = await runScript("domain/domain.mjs", [
      "structure",
      vault,
      request.subject,
      "--today",
      request.today,
      "--json",
    ]);
    if (!structureResult.ok) return structureResult;
    const structure = structureResult.data as SubjectStructure;
    const fallbackCourse = fallbackCourseOf(outline);
    const slug = structure.course?.slug ?? fallbackCourse?.slug ?? null;
    let storedPaths: Set<string> | undefined;
    if (slug !== null) {
      const termsResult = await runScript("course/course-terms.mjs", ["list", vault, "--json"]);
      if (termsResult.ok) storedPaths = storedPathsOf(termsResult.data, slug);
    }
    const data = await openSubject(
      {
        structure,
        subject: request.subject,
        today: request.today,
        vault,
        courseSlugs: outline.courses.map((course) => course.slug),
        ...(storedPaths === undefined ? {} : { storedPaths }),
        ...(fallbackCourse === null ? {} : { fallbackCourse }),
      },
      deps,
    );
    return { ok: true, data };
  } catch (error) {
    return errorResponse(error);
  }
}

async function startLessonNow(
  request: Extract<CanvasCourseRequest, { kind: "canvas.startLesson" }>,
  vault: string,
  home: string,
): Promise<DataResponse> {
  try {
    const base = courseCanvasDeps(vault, home);
    const deps: LessonDeps = {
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
    const data = await startLesson(
      {
        id: request.id,
        course: request.course,
        lesson: request.lesson,
        today: request.today,
      },
      deps,
    );
    return { ok: true, data };
  } catch (error) {
    return errorResponse(error);
  }
}

const startLessonQueues = new Map<string, Promise<DataResponse>>();

function startLessonRun(
  request: Extract<CanvasCourseRequest, { kind: "canvas.startLesson" }>,
  vault: string,
  home: string,
): Promise<DataResponse> {
  const key = `${vault}\u0000${request.id}`;
  const prior: Promise<unknown> = startLessonQueues.get(key) ?? Promise.resolve();
  const next = prior.then(
    () => startLessonNow(request, vault, home),
    () => startLessonNow(request, vault, home),
  );
  startLessonQueues.set(key, next);
  const done = (): void => {
    if (startLessonQueues.get(key) === next) startLessonQueues.delete(key);
  };
  next.then(done, done);
  return next;
}

const openSubjectInFlight = new Map<string, Promise<DataResponse>>();

function openSubjectRun(
  request: Extract<CanvasCourseRequest, { kind: "canvas.openSubject" }>,
  vault: string,
  home: string,
): Promise<DataResponse> {
  const key = `${vault}\u0000${request.subject}`;
  const pending = openSubjectInFlight.get(key);
  if (pending !== undefined) return pending;
  const promise = openSubjectNow(request, vault, home).finally(() => {
    openSubjectInFlight.delete(key);
  });
  openSubjectInFlight.set(key, promise);
  return promise;
}

export async function courseCanvasRun(
  request: CanvasCourseRequest,
  vault: string,
  home: string,
): Promise<DataResponse> {
  if (request.kind === "canvas.startLesson") return startLessonRun(request, vault, home);
  if (request.kind === "canvas.openSubject") return openSubjectRun(request, vault, home);
  try {
    const structureResult = await runScript("domain/domain.mjs", [
      "structure",
      vault,
      request.subject,
      "--today",
      request.today,
      "--json",
    ]);
    if (!structureResult.ok) return structureResult;
    const structure = structureResult.data as SubjectStructure;
    let fallbackCourse: CourseInfo | null = null;
    if (structure.course === null) {
      const outlineResult = await runScript("domain/domain.mjs", [
        "outline",
        vault,
        request.subject,
        "--today",
        request.today,
        "--json",
      ]);
      if (outlineResult.ok) fallbackCourse = fallbackCourseOf(outlineResult.data);
    }
    const slug = structure.course?.slug ?? fallbackCourse?.slug ?? null;
    let storedPaths: Set<string> | undefined;
    if (slug !== null) {
      const termsResult = await runScript("course/course-terms.mjs", ["list", vault, "--json"]);
      if (termsResult.ok) storedPaths = storedPathsOf(termsResult.data, slug);
    }
    const deps = courseCanvasDeps(vault, home);
    const input = {
      structure,
      subject: request.subject,
      today: request.today,
      vault,
      ...(storedPaths === undefined ? {} : { storedPaths }),
      ...(fallbackCourse === null ? {} : { fallbackCourse }),
    };
    const data =
      request.kind === "canvas.fromCoursePreview"
        ? await fromCoursePreview(input, deps)
        : await fromCourse(input, deps);
    return { ok: true, data };
  } catch (error) {
    return errorResponse(error);
  }
}
