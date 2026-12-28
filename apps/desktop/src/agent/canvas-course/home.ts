import { CANVAS_TITLE_LIMIT, type CanvasDoc } from "../../shared/canvas-doc.js";
import { isConceptNode } from "../../shared/canvas-concept.js";
import { compareText } from "../../shared/text-order.js";

export interface CanvasReader {
  listCanvasIds(): string[];
  readCanvas(id: string): CanvasDoc;
}

export interface CanvasEntry {
  id: string;
  doc: CanvasDoc;
}

export function loadCanvasDocs(deps: CanvasReader): CanvasEntry[] {
  const entries: CanvasEntry[] = [];
  for (const id of deps.listCanvasIds()) {
    try {
      entries.push({ id, doc: deps.readCanvas(id) });
    } catch {
      continue;
    }
  }
  return entries;
}

export function pickHomeCanvas(entries: readonly CanvasEntry[], subject: string): CanvasEntry | null {
  let best: CanvasEntry | null = null;
  for (const entry of entries) {
    if (entry.doc.xuegen.home !== true || entry.doc.xuegen.subject !== subject) continue;
    if (best === null) {
      best = entry;
      continue;
    }
    const created = entry.doc.xuegen.created;
    const bestCreated = best.doc.xuegen.created;
    if (created < bestCreated) best = entry;
    else if (created === bestCreated && compareText(entry.id, best.id) < 0) best = entry;
  }
  return best;
}

export function findHomeCanvas(deps: CanvasReader, subject: string): CanvasEntry | null {
  return pickHomeCanvas(loadCanvasDocs(deps), subject);
}

export function pickLegacySubjectCanvas(
  entries: readonly CanvasEntry[],
  subject: string,
  courseSlugs: readonly string[],
): CanvasEntry | null {
  const slugs = new Set(courseSlugs);
  let best: { entry: CanvasEntry; count: number } | null = null;
  for (const entry of entries) {
    const doc = entry.doc;
    if (doc.xuegen.home === true) continue;
    const hasSubject = doc.xuegen.subject === subject;
    const hasCourseCards = doc.nodes.some(
      (node) =>
        isConceptNode(node) &&
        typeof node.xuegen.course === "string" &&
        slugs.has(node.xuegen.course),
    );
    if (!hasSubject && !hasCourseCards) continue;
    const count = doc.nodes.filter((node) => isConceptNode(node)).length;
    if (best === null) {
      best = { entry, count };
      continue;
    }
    if (count > best.count) best = { entry, count };
    else if (count === best.count) {
      const updated = doc.xuegen.updated;
      const bestUpdated = best.entry.doc.xuegen.updated;
      if (updated > bestUpdated) best = { entry, count };
      else if (updated === bestUpdated && compareText(entry.id, best.entry.id) < 0) {
        best = { entry, count };
      }
    }
  }
  return best?.entry ?? null;
}

export function existingCanvasOf(
  deps: CanvasReader,
  subject: string,
  course: string,
): { id: string; doc: CanvasDoc; count: number } | null {
  const entries = loadCanvasDocs(deps);
  const home = pickHomeCanvas(entries, subject);
  if (home !== null) {
    const count = home.doc.nodes.filter(
      (node) => isConceptNode(node) && node.xuegen.course === course,
    ).length;
    return { id: home.id, doc: home.doc, count };
  }
  let best: { id: string; doc: CanvasDoc; count: number } | null = null;
  for (const { id, doc } of entries) {
    const count = doc.nodes.filter(
      (node) => isConceptNode(node) && node.xuegen.course === course,
    ).length;
    if (count === 0) continue;
    if (
      best === null ||
      count > best.count ||
      (count === best.count && doc.xuegen.updated > best.doc.xuegen.updated)
    ) {
      best = { id, doc, count };
    }
  }
  return best;
}

export function clipCanvasTitle(title: string): string {
  if (title.length <= CANVAS_TITLE_LIMIT) return title;
  let out = "";
  for (const char of title) {
    if (out.length + char.length > CANVAS_TITLE_LIMIT) break;
    out += char;
  }
  return out;
}
