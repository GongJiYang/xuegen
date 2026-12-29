// @vitest-environment node
import { rmSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { CanvasLessonEntry } from "../../shared/canvas-doc.js";
import type { CanvasTeachRequest } from "../../shared/canvas-teach.js";
import { patchCanvas, readCanvas } from "../canvas-store.js";
import { runCanvasTeach } from "./run.js";
import { firstResponse, makeDeps, nextResponse, NOW, setupFixture, type Fixture } from "./test-helpers.js";

const fixtures: Fixture[] = [];

afterEach(() => {
  for (const fixture of fixtures.splice(0)) rmSync(fixture.base, { recursive: true, force: true });
});

function fixture(options: Parameters<typeof setupFixture>[0] = {}): Fixture {
  const created = setupFixture(options);
  fixtures.push(created);
  return created;
}

function request(overrides: Partial<CanvasTeachRequest> = {}): CanvasTeachRequest {
  return {
    type: "canvas-teach",
    requestId: "r1",
    canvasId: "canvas",
    materialId: "m1",
    sectionId: "s1",
    action: "next",
    ...overrides,
  };
}

function lessonEntry(lesson: string, section: string): CanvasLessonEntry {
  return {
    course: "orbits",
    lesson,
    topic: `${lesson} 主题`,
    sections: [{ material: "m1", section, label: "§5.2" }],
    missing: [],
    at: NOW,
  };
}

function addLessons(f: Fixture, entries: Record<string, CanvasLessonEntry>): void {
  patchCanvas(f.vault, f.canvasId, { lessons: entries }, NOW);
}

describe("canvas teach lesson tag", () => {
  it("writes xuegen.lesson when the canvas lessons contain the section for that lesson", async () => {
    const f = fixture();
    addLessons(f, { "orbits/D9": lessonEntry("D9", "s1") });
    const complete = vi.fn().mockResolvedValue(firstResponse());
    const reply = await runCanvasTeach(request({ canvasId: f.canvasId, lesson: "orbits/D9" }), makeDeps(f, { complete }));
    if (!reply.ok || reply.nodeId === undefined) throw new Error("expected ok");
    const card = readCanvas(f.vault, f.canvasId).nodes.find((node) => node.id === reply.nodeId);
    expect(card?.xuegen.lesson).toBe("orbits/D9");
  });

  it("omits xuegen.lesson when the request has none", async () => {
    const f = fixture();
    addLessons(f, { "orbits/D9": lessonEntry("D9", "s1") });
    const complete = vi.fn().mockResolvedValue(firstResponse());
    const reply = await runCanvasTeach(request({ canvasId: f.canvasId }), makeDeps(f, { complete }));
    if (!reply.ok || reply.nodeId === undefined) throw new Error("expected ok");
    const card = readCanvas(f.vault, f.canvasId).nodes.find((node) => node.id === reply.nodeId);
    expect(card?.xuegen).not.toHaveProperty("lesson");
  });

  it("releases without a lesson tag when the lesson or section is missing from the canvas", async () => {
    const f = fixture();
    addLessons(f, { "orbits/D9": lessonEntry("D9", "s2") });
    const complete = vi.fn().mockResolvedValueOnce(firstResponse()).mockResolvedValueOnce(nextResponse());
    const deps = makeDeps(f, { complete });
    const unknown = await runCanvasTeach(
      request({ canvasId: f.canvasId, requestId: "r1", lesson: "orbits/D99" }),
      deps,
    );
    if (!unknown.ok || unknown.nodeId === undefined) throw new Error("expected ok");
    const wrongSection = await runCanvasTeach(
      request({ canvasId: f.canvasId, requestId: "r2", lesson: "orbits/D9" }),
      deps,
    );
    if (!wrongSection.ok || wrongSection.nodeId === undefined) throw new Error("expected ok");
    const doc = readCanvas(f.vault, f.canvasId);
    expect(doc.nodes.find((node) => node.id === unknown.nodeId)?.xuegen).not.toHaveProperty("lesson");
    expect(doc.nodes.find((node) => node.id === wrongSection.nodeId)?.xuegen).not.toHaveProperty("lesson");
    expect(doc.nodes.filter((node) => node.xuegen.kind === "card")).toHaveLength(2);
  });

  it("tags cards released by different lessons that use the same section", async () => {
    const f = fixture();
    addLessons(f, {
      "orbits/D3": lessonEntry("D3", "s1"),
      "orbits/D15": lessonEntry("D15", "s1"),
    });
    const complete = vi.fn().mockResolvedValueOnce(firstResponse()).mockResolvedValueOnce(nextResponse());
    const deps = makeDeps(f, { complete });
    const first = await runCanvasTeach(
      request({ canvasId: f.canvasId, requestId: "r1", lesson: "orbits/D3" }),
      deps,
    );
    const second = await runCanvasTeach(
      request({ canvasId: f.canvasId, requestId: "r2", lesson: "orbits/D15" }),
      deps,
    );
    if (!first.ok || first.nodeId === undefined) throw new Error("expected ok");
    if (!second.ok || second.nodeId === undefined) throw new Error("expected ok");
    const doc = readCanvas(f.vault, f.canvasId);
    expect(doc.nodes.find((node) => node.id === first.nodeId)?.xuegen.lesson).toBe("orbits/D3");
    expect(doc.nodes.find((node) => node.id === second.nodeId)?.xuegen.lesson).toBe("orbits/D15");
  });

  it("uses the releasing next request's lesson for a prepared card", async () => {
    const f = fixture();
    addLessons(f, {
      "orbits/D3": lessonEntry("D3", "s1"),
      "orbits/D9": lessonEntry("D9", "s1"),
    });
    const complete = vi.fn().mockResolvedValueOnce(firstResponse()).mockResolvedValueOnce(nextResponse());
    const deps = makeDeps(f, { complete });
    await runCanvasTeach(request({ canvasId: f.canvasId, requestId: "r1" }), deps);
    const prepared = await runCanvasTeach(
      request({ canvasId: f.canvasId, requestId: "p1", action: "prepare", lesson: "orbits/D3" }),
      deps,
    );
    expect(prepared).toEqual({ type: "canvas-teach-reply", requestId: "p1", ok: true, done: false });
    const released = await runCanvasTeach(
      request({ canvasId: f.canvasId, requestId: "r2", lesson: "orbits/D9" }),
      deps,
    );
    if (!released.ok || released.nodeId === undefined) throw new Error("expected ok");
    expect(complete).toHaveBeenCalledTimes(2);
    const doc = readCanvas(f.vault, f.canvasId);
    expect(doc.nodes.find((node) => node.id === released.nodeId)?.xuegen.lesson).toBe("orbits/D9");
  });
});
