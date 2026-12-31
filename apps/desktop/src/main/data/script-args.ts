import { join } from "node:path";
import type { DataRequest } from "../../shared/data-protocol.js";
import { planDraftArgs } from "./plan-draft.js";
import { routeDraftArgs } from "./route-draft.js";
import { routineCall } from "./routine.js";
import { shelfPacingArgs } from "./shelf-pacing.js";
import { shelfReadingCall } from "./shelf-reading.js";

/** One skill-script invocation: the script path under `skills/`, and its argv. */
export interface ScriptCall {
  script: string;
  args: string[];
}

/**
 * Kinds whose whole handling is one script call with a fixed argv.
 *
 * `handler.ts` calls `scriptCallFor` first and only keeps its own switch for the
 * requests that need more than `runScript(call.script, call.args)` (date
 * overrides, response post-processing, extra options).
 */
export type ScriptCallKind =
  | "courses.list"
  | "terms.list"
  | "domain.subjects"
  | "domain.glossary"
  | "subject.outline"
  | "subject.structure"
  | "lectures.list"
  | "map.subjects"
  | "map.route"
  | "shelf.today"
  | "shelf.week"
  | "shelf.drafts"
  | "shelf.draftAccept"
  | "shelf.draftDrop"
  | "plan.drafts"
  | "plan.draftAccept"
  | "plan.draftDrop"
  | "route.drafts"
  | "route.show"
  | "route.candidates"
  | "route.fromRoute"
  | "route.setMaterial"
  | "route.unsetMaterial"
  | "route.setShape"
  | "route.accept"
  | "route.drop"
  | "shelf.overview"
  | "shelf.done"
  | "shelf.extract"
  | "shelf.card"
  | "shelf.mode"
  | "shelf.cards"
  | "shelf.digestShow"
  | "shelf.digestSeen"
  | "shelf.outline"
  | "papers.list"
  | "papers.priority"
  | "papers.cards"
  | "papers.drop"
  | "papers.show"
  | "routine.list"
  | "routine.edit"
  | "cards.stats"
  | "cards.add"
  | "calendar.month"
  | "calendar.write"
  | "cycle.day"
  | "cycle.month"
  | "cycle.overview"
  | "course.today"
  | "course.record"
  | "subjects.list"
  | "subject.create"
  | "prefs.list";

/** The script call for `request`, or null when the handler needs its own code. */
export function scriptCallFor(request: DataRequest, vault: string, today: string | null = null): ScriptCall | null {
  switch (request.kind) {
    case "courses.list":
      return {
        script: "course/course-state.mjs",
        args: ["list", join(vault, "wiki", "courses"), "--json", ...(today === null ? [] : ["--today", today])],
      };
    case "terms.list":
      return {
        script: "course/course-terms.mjs",
        args: ["list", vault, "--json", ...(request.since ? ["--since", request.since] : [])],
      };
    case "domain.subjects":
      return { script: "domain/domain.mjs", args: ["subjects", vault, "--json"] };
    case "domain.glossary":
      return { script: "domain/domain.mjs", args: ["glossary", vault, request.subject, "--json"] };
    case "subject.outline":
      return {
        script: "domain/domain.mjs",
        args: ["outline", vault, request.subject, "--today", request.today, "--json"],
      };
    case "subject.structure":
      return {
        script: "domain/domain.mjs",
        args: ["structure", vault, request.subject, "--today", request.today, "--json"],
      };
    case "lectures.list":
      return { script: "course/lectures.mjs", args: ["list", vault, request.subject, "--json"] };
    case "map.subjects":
      return {
        script: "cycle-plan/map.mjs",
        args: ["subjects", vault, "--date", request.today, "--json"],
      };
    case "map.route":
      return { script: "cycle-plan/map.mjs", args: ["route", vault, "--date", request.today, "--json"] };
    case "shelf.today":
      return {
        script: "reading/bookshelf.mjs",
        args: ["today", vault, "--today", request.today, "--json"],
      };
    case "shelf.week":
    case "shelf.drafts":
    case "shelf.draftAccept":
    case "shelf.draftDrop":
      return { script: "reading/bookshelf.mjs", args: shelfPacingArgs(vault, request) };
    case "plan.drafts":
    case "plan.draftAccept":
    case "plan.draftDrop":
      return { script: "plan-intake/plan-draft.mjs", args: planDraftArgs(vault, request) };
    case "route.drafts":
    case "route.show":
    case "route.candidates":
    case "route.fromRoute":
    case "route.setMaterial":
    case "route.unsetMaterial":
    case "route.setShape":
    case "route.accept":
    case "route.drop":
      return { script: "plan-intake/route-draft.mjs", args: routeDraftArgs(vault, request) };
    case "shelf.overview":
      return {
        script: "reading/shelf-overview.mjs",
        args: ["overview", vault, request.slug, "--today", request.today, "--json"],
      };
    case "shelf.done":
      return {
        script: "reading/bookshelf.mjs",
        args: ["done", vault, request.slug, "--today", request.today, "--json"],
      };
    case "shelf.extract":
      return {
        script: "reading/bookshelf.mjs",
        args: [
          "extract",
          vault,
          request.slug,
          "--page",
          String(request.page),
          "--text",
          request.text,
          "--today",
          request.today,
          "--json",
        ],
      };
    case "shelf.card":
      return {
        script: "reading/bookshelf.mjs",
        args: [
          "card",
          vault,
          request.slug,
          "--index",
          request.indexes.join(","),
          "--today",
          request.today,
          "--json",
        ],
      };
    case "shelf.mode":
    case "shelf.cards":
    case "shelf.digestShow":
    case "shelf.digestSeen":
    case "shelf.outline":
    case "papers.list":
    case "papers.priority":
    case "papers.cards":
    case "papers.drop":
    case "papers.show":
      return shelfReadingCall(vault, request);
    case "routine.list":
    case "routine.edit":
      return routineCall(vault, request);
    case "cards.stats":
      return { script: "wiki-save/flashcards.mjs", args: ["stats", vault, "--json"] };
    case "cards.add":
      return {
        script: "wiki-save/flashcards.mjs",
        args: [
          "add",
          vault,
          "--deck",
          request.deck,
          "--front",
          request.front,
          "--back",
          request.back,
          "--json",
        ],
      };
    case "calendar.month":
      return {
        script: "calendar/calendar.mjs",
        args: ["month", vault, request.month, "--json"],
      };
    case "calendar.write":
      return {
        script: "calendar/calendar.mjs",
        args: ["write", vault, request.date, "--text", request.text, "--json"],
      };
    case "cycle.day":
      return {
        script: "cycle-plan/cycle.mjs",
        args: ["day", vault, "--date", request.date, "--today", "today", "--json"],
      };
    case "cycle.month":
      return {
        script: "cycle-plan/cycle.mjs",
        args: ["month", vault, request.month, "--today", "today", "--json"],
      };
    case "course.today":
      return {
        script: "course/course-today.mjs",
        args: ["--vault", vault, "--today", request.today, "--json"],
      };
    case "course.record":
      return {
        script: "course/record-summary.mjs",
        args: ["--vault", vault, "--slug", request.slug, "--id", request.id, "--json"],
      };
    case "cycle.overview":
      return {
        script: "cycle-plan/cycle.mjs",
        args: ["overview", vault, "--date", request.date, "--today", "today", "--json"],
      };
    case "subjects.list":
      return {
        script: "cycle-plan/subjects.mjs",
        args: ["list", vault, "--date", request.date, "--json"],
      };
    case "subject.create":
      return {
        script: "cycle-plan/subjects.mjs",
        args: [
          "create",
          vault,
          "--title",
          request.title,
          ...(today === null ? [] : ["--today", today]),
          "--json",
        ],
      };
    case "prefs.list":
      return { script: "course/subject-prefs.mjs", args: ["list", vault, "--json"] };
    default:
      return null;
  }
}
