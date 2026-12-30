import { describe, expect, it } from "vitest";
import { emptyCanvasDoc, type CanvasDoc, type CanvasPatch } from "../../shared/canvas-doc.js";
import type { ShelfOverview } from "../../shared/shelf-overview.js";
import type { SubjectOutline } from "../../shared/subject-outline.js";
import { materialOf } from "../canvas/nodes.js";
import { startLesson, type LessonDeps } from "./lesson.js";

const NOW = "2026-12-22T10:00:00.000Z";

function bookOverview(): ShelfOverview {
  return {
    slug: "stars",
    title: "Stars",
    short: "Stars",
    slot: "planned",
    status: "reading",
    today: "2026-12-22",
    axis: { from: 50, to: 80 },
    chapters: [],
    nowPage: null,
    target: null,
    targetPage: null,
    coreRead: [],
    sections: [
      {
        index: 1,
        title: "Ch5 §5.2 Orbit",
        from: 55,
        to: 60,
        lessons: [
          {
            course: "orbits",
            id: "D9",
            date: "2026-12-20",
            plannedDate: "2026-12-20",
            done: false,
            skim: false,
          },
        ],
        afterReads: [],
        blocks: { total: 0, read: 0, first: null, last: null, today: null },
      },
      {
        index: 2,
        title: "Ch5 §5.3 Moons",
        from: 61,
        to: 70,
        lessons: [
          {
            course: "orbits",
            id: "D9",
            date: "2026-12-20",
            plannedDate: "2026-12-20",
            done: false,
            skim: false,
          },
        ],
        afterReads: [],
        blocks: { total: 0, read: 0, first: null, last: null, today: null },
      },
    ],
    toc: [
      {
        label: "Ch5",
        title: "Space",
        from: 50,
        to: 80,
        sections: [
          { label: "§5.2", title: "Orbit", from: 55, to: 60 },
          { label: "§5.3", title: "Moons", from: 61, to: 70 },
        ],
      },
    ],
  };
}

function outline(): SubjectOutline {
  return {
    subject: { id: "astronomy", title: "天文学" },
    courses: [
      {
        slug: "orbits",
        title: "轨道力学",
        book: "stars",
        lessons: [
          { id: "D9", date: "2026-12-20", plannedDate: "2026-12-20", done: false, content: "Ch5 §5.2–5.3：行星轨道" },
          { id: "D10", date: "2026-12-21", plannedDate: "2026-12-21", done: false, content: "Ch5 §5.2：再讲轨道" },
        ],
        overview: bookOverview(),
        skips: [],
      },
    ],
    concepts: [],
  };
}

function docWithLearning(): CanvasDoc {
  const doc = emptyCanvasDoc({ title: "科目", subject: "astronomy", now: "2026-12-01T00:00:00.000Z" });
  doc.nodes = [
    {
      id: "m1",
      type: "text",
      x: 0,
      y: 0,
      width: 320,
      height: 200,
      text: "# Stars",
      xuegen: {
        kind: "material",
        format: "md",
        title: "Stars",
        file: "raw/books/stars.md",
        shelf: "stars",
        status: "ready",
        sections: [
          { id: "s2", level: 2, title: "5.2 Orbit", from: 2, to: 4 },
          { id: "s3", level: 2, title: "5.3 Moons", from: 5, to: 8 },
        ],
      },
    },
  ];
  doc.xuegen.lessons = {
    "orbits/D9": {
      course: "orbits",
      lesson: "D9",
      courseTitle: "轨道力学",
      topic: "Ch5 §5.2–5.3：行星轨道",
      sections: [
        { material: "m1", section: "s2", label: "§5.2" },
        { material: "m1", section: "s3", label: "§5.3" },
      ],
      missing: [],
      at: "2026-12-20T08:00:00.000Z",
    },
    "orbits/D10": {
      course: "orbits",
      lesson: "D10",
      courseTitle: "轨道力学",
      topic: "Ch5 §5.2：再讲轨道",
      sections: [{ material: "m1", section: "s2", label: "§5.2" }],
      missing: [],
      at: "2026-12-21T08:00:00.000Z",
    },
  };
  doc.xuegen.learning = "orbits/D10";
  return doc;
}

function depsOf(doc: CanvasDoc, patches: CanvasPatch[]): LessonDeps {
  return {
    now: () => NOW,
    listCanvasIds: () => ["c1"],
    readCanvas: () => doc,
    createCanvas: () => {
      throw new Error("not used");
    },
    patchCanvas: (_id, patch) => {
      patches.push(patch);
    },
    addMaterial: async () => {
      throw new Error("not used");
    },
    backupCanvas: () => undefined,
    removeCanvas: () => undefined,
    readConceptPage: () => "",
    findShelfFile: () => null,
    readShelfPageOffset: () => undefined,
    newId: (prefix) => `${prefix}1`,
    loadOutline: async () => outline(),
  };
}

describe("startLesson patch shape", () => {
  it("keeps teaching progress written while the outline was loading", async () => {
    let doc = docWithLearning();
    const entry = doc.xuegen.lessons!["orbits/D9"]!;
    doc.xuegen.lessons!["orbits/D9"] = {
      ...entry,
      courseTitle: "旧课名",
      teach: { status: "teaching", plan: [{ title: "A" }, { title: "B" }], cards: ["c1"] },
    };
    const patches: CanvasPatch[] = [];
    const deps = depsOf(doc, patches);
    deps.readCanvas = () => doc;
    deps.loadOutline = async () => {
      const later = structuredClone(doc);
      later.xuegen.lessons!["orbits/D9"]!.teach!.cards.push("c2");
      doc = later;
      return outline();
    };
    await startLesson({ id: "c1", course: "orbits", lesson: "D9", today: "2026-12-22" }, deps);
    expect(patches[0]?.lessons?.["orbits/D9"]?.teach?.cards).toEqual(["c1", "c2"]);
  });

  it("keeps finish when the lesson entry is rewritten", async () => {
    const doc = docWithLearning();
    const entry = doc.xuegen.lessons!["orbits/D9"]!;
    const finish = {
      record: "2026-12-20-01",
      at: "2026-12-20T09:00:00.000Z",
      undoable: true,
      error: "学根中途关掉了",
    };
    doc.xuegen.lessons!["orbits/D9"] = {
      ...entry,
      courseTitle: "旧课名",
      sections: [],
      missing: ["§5.2", "§5.3"],
      finish,
    };
    const patches: CanvasPatch[] = [];
    await startLesson(
      { id: "c1", course: "orbits", lesson: "D9", today: "2026-12-22" },
      depsOf(doc, patches),
    );
    expect(patches[0]?.lessons?.["orbits/D9"]?.finish).toEqual(finish);
  });

  it("clears a partial finish when the lesson starts again", async () => {
    const doc = docWithLearning();
    const entry = doc.xuegen.lessons!["orbits/D9"]!;
    const finish = {
      record: "2026-12-20-01",
      at: "2026-12-20T09:00:00.000Z",
      undoable: true,
      partial: true as const,
    };
    doc.xuegen.lessons!["orbits/D9"] = { ...entry, finish };
    const patches: CanvasPatch[] = [];
    await startLesson(
      { id: "c1", course: "orbits", lesson: "D9", today: "2026-12-22" },
      depsOf(doc, patches),
    );
    expect(patches[0]?.lessons?.["orbits/D9"]?.finish).toBeUndefined();
  });

  it("only patches learning when the lesson entry is unchanged", async () => {
    const patches: CanvasPatch[] = [];
    const result = await startLesson(
      { id: "c1", course: "orbits", lesson: "D9", today: "2026-12-22" },
      depsOf(docWithLearning(), patches),
    );
    expect(result.sections.map((item) => item.label)).toEqual(["§5.2", "§5.3"]);
    expect(patches).toEqual([{ learning: "orbits/D9" }]);
  });

  it("does not patch when clicking the same lesson again", async () => {
    const doc = docWithLearning();
    doc.xuegen.learning = "orbits/D9";
    const patches: CanvasPatch[] = [];
    await startLesson(
      { id: "c1", course: "orbits", lesson: "D9", today: "2026-12-22" },
      depsOf(doc, patches),
    );
    expect(patches).toEqual([]);
  });

  it("skips non-body sections when starting a lesson", async () => {
    const doc = docWithLearning();
    const materialNode = doc.nodes.find((node) => node.xuegen.kind === "material");
    const material = materialNode === undefined ? null : materialOf(materialNode);
    if (material !== null) {
      material.sections = [
        { id: "s0", level: 1, title: "Preface", from: 41, to: 50 },
        ...material.sections,
      ];
    }
    const data = outline();
    const course = data.courses[0]!;
    course.overview = {
      ...course.overview!,
      sections: [
        {
          index: 0,
          title: "Preface",
          from: 1,
          to: 10,
          lessons: [
            {
              course: "orbits",
              id: "D9",
              date: "2026-12-20",
              plannedDate: "2026-12-20",
              done: false,
              skim: false,
            },
          ],
          afterReads: [],
          blocks: { total: 0, read: 0, first: null, last: null, today: null },
        },
        ...course.overview!.sections,
      ],
      toc: [
        { label: "Preface", title: "", from: 1, to: 10, sections: [] },
        ...course.overview!.toc,
      ],
    };
    const patches: CanvasPatch[] = [];
    const deps = depsOf(doc, patches);
    deps.loadOutline = async () => data;
    const result = await startLesson(
      { id: "c1", course: "orbits", lesson: "D9", today: "2026-12-22" },
      deps,
    );
    expect(result.sections.map((item) => item.label)).toEqual(["§5.2", "§5.3"]);
    expect(result.missing).toEqual([]);
  });
  it("starts the lesson and clears free in the same patch", async () => {
    const doc = docWithLearning();
    doc.xuegen.free = {
      material: "m1",
      section: "s3",
      label: "§5.3 Moons",
      at: "2026-12-22T09:00:00.000Z",
    };
    const patches: CanvasPatch[] = [];
    await startLesson(
      { id: "c1", course: "orbits", lesson: "D9", today: "2026-12-22" },
      depsOf(doc, patches),
    );
    expect(patches).toEqual([{ learning: "orbits/D9", free: null }]);
  });
});
