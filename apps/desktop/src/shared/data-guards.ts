/**
 * Runtime guard for renderer -> main data requests (`isDataRequest`), split
 * out of `data-protocol.ts` so that file stays under the line cap. The switch
 * stays exhaustive over `DataRequest["kind"]`: a new request kind needs a new
 * case here and a new response type in `DataResponseMap`.
 */
import type { DataRequest } from "./data-protocol.js";
import { SHELF_DRAFT_OPTIONS } from "./shelf-draft.js";
import { isShelfReadingRequest } from "./shelf-reading.js";
import { isRoutineRequest } from "./routine.js";
import { isSessionTrashRequest } from "./session-trash.js";
import { isKeysRequest } from "./model-sources.js";
import { isCanvasRequest } from "./canvas-guard.js";
import { isMaterialRequest } from "./material.js";

function isRecord(value: unknown): value is Record<string, unknown> { return typeof value === "object" && value !== null; }

/** True for a real `YYYY-MM-DD` date (shape and calendar validity). */
function isIsoDate(text: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return false;
  const time = Date.parse(`${text}T00:00:00Z`);
  return !Number.isNaN(time) && new Date(time).toISOString().slice(0, 10) === text;
}

/** True for a `YYYY-MM` month with month 01-12. */
function isIsoMonth(text: string): boolean { return /^\d{4}-\d{2}$/.test(text) && Number(text.slice(5)) >= 1 && Number(text.slice(5)) <= 12; }

const ROUTE_PRACTICES = ["book", "list", "tutor"];

function isRouteSlug(value: unknown): value is string {
  return typeof value === "string" && /^[a-z0-9][a-z0-9-]*$/.test(value);
}

function isRouteName(value: unknown, max: number): value is string {
  return typeof value === "string" && value.trim().length > 0 && value.length <= max && !/[\r\n]/.test(value);
}

function isRouteRef(value: unknown): value is string {
  return isRouteName(value, 300) && !value.startsWith("-");
}

function isRouteShape(value: unknown): boolean {
  if (!isRecord(value)) return false;
  if (!isRouteCount(value.cycleWeeks, 52)) return false;
  if (!isRouteCount(value.deepPerWeek, 20)) return false;
  const recovery = value.recovery;
  if (recovery === null) return true;
  if (!isRecord(recovery)) return false;
  return isRouteCount(recovery.every, 12) && isRouteCount(recovery.weeks, 8);
}

function isRouteCount(value: unknown, max: number): boolean {
  return typeof value === "number" && Number.isInteger(value) && value >= 1 && value <= max;
}

function isRouteMaterial(value: unknown): boolean {
  if (!isRecord(value)) return false;
  const hasShelf = value.shelf !== null;
  const hasRef = value.ref !== null;
  if (hasShelf === hasRef) return false;
  if (hasShelf && !isRouteSlug(value.shelf)) return false;
  if (hasRef && !isRouteRef(value.ref)) return false;
  const practice = value.practice;
  if (!(practice === null || (typeof practice === "string" && ROUTE_PRACTICES.includes(practice)))) {
    return false;
  }
  const lessons = value.lessons;
  if (!(lessons === null || (typeof lessons === "number" && Number.isInteger(lessons) && lessons > 0))) {
    return false;
  }
  return isRouteName(value.subject, 60) && isRouteName(value.title, 200);
}

/**
 * Runtime guard for renderer -> main data requests.
 *
 * The renderer is not fully trusted, so every request is validated here before
 * the main process touches the vault or the Anki socket.
 */
export function isDataRequest(value: unknown): value is DataRequest {
  if (!isRecord(value)) return false;
  switch (value.kind) {
    case "courses.list": case "reading.sources": case "cards.stats": case "anki.status": case "skills.list":
      return true;
    case "terms.list":
      return value.since === undefined || (typeof value.since === "string" && isIsoDate(value.since));
    case "domain.subjects": return true;
    case "domain.glossary":
      return typeof value.subject === "string" && /^[a-z0-9][a-z0-9-]*$/.test(value.subject);
    case "subject.outline":
    case "subject.structure":
      return (
        typeof value.subject === "string" &&
        /^[a-z0-9][a-z0-9-]*$/.test(value.subject) &&
        typeof value.today === "string" &&
        isIsoDate(value.today)
      );
    case "lectures.list":
      return typeof value.subject === "string" && /^[a-z0-9][a-z0-9-]*$/.test(value.subject);
    case "wiki.read":
      // The path is re-checked against `<vault>/wiki/` in the main process; here
      // it only has to be a plausible `.md` path — absolute (concept pages) or
      // vault-relative under `wiki/` (lecture raw/notes, #414).
      return (
        typeof value.path === "string" &&
        value.path.endsWith(".md") &&
        (value.path.startsWith("/") || value.path.startsWith("wiki/"))
      );
    case "shelf.pageText": return typeof value.course === "string" && /^[a-z0-9][a-z0-9-]*$/.test(value.course) && typeof value.from === "number" && Number.isInteger(value.from) && value.from >= 1 && typeof value.to === "number" && Number.isInteger(value.to) && value.to >= 1 && value.from <= value.to && value.to - value.from + 1 <= 10;
    case "shelf.today":
    case "course.today":
      return typeof value.today === "string" && isIsoDate(value.today);
    case "shelf.list":
      // The range is optional but must be given as a pair of valid ISO dates with from ≤ to.
      return (
        (value.from === undefined) === (value.to === undefined) &&
        (value.from === undefined ||
          (typeof value.from === "string" &&
            typeof value.to === "string" &&
            isIsoDate(value.from) &&
            isIsoDate(value.to) &&
            value.from <= value.to))
      );
    case "shelf.overview":
      return typeof value.slug === "string" && /^[a-z0-9][a-z0-9-]*$/.test(value.slug) && typeof value.today === "string" && isIsoDate(value.today);
    case "shelf.week":
      return (
        typeof value.today === "string" &&
        isIsoDate(value.today) &&
        (value.from === undefined || (typeof value.from === "string" && isIsoDate(value.from)))
      );
    case "shelf.drafts":
      return typeof value.today === "string" && isIsoDate(value.today);
    case "shelf.draftAccept":
      return (
        typeof value.slug === "string" &&
        /^[a-z0-9][a-z0-9-]*$/.test(value.slug) &&
        typeof value.today === "string" &&
        isIsoDate(value.today) &&
        typeof value.option === "string" &&
        (SHELF_DRAFT_OPTIONS as readonly string[]).includes(value.option)
      );
    case "shelf.draftDrop":
      return (
        typeof value.slug === "string" &&
        /^[a-z0-9][a-z0-9-]*$/.test(value.slug) &&
        typeof value.today === "string" &&
        isIsoDate(value.today)
      );
    case "plan.drafts":
      return typeof value.today === "string" && isIsoDate(value.today);
    case "plan.draftAccept":
      return (
        typeof value.slug === "string" &&
        /^[a-z0-9][a-z0-9-]*$/.test(value.slug) &&
        typeof value.today === "string" &&
        isIsoDate(value.today)
      );
    case "plan.draftDrop":
      return typeof value.slug === "string" && /^[a-z0-9][a-z0-9-]*$/.test(value.slug);
    case "route.drafts":
      return true;
    case "route.show":
    case "route.accept":
      return isRouteSlug(value.slug) && typeof value.today === "string" && isIsoDate(value.today);
    case "route.candidates":
      return isRouteName(value.subject, 60);
    case "route.fromRoute":
    case "route.drop":
      return isRouteSlug(value.slug);
    case "route.setMaterial":
      return isRouteSlug(value.slug) && isRouteMaterial(value.material);
    case "route.unsetMaterial":
      return isRouteSlug(value.slug) && isRouteName(value.subject, 60);
    case "route.setShape":
      return isRouteSlug(value.slug) && isRouteShape(value.shape);
    case "shelf.done":
      return (
        typeof value.slug === "string" &&
        /^[a-z0-9-]+$/.test(value.slug) &&
        typeof value.today === "string" &&
        isIsoDate(value.today)
      );
    case "course.afterDone":
      return (
        typeof value.course === "string" &&
        /^[a-z0-9][a-z0-9-]*$/.test(value.course) &&
        typeof value.index === "number" &&
        Number.isInteger(value.index) &&
        value.index >= 1 &&
        value.index <= 999 &&
        typeof value.today === "string" &&
        isIsoDate(value.today)
      );
    case "shelf.extract":
      return (
        typeof value.slug === "string" &&
        /^[a-z0-9-]+$/.test(value.slug) &&
        typeof value.page === "number" &&
        Number.isInteger(value.page) &&
        value.page >= 1 &&
        value.page <= 99999 &&
        typeof value.text === "string" &&
        value.text.trim().length > 0 &&
        value.text.trim().length <= 500 &&
        typeof value.today === "string" &&
        isIsoDate(value.today)
      );
    case "shelf.card":
      return (
        typeof value.slug === "string" &&
        /^[a-z0-9-]+$/.test(value.slug) &&
        Array.isArray(value.indexes) &&
        value.indexes.length > 0 &&
        value.indexes.length <= 200 &&
        value.indexes.every((index) => Number.isInteger(index) && index > 0) &&
        typeof value.today === "string" &&
        isIsoDate(value.today)
      );
    case "shelf.mode": case "shelf.cards": case "shelf.digestShow": case "shelf.digestSeen": case "shelf.outline": case "papers.list": case "papers.priority": case "papers.cards": case "papers.drop": case "papers.show":
      return isShelfReadingRequest(value);
    case "routine.list": case "routine.edit":
      return isRoutineRequest(value);
    case "cards.add":
      return (
        typeof value.deck === "string" && typeof value.front === "string" && typeof value.back === "string"
      );
    case "cards.sync":
      return typeof value.dryRun === "boolean";
    case "calendar.month":
      return typeof value.month === "string" && isIsoMonth(value.month);
    case "calendar.write":
      return typeof value.date === "string" && isIsoDate(value.date) && typeof value.text === "string";
    case "cycle.day":
    case "cycle.overview":
      return typeof value.date === "string" && isIsoDate(value.date);
    case "cycle.month":
      return typeof value.month === "string" && isIsoMonth(value.month);
    case "cycle.accept":
      return typeof value.cycle === "string" && /^C\d+$/.test(value.cycle);
    case "cycle.preview":
      return (
        typeof value.from === "string" &&
        /^C\d+$/.test(value.from) &&
        typeof value.start === "string" &&
        isIsoDate(value.start) &&
        Array.isArray(value.main) &&
        value.main.length >= 1 &&
        value.main.length <= 2 &&
        value.main.every((slug) => typeof slug === "string" && /^[a-z0-9][a-z0-9-]*$/.test(slug))
      );
    case "subjects.list":
      return typeof value.date === "string" && isIsoDate(value.date);
    case "map.route":
    case "map.subjects":
      return typeof value.today === "string" && isIsoDate(value.today);
    case "plan.undoable":
    case "plan.undo":
      // `since` is an ISO timestamp with timezone recorded when the answer
      // started; Date.parse both validates the shape and rejects garbage.
      return (
        typeof value.since === "string" && value.since.length > 0 && !Number.isNaN(Date.parse(value.since))
      );
    case "history.list":
      return typeof value.days === "number" && Number.isInteger(value.days) && value.days >= 1 && value.days <= 90;
    case "history.undo":
      return (
        Array.isArray(value.ids) &&
        value.ids.length >= 1 &&
        value.ids.length <= 20 &&
        value.ids.every((id) => typeof id === "string" && /^[0-9a-f]{8,64}$/.test(id))
      );
    case "sessions.list":
    case "sessions.others":
      return typeof value.current === "string" && value.current.endsWith(".jsonl");
    case "sessions.exists":
      return typeof value.file === "string" && value.file.endsWith(".jsonl");
    case "sessions.studied":
      return typeof value.date === "string" && isIsoDate(value.date);
    case "sessions.trash": case "sessions.trashList": case "sessions.restore":
      return isSessionTrashRequest(value);
    case "keys.overview": case "keys.test": case "keys.save": case "keys.remove": case "keys.migrate": case "keys.tavily": case "keys.exa":
      return isKeysRequest(value);
    case "check.run": case "check.last": case "prefs.list":
      return true;
    case "course.stop":
    case "course.resume":
      return typeof value.slug === "string" && /^[a-z0-9][a-z0-9-]*$/.test(value.slug);
    case "course.end":
      return (
        typeof value.slug === "string" &&
        /^[a-z0-9][a-z0-9-]*$/.test(value.slug) &&
        typeof value.today === "string" &&
        isIsoDate(value.today) && (value.lesson === undefined || (typeof value.lesson === "string" && value.lesson.trim().length > 0 && value.lesson.length <= 100 && !/[\r\n]/.test(value.lesson)))
      );
    case "course.record": return typeof value.slug === "string" && /^[a-z0-9][a-z0-9-]*$/.test(value.slug) && typeof value.id === "string" && /^\d{4}-\d{2}-\d{2}-\d{2}$/.test(value.id) && isIsoDate(value.id.slice(0, 10));
    case "course.compactPreview":
    case "course.compactApply":
      return (
        typeof value.slug === "string" &&
        /^[a-z0-9][a-z0-9-]*$/.test(value.slug) &&
        typeof value.today === "string" &&
        isIsoDate(value.today) &&
        (value.keepDates === undefined || typeof value.keepDates === "boolean")
      );
    case "prefs.remove":
      return (
        typeof value.subject === "string" &&
        /^[a-z0-9][a-z0-9-]*$/.test(value.subject) &&
        typeof value.text === "string" &&
        value.text.trim().length > 0
      );
    case "skills.setEnabled":
      return typeof value.name === "string" && typeof value.enabled === "boolean";
    case "skills.fetch":
      return typeof value.url === "string";
    case "skills.review":
    case "skills.discard":
      return typeof value.name === "string" && /^[a-z0-9]+(-[a-z0-9]+)*$/.test(value.name);
    case "update.check": case "agent.restart":
    case "update.download":
    case "update.install":
      return true;
    case "canvas.list": case "canvas.read": case "canvas.create": case "canvas.patch": case "canvas.trash": case "canvas.trashList": case "canvas.restore": case "canvas.fromCourse": case "canvas.fromCoursePreview": case "canvas.openSubject": case "canvas.startLesson":
      return isCanvasRequest(value);
    case "canvas.addMaterial": case "material.choices": case "material.open":
      return isMaterialRequest(value);
    default:
      return false;
  }
}
