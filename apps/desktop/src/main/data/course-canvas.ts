import type { DataResponse } from "../../shared/data-protocol.js";
import type { CanvasCourseRequest } from "../../shared/canvas-course.js";
import type { SubjectStructure } from "../../shared/subject-structure.js";
import type { SubjectOutline } from "../../shared/subject-outline.js";
import {
  courseCanvasDeps,
  findHomeCanvas,
  fromCourse,
  fromCoursePreview,
  openSubject,
  type CourseInfo,
} from "../../agent/canvas-course/index.js";
import { lessonCanvasRun } from "./course-canvas-lessons.js";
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
  if (
    request.kind === "canvas.startLesson" ||
    request.kind === "canvas.sectionLessons" ||
    request.kind === "canvas.assignSection" ||
    request.kind === "canvas.unassignSection"
  ) {
    return lessonCanvasRun(request, vault, home);
  }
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
