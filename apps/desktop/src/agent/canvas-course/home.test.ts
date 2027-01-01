import { describe, expect, it } from "vitest";
import type { CanvasDoc, CanvasDocNode, CanvasPatch } from "../../shared/canvas-doc.js";
import { applyCanvasPatch, emptyCanvasDoc, serializeCanvasDoc } from "../../shared/canvas-doc.js";
import type { SubjectStructure } from "../../shared/subject-structure.js";
import { fromCourse, fromCoursePreview, openSubject, type CourseCanvasDeps } from "./run.js";
import type { CourseInfo } from "./select.js";

const VAULT = "/vault";
const NOW = "2026-12-22T10:00:00.000Z";

function structure(): SubjectStructure {
  const p = (name: string) => `${VAULT}/wiki/knowledge/concepts/astronomy/${name}.md`;
  return {
    subject: { id: "astronomy", title: "天文学" },
    course: { slug: "orbits", title: "轨道力学", book: "stars" },
    today: null,
    chapters: [],
    concepts: {
      [p("010-fall")]: {
        title: "落体",
        definition: "所有物体同样下落。",
        pages: null,
        learned: { lesson: null, date: "2026-12-01" },
        terms: [],
        cards: 0,
        pending: [],
        deps: [],
      },
      [p("020-orbit")]: {
        title: "轨道",
        definition: "受引力约束的路径。",
        pages: null,
        learned: { lesson: null, date: "2026-12-02" },
        terms: [],
        cards: 0,
        pending: [],
        deps: [],
      },
    },
  };
}

function conceptNode(id: string, course: string): CanvasDocNode {
  const path = `wiki/knowledge/concepts/astronomy/${id}.md`;
  return {
    id,
    type: "file",
    file: path,
    x: 0,
    y: 0,
    width: 480,
    height: 260,
    xuegen: {
      kind: "concept",
      path,
      title: `卡${id}`,
      summary: "定义",
      course,
      chapter: null,
      section: null,
      pages: null,
      lesson: null,
      lessonDate: null,
    },
  };
}

function subjectDoc(
  title: string,
  over: { created?: string; updated?: string; subject?: string | null; home?: true },
): CanvasDoc {
  const doc = emptyCanvasDoc({ title, subject: over.subject ?? null, now: NOW });
  doc.xuegen.created = over.created ?? "2026-01-01T00:00:00.000Z";
  doc.xuegen.updated = over.updated ?? "2026-01-02T00:00:00.000Z";
  if (over.home === true) doc.xuegen.home = true;
  return doc;
}

function fakeDeps(initial: Array<[string, CanvasDoc]> = []) {
  const docs = new Map(initial);
  const patches: Array<{ id: string; patch: CanvasPatch }> = [];
  const backups: string[] = [];
  const removed: string[] = [];
  const events: string[] = [];
  const createdIds: string[] = [];
  let createdCounter = 0;
  let newIdCounter = 0;
  let materialCalls = 0;
  const deps: CourseCanvasDeps = {
    now: () => NOW,
    listCanvasIds: () => [...docs.keys()],
    readCanvas: (id) => {
      const doc = docs.get(id);
      if (doc === undefined) throw new Error("missing");
      return doc;
    },
    createCanvas: (input) => {
      createdCounter += 1;
      let id = `2026-12-22-${String(createdCounter).padStart(2, "0")}`;
      while (docs.has(id)) {
        createdCounter += 1;
        id = `2026-12-22-${String(createdCounter).padStart(2, "0")}`;
      }
      const doc = emptyCanvasDoc({ title: input.title, subject: input.subject, now: input.now });
      doc.xuegen.worked = input.worked ?? input.now;
      if (input.home === true) doc.xuegen.home = true;
      docs.set(id, doc);
      createdIds.push(id);
      events.push(`create:${id}`);
      return { id, doc };
    },
    patchCanvas: (id, patch, at) => {
      patches.push({ id, patch });
      events.push(`patch:${id}`);
      const doc = docs.get(id);
      if (doc === undefined) throw new Error("missing");
      const result = applyCanvasPatch(doc, patch, at);
      if (!result.ok) throw new Error(result.reason);
      docs.set(id, result.doc);
    },
    addMaterial: async (input) => {
      materialCalls += 1;
      const doc = docs.get(input.id);
      if (doc === undefined) throw new Error("missing");
      const result = applyCanvasPatch(
        doc,
        {
          ...(input.quiet === true ? { quiet: true as const } : {}),
          addNodes: [
            {
              id: "m1",
              type: "text",
              x: input.x,
              y: input.y,
              width: 320,
              height: 200,
              text: "# Stars",
              xuegen: {
                kind: "material",
                format: "md",
                title: "Stars",
                file: "raw/books/stars.md",
                shelf: input.source.shelf,
                status: "ready",
                sections: [],
              },
            },
          ],
        },
        NOW,
      );
      if (!result.ok) throw new Error(result.reason);
      docs.set(input.id, result.doc);
      return { nodeId: "m1", status: "ready", reused: false };
    },
    backupCanvas: (id) => {
      backups.push(id);
      events.push(`backup:${id}`);
    },
    removeCanvas: (id) => {
      removed.push(id);
      docs.delete(id);
      events.push(`remove:${id}`);
    },
    readConceptPage: () => "# 概念\n",
    findShelfFile: () => "raw/books/stars.md",
    readShelfPageOffset: () => 0,
    newId: (prefix) => `${prefix}${++newIdCounter}`,
  };
  return {
    deps,
    docs,
    patches,
    backups,
    removed,
    events,
    createdIds,
    materialCalls: () => materialCalls,
  };
}

function input(over: Partial<{ subject: string; structure: SubjectStructure; courseSlugs: string[]; fallbackCourse: CourseInfo | null }> = {}) {
  return {
    structure: over.structure ?? structure(),
    subject: over.subject ?? "astronomy",
    today: "2026-12-22",
    vault: VAULT,
    courseSlugs: over.courseSlugs ?? ["orbits"],
    ...(over.fallbackCourse === undefined ? {} : { fallbackCourse: over.fallbackCourse }),
  };
}

describe("openSubject", () => {
  it("returns the existing home canvas without writing, earliest created then id", async () => {
    const first = subjectDoc("甲", { created: "2026-01-01T00:00:00.000Z", subject: "astronomy", home: true });
    const tie = subjectDoc("乙", { created: "2026-01-01T00:00:00.000Z", subject: "astronomy", home: true });
    const later = subjectDoc("丙", { created: "2026-01-02T00:00:00.000Z", subject: "astronomy", home: true });
    const fake = fakeDeps([
      ["home-z", first],
      ["home-a", tie],
      ["home-b", later],
    ]);
    const before = serializeCanvasDoc(tie);
    const result = await openSubject(input(), fake.deps);
    expect(result).toEqual({ canvasId: "home-a", title: "乙", created: false });
    expect(serializeCanvasDoc(fake.docs.get("home-a")!)).toBe(before);
    expect(fake.patches).toEqual([]);
    expect(fake.backups).toEqual([]);
    expect(fake.createdIds).toEqual([]);
    expect(fake.materialCalls()).toBe(0);
  });

  it("picks the earliest created home even when its updated is older", async () => {
    const early = subjectDoc("早", {
      created: "2026-01-01T00:00:00.000Z",
      updated: "2026-01-02T00:00:00.000Z",
      subject: "astronomy",
      home: true,
    });
    const late = subjectDoc("晚", {
      created: "2026-02-01T00:00:00.000Z",
      updated: "2026-03-01T00:00:00.000Z",
      subject: "astronomy",
      home: true,
    });
    const fake = fakeDeps([
      ["late", late],
      ["early", early],
    ]);
    expect(await openSubject(input(), fake.deps)).toEqual({ canvasId: "early", title: "早", created: false });
  });

  it("adopts the legacy canvas with more concept cards, backs up first, and only adds home and subject", async () => {
    const three = subjectDoc("三张", { created: "2026-01-01T00:00:00.000Z" });
    three.nodes = ["a1", "a2", "a3"].map((id) => conceptNode(id, "orbits"));
    const five = subjectDoc("五张", { created: "2026-01-02T00:00:00.000Z" });
    five.nodes = ["b1", "b2", "b3", "b4", "b5"].map((id) => conceptNode(id, "orbits"));
    five.xuegen.placed = ["wiki/knowledge/concepts/astronomy/b1.md"];
    five.xuegen.plugins = { teach: false };
    const fake = fakeDeps([
      ["old-three", three],
      ["old-five", five],
    ]);
    const before = {
      title: five.xuegen.title,
      created: five.xuegen.created,
      nodes: JSON.parse(JSON.stringify(five.nodes)) as CanvasDocNode[],
      placed: [...(five.xuegen.placed ?? [])],
      plugins: { ...(five.xuegen.plugins ?? {}) },
    };
    const result = await openSubject(input(), fake.deps);
    expect(result).toEqual({ canvasId: "old-five", title: "五张", created: false });
    expect(fake.backups).toEqual(["old-five"]);
    expect(fake.patches).toEqual([{ id: "old-five", patch: { subject: "astronomy", home: true } }]);
    expect(fake.events).toEqual(["backup:old-five", "patch:old-five"]);
    const after = fake.docs.get("old-five")!;
    expect(after.xuegen).toMatchObject({
      title: before.title,
      subject: "astronomy",
      home: true,
      created: before.created,
      placed: before.placed,
      plugins: before.plugins,
      worked: "2026-01-02T00:00:00.000Z",
    });
    expect(after.nodes).toEqual(before.nodes);
    expect(fake.docs.get("old-three")).toBe(three);
  });

  it("selects a legacy canvas belonging to the second course of the subject", async () => {
    const old = subjectDoc("刀工", {});
    old.nodes = [conceptNode("c1", "knife")];
    const fake = fakeDeps([["old-knife", old]]);
    const result = await openSubject(input({ courseSlugs: ["orbits", "knife"] }), fake.deps);
    expect(result).toEqual({ canvasId: "old-knife", title: "刀工", created: false });
    expect(fake.docs.get("old-knife")?.xuegen.home).toBe(true);
  });

  it("does not adopt another subject's home canvas", async () => {
    const otherHome = subjectDoc("别科", { subject: "cooking", home: true });
    otherHome.nodes = Array.from({ length: 6 }, (_, index) => conceptNode(`h${index}`, "orbits"));
    const smaller = subjectDoc("本来的", {});
    smaller.nodes = [conceptNode("s1", "orbits")];
    const fake = fakeDeps([
      ["other-home", otherHome],
      ["smaller-old", smaller],
    ]);
    const result = await openSubject(input(), fake.deps);
    expect(result.canvasId).toBe("smaller-old");
    expect(fake.docs.get("other-home")?.xuegen.home).toBe(true);
    expect(fake.docs.get("other-home")?.xuegen.subject).toBe("cooking");

    const onlyHome = fakeDeps([["other-home", otherHome]]);
    const created = await openSubject(input(), onlyHome.deps);
    expect(created.created).toBe(true);
    expect(created.canvasId).not.toBe("other-home");
    expect(onlyHome.docs.get("other-home")?.xuegen.subject).toBe("cooking");
  });

  it("never adopts another subject's canvas, and counts only this subject's cards", async () => {
    const other = subjectDoc("别科的", { subject: "cooking" });
    other.nodes = [conceptNode("o1", "orbits"), conceptNode("o2", "orbits"), conceptNode("o3", "knife")];
    const mixed = subjectDoc("混着放的", {});
    mixed.nodes = [conceptNode("m1", "orbits"), ...["k1", "k2", "k3"].map((id) => conceptNode(id, "knife"))];
    const own = subjectDoc("本科的", {});
    own.nodes = [conceptNode("w1", "orbits"), conceptNode("w2", "orbits")];
    const fake = fakeDeps([
      ["other-old", other],
      ["mixed-old", mixed],
      ["own-old", own],
    ]);
    expect((await openSubject(input(), fake.deps)).canvasId).toBe("own-old");
    const only = fakeDeps([["other-old", other]]);
    expect((await openSubject(input(), only.deps)).created).toBe(true);
    expect(only.docs.get("other-old")).toBe(other);
  });

  it("creates a new home canvas with material and concept cards, and reopens the same one", async () => {
    const fake = fakeDeps();
    const first = await openSubject(input(), fake.deps);
    expect(first.created).toBe(true);
    expect(first.title).toBe("天文学");
    const doc = fake.docs.get(first.canvasId)!;
    expect(doc.xuegen).toMatchObject({ title: "天文学", subject: "astronomy", home: true, worked: "" });
    expect(doc.nodes.some((node) => node.xuegen.kind === "material")).toBe(true);
    expect(doc.nodes.filter((node) => node.xuegen.kind === "concept")).toHaveLength(2);
    expect(fake.backups).toEqual([]);

    const patchesBefore = fake.patches.length;
    const second = await openSubject(input(), fake.deps);
    expect(second).toEqual({ canvasId: first.canvasId, title: "天文学", created: false });
    expect(fake.docs.size).toBe(1);
    expect(fake.createdIds).toEqual([first.canvasId]);
    expect(fake.patches).toHaveLength(patchesBefore);
    expect(fake.backups).toEqual([]);
  });

  it("does not put a deleted concept card back when opening again", async () => {
    const fake = fakeDeps();
    const first = await openSubject(input(), fake.deps);
    const doc = fake.docs.get(first.canvasId)!;
    const card = doc.nodes.find((node) => node.xuegen.kind === "concept")!;
    const removed = applyCanvasPatch(doc, { removeNodes: [card.id] }, NOW);
    if (!removed.ok) throw new Error(removed.reason);
    fake.docs.set(first.canvasId, removed.doc);
    const patchesBefore = fake.patches.length;
    const backupsBefore = fake.backups.length;
    const again = await openSubject(input(), fake.deps);
    expect(again.canvasId).toBe(first.canvasId);
    expect(again.created).toBe(false);
    const after = fake.docs.get(first.canvasId)!;
    expect(after.nodes.some((node) => node.id === card.id)).toBe(false);
    expect(after.nodes.filter((node) => node.xuegen.kind === "concept")).toHaveLength(1);
    expect(fake.patches).toHaveLength(patchesBefore);
    expect(fake.backups).toHaveLength(backupsBefore);
  });

  it("creates a home canvas for a subject without courses", async () => {
    const empty = {
      subject: { id: "empty", title: "空科目" },
      course: null,
      today: null,
      chapters: [],
      concepts: {},
    } satisfies SubjectStructure;
    const fake = fakeDeps();
    const first = await openSubject(input({ subject: "empty", structure: empty, courseSlugs: [] }), fake.deps);
    expect(first).toEqual({ canvasId: "2026-12-22-01", title: "空科目", created: true });
    const doc = fake.docs.get("2026-12-22-01")!;
    expect(doc.xuegen).toMatchObject({ title: "空科目", subject: "empty", home: true, worked: "" });
    expect(doc.nodes).toEqual([]);
    const second = await openSubject(input({ subject: "empty", structure: empty, courseSlugs: [] }), fake.deps);
    expect(second).toEqual({ canvasId: "2026-12-22-01", title: "空科目", created: false });
    expect(fake.docs.size).toBe(1);
  });

  it("truncates the subject title to 80 characters when creating", async () => {
    const long = {
      subject: { id: "long-subject", title: "长".repeat(100) },
      course: null,
      today: null,
      chapters: [],
      concepts: {},
    } satisfies SubjectStructure;
    const fake = fakeDeps();
    const created = await openSubject(
      input({ subject: "long-subject", structure: long, courseSlugs: [] }),
      fake.deps,
    );
    expect(created.title).toBe("长".repeat(80));
    expect(created.title.length).toBe(80);
    expect(fake.docs.get(created.canvasId)?.xuegen.title).toBe("长".repeat(80));
  });

  it("removes the half-built canvas when a later step fails", async () => {
    const fake = fakeDeps();
    fake.deps.patchCanvas = (id, patch) => {
      fake.patches.push({ id, patch });
      throw new Error("写坏了");
    };
    await expect(openSubject(input(), fake.deps)).rejects.toThrow("写坏了");
    expect(fake.removed).toEqual(["2026-12-22-01"]);
    expect(fake.docs.size).toBe(0);
  });

  it("existingCanvasOf prefers the subject home canvas for fromCourse and preview", async () => {
    const home = subjectDoc("科目画布", { subject: "astronomy", home: true });
    const old = subjectDoc("旧画布", {});
    old.nodes = [conceptNode("x1", "orbits"), conceptNode("x2", "orbits")];
    const fake = fakeDeps([
      ["home-canvas", home],
      ["old-canvas", old],
    ]);
    const preview = await fromCoursePreview(input(), fake.deps);
    expect(preview).toEqual({ course: "orbits", canvasId: "home-canvas", total: 2, missing: 2 });
    const result = await fromCourse(input(), fake.deps);
    expect(result).toEqual({
      canvasId: "home-canvas",
      title: "科目画布",
      created: false,
      added: 2,
      total: 2,
    });
    const after = fake.docs.get("home-canvas")!;
    expect(after.xuegen.home).toBe(true);
    expect(after.nodes.filter((node) => node.xuegen.kind === "concept")).toHaveLength(2);
    expect(fake.docs.get("old-canvas")).toBe(old);
  });
});
