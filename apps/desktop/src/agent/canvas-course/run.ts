import type { CanvasDoc, CanvasPatch } from "../../shared/canvas-doc.js";
import type {
  CanvasFromCoursePreviewResult,
  CanvasFromCourseResult,
  CanvasOpenSubjectResult,
} from "../../shared/canvas-course.js";
import type { SubjectStructure } from "../../shared/subject-structure.js";
import { materialOf } from "../canvas/nodes.js";
import { attachMaterialSections } from "./material.js";
import { planNewCanvas, planSupplementCanvas, placedPathsOf } from "./plan.js";
import {
  clipCanvasTitle,
  existingCanvasOf,
  loadCanvasDocs,
  pickHomeCanvas,
  pickLegacySubjectCanvas,
} from "./home.js";
import {
  groupCourseCards,
  selectCourseCards,
  vaultRelativePath,
  type CourseCard,
  type CourseGroup,
  type CourseInfo,
} from "./select.js";

export interface CourseCanvasDeps {
  now(): string;
  listCanvasIds(): string[];
  readCanvas(id: string): CanvasDoc;
  createCanvas(input: {
    title: string;
    subject: string | null;
    today: string;
    now: string;
    home?: true;
    worked?: string;
  }): { id: string; doc: CanvasDoc };
  patchCanvas(id: string, patch: CanvasPatch, now: string): void;
  addMaterial(input: {
    id: string;
    source: { shelf: string };
    x: number;
    y: number;
    quiet?: true;
  }): Promise<{ nodeId: string; status: string; reused: boolean }>;
  backupCanvas(id: string): void;
  removeCanvas(id: string): void;
  readConceptPage(path: string): string;
  findShelfFile(shelf: string): string | null;
  readShelfPageOffset(shelf: string): number | undefined;
  newId(prefix: string): string;
}

export interface CourseRunInput {
  structure: SubjectStructure;
  subject: string;
  today: string;
  vault: string;
  storedPaths?: ReadonlySet<string>;
  fallbackCourse?: CourseInfo | null;
}

export interface OpenSubjectInput extends CourseRunInput {
  courseSlugs: readonly string[];
}

function readPageTexts(input: CourseRunInput, deps: CourseCanvasDeps): Map<string, string> {
  const out = new Map<string, string>();
  for (const rawPath of Object.keys(input.structure.concepts)) {
    const rel = vaultRelativePath(input.vault, rawPath);
    try {
      out.set(rel, deps.readConceptPage(rel));
    } catch {
      out.set(rel, "");
    }
  }
  return out;
}

function courseCardsOf(
  input: CourseRunInput,
  deps: CourseCanvasDeps,
): { course: CourseInfo | null; cards: CourseCard[]; groups: CourseGroup[] } {
  const selected = selectCourseCards({
    structure: input.structure,
    vault: input.vault,
    pageTexts: readPageTexts(input, deps),
    ...(input.storedPaths === undefined ? {} : { storedPaths: input.storedPaths }),
    ...(input.fallbackCourse === undefined ? {} : { fallbackCourse: input.fallbackCourse }),
  });
  return {
    course: selected.course,
    cards: selected.cards,
    groups: groupCourseCards(selected.cards, input.structure, input.vault),
  };
}

export function materialNodeOf(
  doc: CanvasDoc,
  book: string | null,
  deps: CourseCanvasDeps,
): { id: string; x: number; y: number; width: number; height: number; sections: ReturnType<typeof materialOf> } | null {
  if (book === null) return null;
  const shelfFile = deps.findShelfFile(book);
  for (const node of doc.nodes) {
    if (node.xuegen.kind !== "material") continue;
    const shelf = typeof node.xuegen.shelf === "string" ? node.xuegen.shelf : null;
    const file = typeof node.xuegen.file === "string" ? node.xuegen.file : null;
    if (shelf !== book && (shelfFile === null || file !== shelfFile)) continue;
    return {
      id: node.id,
      x: node.x,
      y: node.y,
      width: node.width,
      height: node.height,
      sections: materialOf(node),
    };
  }
  return null;
}

function bookPageOffset(course: CourseInfo, deps: CourseCanvasDeps): number | undefined {
  return course.book === null ? undefined : deps.readShelfPageOffset(course.book);
}

function patchOf(result: ReturnType<typeof planNewCanvas>): CanvasPatch {
  return {
    ...(result.addNodes.length === 0 ? {} : { addNodes: result.addNodes }),
    ...(result.addEdges.length === 0 ? {} : { addEdges: result.addEdges }),
    ...(result.placed.length === 0 ? {} : { placed: result.placed }),
  };
}

export async function fromCoursePreview(
  input: CourseRunInput,
  deps: CourseCanvasDeps,
): Promise<CanvasFromCoursePreviewResult> {
  const { course, cards } = courseCardsOf(input, deps);
  if (course === null) return { course: null, canvasId: null, total: 0, missing: 0 };
  const existing = existingCanvasOf(deps, input.subject, course.slug);
  if (existing === null) {
    return { course: course.slug, canvasId: null, total: cards.length, missing: cards.length };
  }
  const placed = placedPathsOf(existing.doc, course.slug);
  const missing = cards.filter((card) => !placed.has(card.path)).length;
  return { course: course.slug, canvasId: existing.id, total: cards.length, missing };
}

async function createCourseCanvas(
  input: CourseRunInput,
  deps: CourseCanvasDeps,
  course: CourseInfo,
  cards: CourseCard[],
  structureGroups: CourseGroup[],
  options: { title?: string; home?: true; worked?: string } = {},
): Promise<CanvasFromCourseResult> {
  const now = deps.now();
  const title = options.title ?? course.title;
  const created = deps.createCanvas({
    title,
    subject: input.subject,
    today: input.today,
    now,
    ...(options.home === true ? { home: true as const } : {}),
    ...(options.worked === undefined ? {} : { worked: options.worked }),
  });
  try {
    let materialId: string | null = null;
    let materialRect: { x: number; y: number; width: number; height: number } | null = null;
    if (course.book !== null) {
      try {
        const added = await deps.addMaterial({
          id: created.id,
          source: { shelf: course.book },
          x: 0,
          y: 0,
          ...(options.worked === undefined ? {} : { quiet: true as const }),
        });
        const doc = deps.readCanvas(created.id);
        const node = doc.nodes.find((item) => item.id === added.nodeId);
        if (node !== undefined) {
          materialId = node.id;
          materialRect = { x: node.x, y: node.y, width: node.width, height: node.height };
        }
      } catch {
        materialId = null;
        materialRect = null;
      }
    }
    const material = materialId === null ? null : materialNodeOf(deps.readCanvas(created.id), course.book, deps);
    const sections = material?.sections?.sections ?? [];
    const attached = attachMaterialSections(cards, materialId, sections, bookPageOffset(course, deps));
    const groups = attached === cards
      ? structureGroups
      : groupCourseCards(attached, input.structure, input.vault);
    const plan = planNewCanvas({
      groups,
      material: materialRect,
      newId: (prefix) => deps.newId(prefix),
    });
    const patch = patchOf(plan);
    if (Object.keys(patch).length > 0) {
      deps.patchCanvas(created.id, options.worked === undefined ? patch : { ...patch, quiet: true }, now);
    }
    return {
      canvasId: created.id,
      title,
      created: true,
      added: plan.added,
      total: cards.length,
    };
  } catch (error) {
    try {
      deps.removeCanvas(created.id);
    } catch {
      void 0;
    }
    throw error;
  }
}

export async function fromCourse(
  input: CourseRunInput,
  deps: CourseCanvasDeps,
): Promise<CanvasFromCourseResult> {
  const { course, cards, groups } = courseCardsOf(input, deps);
  if (course === null) throw new Error("这门科目还没有链接课程");
  const existing = existingCanvasOf(deps, input.subject, course.slug);
  if (existing === null) {
    return createCourseCanvas(input, deps, course, cards, groups);
  }
  const material = materialNodeOf(existing.doc, course.book, deps);
  const sections = material?.sections?.sections ?? [];
  const attached = attachMaterialSections(
    cards,
    material?.id ?? null,
    sections,
    bookPageOffset(course, deps),
  );
  const attachedGroups =
    attached === cards ? groups : groupCourseCards(attached, input.structure, input.vault);
  const plan = planSupplementCanvas({
    doc: existing.doc,
    groups: attachedGroups,
    course: course.slug,
    newId: (prefix) => deps.newId(prefix),
  });
  if (plan.added === 0) {
    return {
      canvasId: existing.id,
      title: existing.doc.xuegen.title,
      created: false,
      added: 0,
      total: cards.length,
    };
  }
  const now = deps.now();
  deps.backupCanvas(existing.id);
  deps.patchCanvas(existing.id, patchOf(plan), now);
  return {
    canvasId: existing.id,
    title: existing.doc.xuegen.title,
    created: false,
    added: plan.added,
    total: cards.length,
  };
}

export async function openSubject(
  input: OpenSubjectInput,
  deps: CourseCanvasDeps,
): Promise<CanvasOpenSubjectResult> {
  const entries = loadCanvasDocs(deps);
  const home = pickHomeCanvas(entries, input.subject);
  if (home !== null) {
    return { canvasId: home.id, title: home.doc.xuegen.title, created: false };
  }
  const legacy = pickLegacySubjectCanvas(entries, input.subject, input.courseSlugs);
  if (legacy !== null) {
    deps.backupCanvas(legacy.id);
    deps.patchCanvas(legacy.id, { subject: input.subject, home: true }, deps.now());
    return { canvasId: legacy.id, title: legacy.doc.xuegen.title, created: false };
  }
  const title = clipCanvasTitle(input.structure.subject.title || input.subject);
  const { course, cards, groups } = courseCardsOf(input, deps);
  if (course === null) {
    const now = deps.now();
    const created = deps.createCanvas({
      title,
      subject: input.subject,
      today: input.today,
      now,
      home: true,
      worked: "",
    });
    return { canvasId: created.id, title, created: true };
  }
  const result = await createCourseCanvas(input, deps, course, cards, groups, { title, home: true, worked: "" });
  return { canvasId: result.canvasId, title: result.title, created: true };
}
