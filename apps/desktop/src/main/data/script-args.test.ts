// @vitest-environment node
// `scriptCallFor` maps each single-script request to its script path and argv.
import { describe, expect, it } from "vitest";
import type { DataRequest } from "../../shared/data-protocol.js";
import { scriptCallFor } from "./script-args.js";

const VAULT = "/vault";
const TODAY = "2026-12-07";
const BOOKSHELF = "reading/bookshelf.mjs";
const ROUTE_DRAFT = "plan-intake/route-draft.mjs";
const PAPERS = "reading/papers.mjs";

interface Case {
  name: string;
  request: DataRequest;
  script: string;
  args: string[];
}

const CASES: Case[] = [
  {
    name: "courses.list",
    request: { kind: "courses.list" },
    script: "course/course-state.mjs",
    args: ["list", `${VAULT}/wiki/courses`, "--json", "--today", TODAY],
  },
  {
    name: "terms.list",
    request: { kind: "terms.list", since: "2026-11-01" },
    script: "course/course-terms.mjs",
    args: ["list", VAULT, "--json", "--since", "2026-11-01"],
  },
  {
    name: "domain.subjects",
    request: { kind: "domain.subjects" },
    script: "domain/domain.mjs",
    args: ["subjects", VAULT, "--json"],
  },
  {
    name: "domain.glossary",
    request: { kind: "domain.glossary", subject: "demo" },
    script: "domain/domain.mjs",
    args: ["glossary", VAULT, "demo", "--json"],
  },
  {
    name: "subject.outline",
    request: { kind: "subject.outline", subject: "demo", today: TODAY },
    script: "domain/domain.mjs",
    args: ["outline", VAULT, "demo", "--today", TODAY, "--json"],
  },
  {
    name: "subject.structure",
    request: { kind: "subject.structure", subject: "demo", today: TODAY },
    script: "domain/domain.mjs",
    args: ["structure", VAULT, "demo", "--today", TODAY, "--json"],
  },
  {
    name: "lectures.list",
    request: { kind: "lectures.list", subject: "demo" },
    script: "course/lectures.mjs",
    args: ["list", VAULT, "demo", "--json"],
  },
  {
    name: "map.subjects",
    request: { kind: "map.subjects", today: TODAY },
    script: "cycle-plan/map.mjs",
    args: ["subjects", VAULT, "--date", TODAY, "--json"],
  },
  {
    name: "map.route",
    request: { kind: "map.route", today: TODAY },
    script: "cycle-plan/map.mjs",
    args: ["route", VAULT, "--date", TODAY, "--json"],
  },
  {
    name: "shelf.today",
    request: { kind: "shelf.today", today: TODAY },
    script: BOOKSHELF,
    args: ["today", VAULT, "--today", TODAY, "--json"],
  },
  {
    name: "shelf.week",
    request: { kind: "shelf.week", today: TODAY },
    script: BOOKSHELF,
    args: ["week", VAULT, "--today", TODAY, "--json"],
  },
  {
    name: "shelf.drafts",
    request: { kind: "shelf.drafts", today: TODAY },
    script: BOOKSHELF,
    args: ["draft", "list", VAULT, "--today", TODAY, "--json"],
  },
  {
    name: "shelf.draftAccept",
    request: { kind: "shelf.draftAccept", slug: "epp", option: "queue", today: TODAY },
    script: BOOKSHELF,
    args: ["draft", "accept", VAULT, "epp", "--option", "queue", "--today", TODAY, "--json"],
  },
  {
    name: "shelf.draftDrop",
    request: { kind: "shelf.draftDrop", slug: "epp", today: TODAY },
    script: BOOKSHELF,
    args: ["draft", "drop", VAULT, "epp", "--today", TODAY, "--json"],
  },
  {
    name: "plan.drafts",
    request: { kind: "plan.drafts", today: TODAY },
    script: "plan-intake/plan-draft.mjs",
    args: ["list", VAULT, "--today", TODAY, "--json"],
  },
  {
    name: "plan.draftAccept",
    request: { kind: "plan.draftAccept", slug: "demo", today: TODAY },
    script: "plan-intake/plan-draft.mjs",
    args: ["accept", VAULT, "demo", "--place", "route", "--today", TODAY, "--json"],
  },
  {
    name: "plan.draftDrop",
    request: { kind: "plan.draftDrop", slug: "demo" },
    script: "plan-intake/plan-draft.mjs",
    args: ["drop", VAULT, "demo", "--json"],
  },
  {
    name: "route.drafts",
    request: { kind: "route.drafts" },
    script: ROUTE_DRAFT,
    args: ["list", VAULT, "--json"],
  },
  {
    name: "route.show",
    request: { kind: "route.show", slug: "current-route", today: TODAY },
    script: ROUTE_DRAFT,
    args: ["show", VAULT, "current-route", "--today", TODAY, "--json"],
  },
  {
    name: "route.candidates",
    request: { kind: "route.candidates", subject: "离散" },
    script: ROUTE_DRAFT,
    args: ["candidates", VAULT, "--subject", "离散", "--json"],
  },
  {
    name: "route.fromRoute",
    request: { kind: "route.fromRoute", slug: "current-route" },
    script: ROUTE_DRAFT,
    args: ["from-route", VAULT, "--slug", "current-route", "--json"],
  },
  {
    name: "route.setMaterial",
    request: {
      kind: "route.setMaterial",
      slug: "current-route",
      material: {
        subject: "离散",
        title: "离散数学及其应用",
        shelf: "discrete-math-epp",
        ref: null,
        practice: "book",
        lessons: 24,
      },
    },
    script: ROUTE_DRAFT,
    args: [
      "set-material",
      VAULT,
      "current-route",
      "--subject",
      "离散",
      "--title",
      "离散数学及其应用",
      "--shelf",
      "discrete-math-epp",
      "--practice",
      "book",
      "--lessons",
      "24",
      "--json",
    ],
  },
  {
    name: "route.setShape",
    request: {
      kind: "route.setShape",
      slug: "current-route",
      shape: { cycleWeeks: 7, deepPerWeek: 4, recovery: { every: 2, weeks: 1 } },
    },
    script: ROUTE_DRAFT,
    args: [
      "set-shape",
      VAULT,
      "current-route",
      "--cycle-weeks",
      "7",
      "--deep-per-week",
      "4",
      "--recovery-every",
      "2",
      "--recovery-weeks",
      "1",
      "--json",
    ],
  },
  {
    name: "route.unsetMaterial",
    request: { kind: "route.unsetMaterial", slug: "current-route", subject: "离散" },
    script: ROUTE_DRAFT,
    args: ["unset-material", VAULT, "current-route", "--subject", "离散", "--json"],
  },
  {
    name: "route.accept",
    request: { kind: "route.accept", slug: "current-route", today: TODAY },
    script: ROUTE_DRAFT,
    args: ["accept", VAULT, "current-route", "--today", TODAY, "--json"],
  },
  {
    name: "route.drop",
    request: { kind: "route.drop", slug: "current-route" },
    script: ROUTE_DRAFT,
    args: ["drop", VAULT, "current-route", "--json"],
  },
  {
    name: "shelf.overview",
    request: { kind: "shelf.overview", slug: "epp", today: TODAY },
    script: "reading/shelf-overview.mjs",
    args: ["overview", VAULT, "epp", "--today", TODAY, "--json"],
  },
  {
    name: "shelf.done",
    request: { kind: "shelf.done", slug: "epp", today: TODAY },
    script: BOOKSHELF,
    args: ["done", VAULT, "epp", "--today", TODAY, "--json"],
  },
  {
    name: "shelf.extract",
    request: { kind: "shelf.extract", slug: "epp", page: 12, text: "摘录", today: TODAY },
    script: BOOKSHELF,
    args: ["extract", VAULT, "epp", "--page", "12", "--text", "摘录", "--today", TODAY, "--json"],
  },
  {
    name: "shelf.card",
    request: { kind: "shelf.card", slug: "epp", indexes: [1, 3], today: TODAY },
    script: BOOKSHELF,
    args: ["card", VAULT, "epp", "--index", "1,3", "--today", TODAY, "--json"],
  },
  {
    name: "shelf.mode",
    request: { kind: "shelf.mode", slug: "epp", mode: "proxy", today: TODAY },
    script: BOOKSHELF,
    args: ["mode", VAULT, "epp", "--set", "proxy", "--today", TODAY, "--json"],
  },
  {
    name: "shelf.cards",
    request: { kind: "shelf.cards", slug: "epp", cards: "on" },
    script: BOOKSHELF,
    args: ["cards", VAULT, "epp", "--set", "on", "--json"],
  },
  {
    name: "shelf.digestShow",
    request: { kind: "shelf.digestShow", slug: "epp", index: 2 },
    script: BOOKSHELF,
    args: ["digest", "show", VAULT, "epp", "--index", "2", "--json"],
  },
  {
    name: "shelf.digestSeen",
    request: { kind: "shelf.digestSeen", slug: "epp", index: 2, today: TODAY },
    script: BOOKSHELF,
    args: ["digest", "seen", VAULT, "epp", "--index", "2", "--today", TODAY, "--json"],
  },
  {
    name: "shelf.outline",
    request: { kind: "shelf.outline", slug: "epp", today: TODAY },
    script: BOOKSHELF,
    args: ["outline", VAULT, "epp", "--today", TODAY, "--json"],
  },
  {
    name: "papers.list",
    request: { kind: "papers.list" },
    script: PAPERS,
    args: ["list", VAULT, "--json"],
  },
  {
    name: "papers.priority",
    request: { kind: "papers.priority", slug: "salsa", priority: "high" },
    script: PAPERS,
    args: ["priority", VAULT, "salsa", "--set", "high", "--json"],
  },
  {
    name: "papers.cards",
    request: { kind: "papers.cards", slug: "salsa", cards: "off" },
    script: PAPERS,
    args: ["cards", VAULT, "salsa", "--set", "off", "--json"],
  },
  {
    name: "papers.drop",
    request: { kind: "papers.drop", slug: "salsa" },
    script: PAPERS,
    args: ["drop", VAULT, "salsa", "--json"],
  },
  {
    name: "papers.show",
    request: { kind: "papers.show", slug: "salsa" },
    script: PAPERS,
    args: ["show", VAULT, "salsa", "--json"],
  },
  {
    name: "routine.list",
    request: { kind: "routine.list", date: TODAY },
    script: "routine/routine.mjs",
    args: ["list", VAULT, "--date", TODAY, "--json"],
  },
  {
    name: "routine.edit",
    request: { kind: "routine.edit", op: "check", name: "背单词", date: TODAY },
    script: "routine/routine.mjs",
    args: ["check", VAULT, "--name", "背单词", "--date", TODAY, "--json"],
  },
  {
    name: "cards.stats",
    request: { kind: "cards.stats" },
    script: "wiki-save/flashcards.mjs",
    args: ["stats", VAULT, "--json"],
  },
  {
    name: "cards.add",
    request: { kind: "cards.add", deck: "离散", front: "问", back: "答" },
    script: "wiki-save/flashcards.mjs",
    args: ["add", VAULT, "--deck", "离散", "--front", "问", "--back", "答", "--json"],
  },
  {
    name: "calendar.month",
    request: { kind: "calendar.month", month: "2026-12" },
    script: "calendar/calendar.mjs",
    args: ["month", VAULT, "2026-12", "--json"],
  },
  {
    name: "calendar.write",
    request: { kind: "calendar.write", date: TODAY, text: "写一条" },
    script: "calendar/calendar.mjs",
    args: ["write", VAULT, TODAY, "--text", "写一条", "--json"],
  },
  {
    name: "cycle.day",
    request: { kind: "cycle.day", date: TODAY },
    script: "cycle-plan/cycle.mjs",
    args: ["day", VAULT, "--date", TODAY, "--today", "today", "--json"],
  },
  {
    name: "cycle.month",
    request: { kind: "cycle.month", month: "2026-12" },
    script: "cycle-plan/cycle.mjs",
    args: ["month", VAULT, "2026-12", "--today", "today", "--json"],
  },
  {
    name: "cycle.overview",
    request: { kind: "cycle.overview", date: TODAY },
    script: "cycle-plan/cycle.mjs",
    args: ["overview", VAULT, "--date", TODAY, "--today", "today", "--json"],
  },
  {
    name: "course.today",
    request: { kind: "course.today", today: TODAY },
    script: "course/course-today.mjs",
    args: ["--vault", VAULT, "--today", TODAY, "--json"],
  },
  {
    name: "course.record",
    request: { kind: "course.record", slug: "epp", id: "2026-11-07-01" },
    script: "course/record-summary.mjs",
    args: ["--vault", VAULT, "--slug", "epp", "--id", "2026-11-07-01", "--json"],
  },
  {
    name: "subjects.list",
    request: { kind: "subjects.list", date: TODAY },
    script: "cycle-plan/subjects.mjs",
    args: ["list", VAULT, "--date", TODAY, "--json"],
  },
  {
    name: "subject.create",
    request: { kind: "subject.create", title: "操作系统" },
    script: "cycle-plan/subjects.mjs",
    args: ["create", VAULT, "--title", "操作系统", "--today", TODAY, "--json"],
  },
  {
    name: "prefs.list",
    request: { kind: "prefs.list" },
    script: "course/subject-prefs.mjs",
    args: ["list", VAULT, "--json"],
  },
];

describe("scriptCallFor", () => {
  it.each(CASES)("$name maps to its script and argv", ({ request, script, args }) => {
    expect(scriptCallFor(request, VAULT, TODAY)).toEqual({ script, args });
  });

  it("courses.list 不传 today 时按本机日期算", () => {
    expect(scriptCallFor({ kind: "courses.list" }, VAULT)).toEqual({
      script: "course/course-state.mjs",
      args: ["list", `${VAULT}/wiki/courses`, "--json"],
    });
  });

  it("returns null for a request the handler has to do itself", () => {
    expect(scriptCallFor({ kind: "anki.status" }, VAULT)).toBeNull();
    expect(scriptCallFor({ kind: "wiki.read", path: "wiki/a.md" }, VAULT)).toBeNull();
  });
});
