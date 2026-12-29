// @vitest-environment node
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, relative } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { CanvasDoc, CanvasDocNode } from "../../shared/canvas-doc.js";
import type { CanvasStartLessonResult } from "../../shared/canvas-course.js";
import { handleDataRequest } from "./handler.js";

let base: string;
let home: string;
let vault: string;
const originalHome = process.env.XUEGEN_HOME;
const originalToday = process.env.XUEGEN_TODAY;
const ORIGINALS = {
  home: originalHome,
  today: originalToday,
};

function put(relativePath: string, text: string): void {
  const file = join(vault, relativePath);
  mkdirSync(join(file, ".."), { recursive: true });
  writeFileSync(file, text, "utf8");
}

function canvasFile(id: string): string {
  return join(vault, "wiki", "canvases", `${id}.canvas`);
}

function readDoc(id: string): CanvasDoc {
  return JSON.parse(readFileSync(canvasFile(id), "utf8")) as CanvasDoc;
}

function wikiSnapshot(): Record<string, string> {
  const root = join(vault, "wiki");
  const out: Record<string, string> = {};
  const walk = (dir: string): void => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const full = join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else out[relative(root, full).split("\\").join("/")] = readFileSync(full, "utf8");
    }
  };
  walk(root);
  return out;
}

function withoutCanvas(snapshot: Record<string, string>, id: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [key, value] of Object.entries(snapshot)) {
    if (key === `canvases/${id}.canvas`) continue;
    out[key] = value;
  }
  return out;
}

function overlaps(a: CanvasDocNode, b: CanvasDocNode): boolean {
  return a.x < b.x + b.width && a.x + a.width > b.x && a.y < b.y + b.height && a.y + a.height > b.y;
}

async function createCanvas(subject: string | null, title = "画布"): Promise<string> {
  const created = await handleDataRequest({ kind: "canvas.create", title, subject });
  expect(created.ok).toBe(true);
  if (!created.ok) throw new Error(created.error);
  return (created.data as { id: string }).id;
}

async function start(
  id: string,
  course: string,
  lesson: string,
): Promise<CanvasStartLessonResult> {
  const response = await handleDataRequest({
    kind: "canvas.startLesson",
    id,
    course,
    lesson,
    today: "2026-12-22",
  });
  expect(response.ok).toBe(true);
  if (!response.ok) throw new Error(response.error);
  return response.data as CanvasStartLessonResult;
}

beforeEach(() => {
  base = mkdtempSync(join(tmpdir(), "xuegen-canvas-lesson-"));
  home = join(base, "home");
  vault = join(base, "vault");
  mkdirSync(home, { recursive: true });
  mkdirSync(join(vault, "wiki"), { recursive: true });
  writeFileSync(join(home, "wiki.json"), JSON.stringify({ root: vault }), "utf8");
  process.env.XUEGEN_HOME = home;
  process.env.XUEGEN_TODAY = "2026-12-22";
  put(
    "wiki/subjects/astronomy.md",
    [
      "# 天文学",
      "",
      "## Courses",
      "- [[courses/orbits]]",
      "- [[courses/planets]]",
      "- [[courses/cooking]]",
      "- [[courses/brokenbook]]",
      "- [[courses/variants]]",
      "",
    ].join("\n"),
  );
  put(
    "wiki/courses/orbits.md",
    [
      "# 轨道力学",
      "",
      "原书见 [[shelf/stars|Stars]]。",
      "",
      "<!-- xuegen:schedule:start rest=none reviews=anki -->",
      "| 天 | 日期 | 内容 | 材料 | 完成条件 |",
      "|---|---|---|---|---|",
      "| D9 | 2026-12-20 | Ch5 §5.2–5.3：行星轨道 | Ch5 §5.2–5.3 | 复述 |",
      "| D10 | 2026-12-21 | Ch5 §5.2：再讲轨道 | Ch5 §5.2 | 复述 |",
      "| D11 | 2026-12-22 | Ch5 §5.1–5.2：开场 | Ch5 §5.1–5.2 | 复述 |",
      "| L03 | 2026-12-23 | Ch5 §5.3：卫星 | Ch5 §5.3 | 复述 |",
      "| 第 3 讲 | 2026-12-24 | Ch5 §5.1：导论 | Ch5 §5.1 | 复述 |",
      "| D99 | 2026-12-25 | Ch9 §9.9：没有的 | Ch9 §9.9 | 复述 |",
      "<!-- xuegen:schedule:end -->",
      "",
    ].join("\n"),
  );
  put(
    "wiki/shelf/stars.md",
    [
      "---",
      "kind: book",
      "slot: planned",
      "mode: course",
      "title: Stars",
      "short: Stars",
      'source: "[[knowledge/sources/stars-source|Stars]]"',
      'file: "raw/books/stars.md"',
      "page_offset: 0",
      "---",
      "",
      "# Stars",
      "",
      "## 目录",
      "- Ch5 Space · pp.50–80",
      "  - §5.1 Intro · pp.50–54",
      "  - §5.2 Orbit · pp.55–60",
      "  - §5.3 Moons · pp.61–70",
      "",
      "## 分段",
      "1. Ch5 pp.50–80",
      "",
    ].join("\n"),
  );
  put(
    "raw/books/stars.md",
    [
      "# Stars",
      "",
      "## 5.1 Intro",
      "a",
      "",
      "## 5.2 Orbit",
      "b",
      "",
      "## 5.3 Moons",
      "c",
      "",
    ].join("\n"),
  );
  put(
    "wiki/courses/planets.md",
    [
      "# 行星学",
      "",
      "原书见 [[shelf/planets|Planets]]。",
      "",
      "<!-- xuegen:schedule:start rest=none reviews=anki -->",
      "| 天 | 日期 | 内容 | 材料 | 完成条件 |",
      "|---|---|---|---|---|",
      "| P1 | 2026-12-20 | Ch1 §1.1：行星 | Ch1 §1.1 | 复述 |",
      "<!-- xuegen:schedule:end -->",
      "",
    ].join("\n"),
  );
  put(
    "wiki/shelf/planets.md",
    [
      "---",
      "kind: book",
      "slot: planned",
      "mode: course",
      "title: Planets",
      "short: Planets",
      'source: "[[knowledge/sources/planets-source|Planets]]"',
      'file: "raw/books/planets.md"',
      "page_offset: 0",
      "---",
      "",
      "# Planets",
      "",
      "## 目录",
      "- Ch1 Planet · pp.1–10",
      "  - §1.1 World · pp.1–10",
      "",
      "## 分段",
      "1. Ch1 pp.1–10",
      "",
    ].join("\n"),
  );
  put("raw/books/planets.md", ["# Planets", "", "## 1.1 World", "x", ""].join("\n"));
  put(
    "wiki/courses/cooking.md",
    [
      "# 刀工",
      "",
      "<!-- xuegen:schedule:start rest=none reviews=anki -->",
      "| 天 | 日期 | 内容 | 材料 | 完成条件 |",
      "|---|---|---|---|---|",
      "| C1 | 2026-12-20 | 切丝 | — | 复述 |",
      "<!-- xuegen:schedule:end -->",
      "",
    ].join("\n"),
  );
  put(
    "wiki/courses/brokenbook.md",
    [
      "# 坏书课",
      "",
      "原书见 [[shelf/missingbook|Missing]]。",
      "",
      "<!-- xuegen:schedule:start rest=none reviews=anki -->",
      "| 天 | 日期 | 内容 | 材料 | 完成条件 |",
      "|---|---|---|---|---|",
      "| B1 | 2026-12-20 | 第一讲 | Ch1 §1.1 | 复述 |",
      "<!-- xuegen:schedule:end -->",
      "",
    ].join("\n"),
  );
  put(
    "wiki/courses/variants.md",
    [
      "# 变体",
      "",
      "原书见 [[shelf/variants|Variants]]。",
      "",
      "<!-- xuegen:schedule:start rest=none reviews=anki -->",
      "| 天 | 日期 | 内容 | 材料 | 完成条件 |",
      "|---|---|---|---|---|",
      "| V1 | 2026-12-20 | 前三节 | Ch6 §6.1–6.3 | 复述 |",
      "| V2 | 2026-12-21 | 第四节 | Ch6 §6.4 | 复述 |",
      "<!-- xuegen:schedule:end -->",
      "",
    ].join("\n"),
  );
  put(
    "wiki/shelf/variants.md",
    [
      "---",
      "kind: book",
      "slot: planned",
      "mode: course",
      "title: Variants",
      "short: Variants",
      'source: "[[knowledge/sources/variants-source|Variants]]"',
      'file: "raw/books/variants.md"',
      "page_offset: 0",
      "---",
      "",
      "# Variants",
      "",
      "## 目录",
      "- Ch6 Variants · pp.1–40",
      "  - §6.1 Alpha · pp.1–10",
      "  - §6.2 Beta · pp.11–20",
      "  - §6.3 Gamma · pp.21–30",
      "  - §6.4 Delta · pp.31–40",
      "",
      "## 分段",
      "1. Ch6 pp.1–40",
      "",
    ].join("\n"),
  );
  put(
    "raw/books/variants.md",
    [
      "# Variants",
      "",
      "## 6.1 Alpha",
      "a",
      "",
      "## 6.2: Beta",
      "b",
      "",
      "## §6.3 Gamma",
      "c",
      "",
      "## Chapter 6 Delta",
      "d",
      "",
    ].join("\n"),
  );
});

afterEach(() => {
  if (ORIGINALS.home === undefined) delete process.env.XUEGEN_HOME;
  else process.env.XUEGEN_HOME = ORIGINALS.home;
  if (ORIGINALS.today === undefined) delete process.env.XUEGEN_TODAY;
  else process.env.XUEGEN_TODAY = ORIGINALS.today;
  rmSync(base, { recursive: true, force: true });
});

describe("canvas.startLesson", () => {
  it("stores a lesson spanning two sections and leaves every other wiki file unchanged", async () => {
    const id = await createCanvas("astronomy");
    const before = wikiSnapshot();
    const result = await start(id, "orbits", "D9");
    expect(result).toMatchObject({
      course: "orbits",
      lesson: "D9",
      topic: "Ch5 §5.2–5.3：行星轨道",
      missing: [],
    });
    expect(result.sections.map((item) => item.label)).toEqual(["§5.2", "§5.3"]);
    const doc = readDoc(id);
    const material = doc.nodes.find((node) => node.xuegen.kind === "material");
    expect(material).toBeDefined();
    expect(material?.xuegen.shelf).toBe("stars");
    expect(result.sections.every((item) => item.material === material?.id)).toBe(true);
    expect(result.sections.every((item) => typeof item.section === "string" && item.section !== "")).toBe(true);
    expect(doc.xuegen.learning).toBe("orbits/D9");
    expect(doc.xuegen.lessons?.["orbits/D9"]).toEqual({
      course: "orbits",
      lesson: "D9",
      courseTitle: "轨道力学",
      topic: result.topic,
      sections: result.sections,
      missing: [],
      at: expect.any(String),
    });
    const after = wikiSnapshot();
    expect(withoutCanvas(after, id)).toEqual(withoutCanvas(before, id));
    expect(readFileSync(canvasFile(id), "utf8").length).toBeGreaterThan(0);
    const listed = await handleDataRequest({ kind: "canvas.list" });
    expect(listed.ok).toBe(true);
    if (listed.ok) {
      expect((listed.data as { id: string; learning?: unknown }[]).find((item) => item.id === id)?.learning).toEqual({
        course: "orbits",
        lesson: "D9",
        topic: result.topic,
      });
    }
    const sameBytes = readFileSync(canvasFile(id), "utf8");
    await start(id, "orbits", "D9");
    expect(readFileSync(canvasFile(id), "utf8")).toBe(sameBytes);
  });

  it("keeps the lesson teach progress when startLesson rewrites the entry", async () => {
    const id = await createCanvas("astronomy");
    await start(id, "orbits", "D9");
    const before = readDoc(id);
    const entry = before.xuegen.lessons?.["orbits/D9"];
    expect(entry).toBeDefined();
    if (entry === undefined) return;
    const teach = {
      status: "teaching" as const,
      plan: [{ title: "定义" }, { title: "例子" }],
      cards: ["c1"],
      tone: 1 as const,
    };
    const patched = await handleDataRequest({
      kind: "canvas.patch",
      id,
      patch: { lessons: { "orbits/D9": { ...entry, teach } } },
    });
    expect(patched.ok).toBe(true);
    const again = await start(id, "orbits", "D9");
    expect(again.sections.length).toBeGreaterThan(0);
    const after = readDoc(id).xuegen.lessons?.["orbits/D9"];
    expect(after?.teach).toEqual(teach);
    expect(after?.courseTitle).toBe("轨道力学");
  });

  it("uses the second course's own book and sections", async () => {
    const id = await createCanvas("astronomy");
    const result = await start(id, "planets", "P1");
    expect(result.sections.map((item) => item.label)).toEqual(["§1.1"]);
    const doc = readDoc(id);
    const materials = doc.nodes.filter((node) => node.xuegen.kind === "material");
    expect(materials).toHaveLength(1);
    expect(materials[0]?.xuegen.shelf).toBe("planets");
    expect(result.sections[0]?.material).toBe(materials[0]?.id);
  });

  it("reports missing book sections when the canvas material only has some of them", async () => {
    const id = await createCanvas("astronomy");
    const partial = await handleDataRequest({
      kind: "canvas.patch",
      id,
      patch: {
        addNodes: [
          {
            id: "mat-only",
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
              sections: [{ id: "only52", level: 2, title: "5.2 Orbit", from: 1, to: 10 }],
            },
          },
        ],
      },
    });
    expect(partial.ok).toBe(true);
    const d9 = await start(id, "orbits", "D9");
    expect(d9.sections).toEqual([
      { material: "mat-only", section: "only52", label: "§5.2" },
    ]);
    expect(d9.missing).toEqual(["§5.3"]);
    const d10 = await start(id, "orbits", "D10");
    expect(d10.sections).toEqual([
      { material: "mat-only", section: "only52", label: "§5.2" },
    ]);
    expect(d10.missing).toEqual([]);
    expect(readDoc(id).nodes.filter((node) => node.xuegen.kind === "material")).toHaveLength(1);
  });

  it("accepts L03 and 第 3 讲 lesson ids", async () => {
    const id = await createCanvas("astronomy");
    const l03 = await start(id, "orbits", "L03");
    expect(l03.sections.map((item) => item.label)).toEqual(["§5.3"]);
    const third = await start(id, "orbits", "第 3 讲");
    expect(third.sections.map((item) => item.label)).toEqual(["§5.1"]);
    const keys = Object.keys(readDoc(id).xuegen.lessons ?? {}).sort();
    expect(keys).toEqual(["orbits/L03", "orbits/第 3 讲"].sort());
  });

  it("matches numbered headings and never mistakes Chapter N for a section number", async () => {
    const id = await createCanvas("astronomy");
    const v1 = await start(id, "variants", "V1");
    expect(v1.sections.map((item) => item.label)).toEqual(["§6.1", "§6.2", "§6.3"]);
    expect(v1.missing).toEqual([]);
    const v2 = await start(id, "variants", "V2");
    expect(v2.sections).toEqual([]);
    expect(v2.missing).toEqual(["§6.4"]);
  });

  it("records learning with empty sections for a bookless course, an unreadable book, or unmatched lesson", async () => {
    const id = await createCanvas("astronomy");
    for (const [course, lesson] of [
      ["cooking", "C1"],
      ["brokenbook", "B1"],
      ["orbits", "D99"],
    ] as const) {
      const result = await start(id, course, lesson);
      expect(result.sections, `${course}/${lesson}`).toEqual([]);
      expect(readDoc(id).xuegen.learning).toBe(`${course}/${lesson}`);
      expect(readDoc(id).xuegen.lessons?.[`${course}/${lesson}`]).toMatchObject({
        course,
        lesson,
        sections: [],
      });
    }
    expect(readDoc(id).nodes.some((node) => node.xuegen.shelf === "missingbook")).toBe(false);
  });

  it("adds a textbook left of existing cards without overlap and only once", async () => {
    const id = await createCanvas("astronomy");
    const card: CanvasDocNode = {
      id: "card-1",
      type: "text",
      x: 0,
      y: 0,
      width: 480,
      height: 260,
      text: "已有卡",
      xuegen: { kind: "note" },
    };
    const patched = await handleDataRequest({
      kind: "canvas.patch",
      id,
      patch: { addNodes: [card] },
    });
    expect(patched.ok).toBe(true);
    await start(id, "orbits", "L03");
    const doc = readDoc(id);
    const material = doc.nodes.find((node) => node.xuegen.kind === "material");
    const existing = doc.nodes.find((node) => node.id === "card-1");
    expect(material).toBeDefined();
    expect(existing).toBeDefined();
    if (material !== undefined && existing !== undefined) {
      expect(material.x + material.width).toBeLessThanOrEqual(existing.x);
      expect(overlaps(material, existing)).toBe(false);
      for (const other of doc.nodes) {
        if (other.id === material.id) continue;
        expect(overlaps(material, other), other.id).toBe(false);
      }
    }
    const before = readFileSync(canvasFile(id), "utf8");
    await start(id, "orbits", "L03");
    expect(readFileSync(canvasFile(id), "utf8")).toBe(before);
    expect(readDoc(id).nodes.filter((node) => node.xuegen.kind === "material")).toHaveLength(1);
  });

  it("keeps both lesson entries and the old at/sections when switching D9 → D10 → D9", async () => {
    const id = await createCanvas("astronomy");
    const first = await start(id, "orbits", "D9");
    const firstDoc = readDoc(id);
    const firstEntry = firstDoc.xuegen.lessons?.["orbits/D9"];
    await new Promise((resolve) => setTimeout(resolve, 15));
    await start(id, "orbits", "D10");
    await new Promise((resolve) => setTimeout(resolve, 15));
    const back = await start(id, "orbits", "D9");
    expect(back.sections).toEqual(first.sections);
    const doc = readDoc(id);
    expect(Object.keys(doc.xuegen.lessons ?? {}).sort()).toEqual(["orbits/D10", "orbits/D9"]);
    expect(doc.xuegen.lessons?.["orbits/D9"]).toEqual(firstEntry);
    expect(doc.xuegen.learning).toBe("orbits/D9");
  });

  it("re-links sections to a new material node after the old textbook node was deleted", async () => {
    const id = await createCanvas("astronomy");
    await start(id, "orbits", "D9");
    const before = readDoc(id);
    const oldMaterial = before.nodes.find((node) => node.xuegen.kind === "material");
    expect(oldMaterial).toBeDefined();
    const oldAt = before.xuegen.lessons?.["orbits/D9"]?.at;
    const removed = await handleDataRequest({
      kind: "canvas.patch",
      id,
      patch: { removeNodes: [oldMaterial?.id ?? ""] },
    });
    expect(removed.ok).toBe(true);
    const again = await start(id, "orbits", "D9");
    const after = readDoc(id);
    const newMaterial = after.nodes.find((node) => node.xuegen.kind === "material");
    expect(newMaterial).toBeDefined();
    expect(newMaterial?.id).not.toBe(oldMaterial?.id);
    expect(again.sections.every((item) => item.material === newMaterial?.id)).toBe(true);
    expect(after.xuegen.lessons?.["orbits/D9"]?.at).toBe(oldAt);
    expect(after.xuegen.lessons?.["orbits/D9"]?.sections).toEqual(again.sections);
  });

  it("returns clear errors without touching the canvas file", async () => {
    const noSubject = await createCanvas(null);
    const noSubjectBefore = readFileSync(canvasFile(noSubject), "utf8");
    const missingSubject = await handleDataRequest({
      kind: "canvas.startLesson",
      id: noSubject,
      course: "orbits",
      lesson: "D9",
      today: "2026-12-22",
    });
    expect(missingSubject).toEqual({ ok: false, code: "invalid-request", error: "这张画布没有科目" });
    expect(readFileSync(canvasFile(noSubject), "utf8")).toBe(noSubjectBefore);

    const id = await createCanvas("astronomy");
    const before = readFileSync(canvasFile(id), "utf8");
    const wrongCourse = await handleDataRequest({
      kind: "canvas.startLesson",
      id,
      course: "nope",
      lesson: "D9",
      today: "2026-12-22",
    });
    expect(wrongCourse).toEqual({ ok: false, code: "invalid-request", error: "这门课不在这一科里" });
    expect(readFileSync(canvasFile(id), "utf8")).toBe(before);
    const wrongLesson = await handleDataRequest({
      kind: "canvas.startLesson",
      id,
      course: "orbits",
      lesson: "NOPE",
      today: "2026-12-22",
    });
    expect(wrongLesson).toEqual({ ok: false, code: "invalid-request", error: "课程里没有这一节" });
    expect(readFileSync(canvasFile(id), "utf8")).toBe(before);

    const ghost = await createCanvas("ghost-subject");
    const ghostBefore = readFileSync(canvasFile(ghost), "utf8");
    const failed = await handleDataRequest({
      kind: "canvas.startLesson",
      id: ghost,
      course: "orbits",
      lesson: "D9",
      today: "2026-12-22",
    });
    expect(failed.ok).toBe(false);
    if (!failed.ok) expect(failed.error.length).toBeGreaterThan(0);
    expect(existsSync(canvasFile(ghost))).toBe(true);
    expect(readFileSync(canvasFile(ghost), "utf8")).toBe(ghostBefore);
  });

  it("serializes two concurrent requests on the same canvas so the later one wins without corruption", async () => {
    const id = await createCanvas("astronomy");
    const [first, second] = await Promise.all([
      handleDataRequest({
        kind: "canvas.startLesson",
        id,
        course: "orbits",
        lesson: "D9",
        today: "2026-12-22",
      }),
      handleDataRequest({
        kind: "canvas.startLesson",
        id,
        course: "orbits",
        lesson: "D10",
        today: "2026-12-22",
      }),
    ]);
    expect(first.ok).toBe(true);
    expect(second.ok).toBe(true);
    const doc = readDoc(id);
    expect(doc.xuegen.learning).toBe("orbits/D10");
    expect(Object.keys(doc.xuegen.lessons ?? {}).sort()).toEqual(["orbits/D10", "orbits/D9"]);
    expect(doc.nodes.filter((node) => node.xuegen.kind === "material")).toHaveLength(1);
  });
});
