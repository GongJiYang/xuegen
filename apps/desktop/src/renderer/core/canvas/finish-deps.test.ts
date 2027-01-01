import { beforeEach, describe, expect, it, vi } from "vitest";
import { emptyRest, type CanvasDoc, type CanvasLessonEntry } from "@shared/canvas-doc.js";

const clientMock = vi.hoisted(() => ({
  data: vi.fn(),
  send: vi.fn(),
  listeners: [] as ((event: unknown) => void)[],
}));

vi.mock("../client.js", () => ({
  data: clientMock.data,
  send: clientMock.send,
  subscribe: (listener: (event: unknown) => void) => {
    clientMock.listeners.push(listener);
    return () => {
      const index = clientMock.listeners.indexOf(listener);
      if (index >= 0) clientMock.listeners.splice(index, 1);
    };
  },
}));

vi.mock("../today.js", () => ({
  todayKey: () => "2026-12-14",
  now: () => new Date("2026-12-14T10:00:00.000Z"),
}));

import { createFinishDeps } from "./finish-deps.js";
import { registerCanvasWriteGate } from "./write-gate.js";

async function flush(): Promise<void> {
  for (let index = 0; index < 6; index += 1) await Promise.resolve();
}

function reply(requestId: string, payload: Record<string, unknown>): void {
  for (const listener of [...clientMock.listeners]) {
    listener({ type: "canvas-finish-reply", requestId, ...payload });
  }
}

function entryOf(key: string): CanvasLessonEntry {
  return {
    course: "epp",
    lesson: key.slice(key.indexOf("/") + 1),
    topic: "课",
    sections: [],
    missing: [],
    at: "2026-12-01T00:00:00.000Z",
  };
}

function docOf(entries: Record<string, CanvasLessonEntry>): CanvasDoc {
  return {
    nodes: [],
    edges: [],
    xuegen: {
      version: 1,
      title: "画布",
      subject: null,
      created: "2026-12-01T00:00:00.000Z",
      updated: "2026-12-01T00:00:00.000Z",
      lessons: entries,
    },
    rest: emptyRest(),
  };
}

beforeEach(() => {
  clientMock.data.mockReset();
  clientMock.send.mockReset();
  clientMock.listeners.length = 0;
});

describe("finish-deps", () => {
  it("把 course.finish / unfinish / recordStatus 和画布读写接对", async () => {
    const key = "epp/D8";
    const doc = docOf({ [key]: entryOf(key) });
    clientMock.data.mockImplementation(async (request: { kind: string }) => {
      switch (request.kind) {
        case "course.finish":
          return {
            ok: true,
            data: {
              slug: "epp",
              record: "2026-12-14-01",
              heading: "第 8 课",
              lesson: { id: "D8", content: "行星轨道" },
              done: true,
              next: null,
              existing: false,
              undoable: true,
            },
          };
        case "course.unfinish":
          return { ok: true, data: { restored: [], removed: [], keptCards: [] } };
        case "course.recordStatus":
          return {
            ok: true,
            data: { exists: true, pending: true, done: true, verified: false, left: null, summary: null },
          };
        case "canvas.read":
          return { ok: true, data: doc };
        case "canvas.patch":
          return { ok: true, data: { doc, changed: true } };
        default:
          throw new Error(`unexpected ${request.kind}`);
      }
    });
    const notify = vi.fn();
    const deps = createFinishDeps(notify);

    await expect(deps.finish({ slug: "epp", lesson: "D8", unanswered: true })).resolves.toEqual({
      ok: true,
      record: "2026-12-14-01",
      undoable: true,
    });
    expect(clientMock.data).toHaveBeenLastCalledWith({
      kind: "course.finish",
      slug: "epp",
      lesson: "D8",
      today: "2026-12-14",
      unanswered: true,
    });

    await expect(deps.unfinish({ slug: "epp", record: "2026-12-14-01" })).resolves.toEqual({ ok: true });
    expect(clientMock.data).toHaveBeenLastCalledWith({
      kind: "course.unfinish",
      slug: "epp",
      record: "2026-12-14-01",
    });

    await expect(deps.recordStatus({ slug: "epp", record: "2026-12-14-01" })).resolves.toEqual({
      ok: true,
      exists: true,
      pending: true,
    });
    expect(clientMock.data).toHaveBeenLastCalledWith({
      kind: "course.recordStatus",
      slug: "epp",
      record: "2026-12-14-01",
    });

    await expect(deps.readDoc("a")).resolves.toEqual(doc);
    expect(clientMock.data).toHaveBeenLastCalledWith({ kind: "canvas.read", id: "a" });

    const finish = { record: "2026-12-14-01", at: "2026-12-14T10:00:00.000Z", undoable: true };
    await deps.patchLesson("a", key, (entry) => ({ ...entry, finish }));
    expect(clientMock.data).toHaveBeenLastCalledWith({
      kind: "canvas.patch",
      id: "a",
      patch: { lessons: { [key]: { ...entryOf(key), finish } } },
    });
    const patchCalls = clientMock.data.mock.calls.filter(
      (call) => (call[0] as { kind: string }).kind === "canvas.patch",
    ).length;
    const change = vi.fn((entry: CanvasLessonEntry) => entry);
    await deps.patchLesson("a", "epp/missing", change);
    expect(change).not.toHaveBeenCalled();
    expect(
      clientMock.data.mock.calls.filter((call) => (call[0] as { kind: string }).kind === "canvas.patch"),
    ).toHaveLength(patchCalls);

    deps.notify("学根停下了");
    expect(notify).toHaveBeenCalledWith("学根停下了");
    expect(deps.now()).toBe("2026-12-14T10:00:00.000Z");

    clientMock.data.mockResolvedValueOnce({ ok: false, code: "script-failed", error: "这节课不在计划里" });
    await expect(deps.finish({ slug: "epp", lesson: "D9", unanswered: false })).resolves.toEqual({
      ok: false,
      error: "这节课不在计划里",
    });
    clientMock.data.mockResolvedValueOnce({ ok: false, code: "unknown", error: "查不了" });
    await expect(deps.recordStatus({ slug: "epp", record: "2026-12-14-01" })).resolves.toEqual({
      ok: false,
      error: "查不了",
    });
  });

  it("patchLesson 把 fold 一起写进同一次 canvas.patch", async () => {
    const key = "epp/D8";
    const doc = docOf({ [key]: entryOf(key) });
    clientMock.data.mockImplementation(async (request: { kind: string; patch?: unknown }) => {
      if (request.kind === "canvas.read") return { ok: true, data: doc };
      if (request.kind === "canvas.patch") return { ok: true, data: { doc, changed: true } };
      throw new Error(`unexpected ${request.kind}`);
    });
    const deps = createFinishDeps();
    const finish = { record: "2026-12-14-01", at: "2026-12-14T10:00:00.000Z", undoable: true };
    const fold = {
      id: "fold:1",
      type: "text" as const,
      x: 0,
      y: 0,
      width: 480,
      height: 148,
      text: "D8 学的 · 主题",
      xuegen: { kind: "fold" as const, lesson: key, open: false, at: finish.at },
    };
    await deps.patchLesson(
      "a",
      key,
      (entry) => ({ ...entry, finish }),
      () => ({ addNodes: [fold] }),
    );
    expect(clientMock.data).toHaveBeenLastCalledWith({
      kind: "canvas.patch",
      id: "a",
      patch: { addNodes: [fold], lessons: { [key]: { ...entryOf(key), finish } } },
    });
  });

  it("background 发 canvas-finish 请求，别的 requestId 的回复不会认错", async () => {
    const deps = createFinishDeps();
    let settled: unknown = null;
    const promise = deps.background({
      canvasId: "a",
      key: "epp/D8",
      record: "2026-12-14-01",
      action: "write",
    });
    void promise.then((value) => {
      settled = value;
    });
    expect(clientMock.send).toHaveBeenCalledTimes(1);
    const sent = clientMock.send.mock.calls[0]?.[0] as Record<string, unknown>;
    expect(sent).toEqual({
      type: "canvas-finish",
      requestId: expect.any(String),
      canvasId: "a",
      lesson: "epp/D8",
      record: "2026-12-14-01",
      action: "write",
    });
    expect(clientMock.listeners).toHaveLength(1);
    reply("other-id", { ok: true, state: "written" });
    await flush();
    expect(settled).toBeNull();
    expect(clientMock.listeners).toHaveLength(1);
    reply(String(sent.requestId), { ok: true, state: "writing" });
    await promise;
    expect(settled).toEqual({ ok: true, state: "writing" });
    expect(clientMock.listeners).toHaveLength(0);

    clientMock.send.mockClear();
    const failing = deps.background({
      canvasId: "a",
      key: "epp/D8",
      record: "2026-12-14-01",
      action: "stop",
    });
    const stopRequest = clientMock.send.mock.calls[0]?.[0] as Record<string, unknown>;
    expect(stopRequest.action).toBe("stop");
    expect(stopRequest.requestId).not.toBe(sent.requestId);
    reply(String(stopRequest.requestId), { ok: false, error: "没在写" });
    await expect(failing).resolves.toEqual({ ok: false, error: "没在写" });
    expect(clientMock.listeners).toHaveLength(0);
  });

  it("后台进程中途没了：正在等的 write / stop 当作失败并取消监听", async () => {
    const deps = createFinishDeps();
    const write = deps.background({
      canvasId: "a",
      key: "epp/D8",
      record: "2026-12-14-01",
      action: "write",
    });
    expect(clientMock.listeners).toHaveLength(1);
    reply("other-id", { ok: true, state: "written" });
    for (const listener of [...clientMock.listeners]) {
      listener({ type: "agent-status", status: "ready" });
    }
    expect(clientMock.listeners).toHaveLength(1);
    for (const listener of [...clientMock.listeners]) {
      listener({ type: "agent-status", status: "crashed" });
    }
    await expect(write).resolves.toEqual({ ok: false, error: "学根中途关掉了" });
    expect(clientMock.listeners).toHaveLength(0);

    clientMock.send.mockClear();
    const stop = deps.background({
      canvasId: "a",
      key: "epp/D8",
      record: "2026-12-14-01",
      action: "stop",
    });
    expect(clientMock.listeners).toHaveLength(1);
    for (const listener of [...clientMock.listeners]) {
      listener({ type: "fatal", error: "崩了", gaveUp: true });
    }
    await expect(stop).resolves.toEqual({ ok: false, error: "学根中途关掉了" });
    expect(clientMock.listeners).toHaveLength(0);
  });
  it("assignSection / unassignSection / clearFree 接对；finish 带 left 和 partial", async () => {
    const from = { material: "m1", section: "s2", label: "§5.2", at: "2026-12-14T09:00:00.000Z" };
    const previous = entryOf("epp/D8");
    clientMock.data.mockImplementation(async (request: { kind: string }) => {
      switch (request.kind) {
        case "course.finish":
          return {
            ok: true,
            data: {
              slug: "epp",
              record: "2026-12-14-01",
              heading: "第 8 课",
              lesson: { id: "D8", content: "行星轨道" },
              done: false,
              next: null,
              existing: false,
              undoable: true,
            },
          };
        case "canvas.assignSection":
          return { ok: true, data: { key: "epp/D8", from } };
        case "canvas.unassignSection":
          return { ok: true, data: { key: "epp/D8" } };
        case "canvas.patch":
          return { ok: true, data: { doc: docOf({}), changed: true } };
        default:
          throw new Error(`unexpected ${request.kind}`);
      }
    });
    const deps = createFinishDeps();
    await expect(
      deps.finish({
        slug: "epp",
        lesson: "D8",
        unanswered: false,
        left: "§5.1、§5.2",
        partial: true,
      }),
    ).resolves.toEqual({ ok: true, record: "2026-12-14-01", undoable: true });
    expect(clientMock.data).toHaveBeenLastCalledWith({
      kind: "course.finish",
      slug: "epp",
      lesson: "D8",
      today: "2026-12-14",
      unanswered: false,
      left: "§5.1、§5.2",
      partial: true,
    });
    await expect(deps.assignSection!({ canvasId: "a", course: "epp", lesson: "D8" })).resolves.toEqual({
      ok: true,
      key: "epp/D8",
      from,
    });
    expect(clientMock.data).toHaveBeenLastCalledWith({
      kind: "canvas.assignSection",
      id: "a",
      course: "epp",
      lesson: "D8",
      today: "2026-12-14",
    });
    await expect(
      deps.unassignSection!({
        canvasId: "a",
        course: "epp",
        lesson: "D8",
        from,
        learning: "epp/D9",
        previous,
        cards: ["c1", "c2"],
      }),
    ).resolves.toEqual({ ok: true });
    expect(clientMock.data).toHaveBeenLastCalledWith({
      kind: "canvas.unassignSection",
      id: "a",
      course: "epp",
      lesson: "D8",
      from,
      learning: "epp/D9",
      previous,
      cards: ["c1", "c2"],
    });
    await expect(deps.clearFree!("a")).resolves.toEqual({ ok: true });
    expect(clientMock.data).toHaveBeenLastCalledWith({
      kind: "canvas.patch",
      id: "a",
      patch: { free: null },
    });
  });
});

describe("finish-deps 的读和写", () => {
  async function settle(): Promise<void> {
    for (let index = 0; index < 8; index += 1) await Promise.resolve();
  }

  const cases: {
    name: string;
    mode: "read" | "write";
    background: boolean;
    run: (deps: ReturnType<typeof createFinishDeps>) => Promise<unknown>;
  }[] = [
    {
      name: "readDoc",
      mode: "read",
      background: false,
      run: (deps) => deps.readDoc("a"),
    },
    {
      name: "recordStatus",
      mode: "read",
      background: false,
      run: (deps) => deps.recordStatus({ slug: "epp", record: "r1" }),
    },
    {
      name: "background status",
      mode: "read",
      background: true,
      run: (deps) => deps.background({ canvasId: "a", key: "epp/D8", record: "r1", action: "status" }),
    },
    {
      name: "background stop",
      mode: "read",
      background: true,
      run: (deps) => deps.background({ canvasId: "a", key: "epp/D8", record: "r1", action: "stop" }),
    },
    {
      name: "background write",
      mode: "write",
      background: true,
      run: (deps) => deps.background({ canvasId: "a", key: "epp/D8", record: "r1", action: "write" }),
    },
    {
      name: "patchLesson",
      mode: "write",
      background: false,
      run: (deps) => deps.patchLesson("a", "epp/D8", (entry) => entry),
    },
    {
      name: "assignSection",
      mode: "write",
      background: false,
      run: (deps) => deps.assignSection!({ canvasId: "a", course: "epp", lesson: "D8" }),
    },
    {
      name: "unassignSection",
      mode: "write",
      background: false,
      run: (deps) =>
        deps.unassignSection!({
          canvasId: "a",
          course: "epp",
          lesson: "D8",
          from: { material: "m1", section: "s1", label: "§1", at: "2026-12-01T00:00:00.000Z" },
          learning: null,
          previous: null,
          cards: [],
        }),
    },
    {
      name: "clearFree",
      mode: "write",
      background: false,
      run: (deps) => deps.clearFree!("a"),
    },
    {
      name: "finish",
      mode: "write",
      background: false,
      run: (deps) => deps.finish({ slug: "epp", lesson: "D8", unanswered: false }),
    },
    {
      name: "unfinish",
      mode: "write",
      background: false,
      run: (deps) => deps.unfinish({ slug: "epp", record: "r1" }),
    },
  ];

  for (const item of cases) {
    it(`${item.name} 是${item.mode === "read" ? "读" : "写"}`, async () => {
      const key = "epp/D8";
      const doc = docOf({ [key]: entryOf(key) });
      clientMock.data.mockImplementation(async (request: { kind: string }) => {
        switch (request.kind) {
          case "canvas.read":
            return { ok: true, data: doc };
          case "canvas.patch":
            return { ok: true, data: { doc, changed: true } };
          case "canvas.assignSection":
            return {
              ok: true,
              data: {
                key,
                from: { material: "m1", section: "s1", label: "§1", at: "2026-12-01T00:00:00.000Z" },
              },
            };
          case "canvas.unassignSection":
            return { ok: true, data: { key } };
          case "course.finish":
            return {
              ok: true,
              data: {
                slug: "epp",
                record: "r1",
                heading: "第 8 课",
                lesson: { id: "D8", content: "课" },
                done: true,
                next: null,
                existing: false,
                undoable: true,
              },
            };
          case "course.unfinish":
            return { ok: true, data: { restored: [], removed: [], keptCards: [] } };
          case "course.recordStatus":
            return {
              ok: true,
              data: { exists: true, pending: false, done: true, verified: false, left: null, summary: null },
            };
          default:
            throw new Error(`unexpected ${request.kind}`);
        }
      });
      let release = (): void => undefined;
      const wait = new Promise<void>((resolve) => {
        release = resolve;
      });
      const flush = vi.fn(() => wait);
      const unregister = registerCanvasWriteGate("a", flush);
      const deps = createFinishDeps(() => undefined, "a");
      let settled = false;
      const promise = Promise.resolve(item.run(deps)).then(() => {
        settled = true;
      });
      await settle();
      if (item.mode === "read") {
        expect(flush).not.toHaveBeenCalled();
        expect(clientMock.data.mock.calls.length + clientMock.send.mock.calls.length).toBe(1);
      } else {
        expect(flush).toHaveBeenCalled();
        expect(clientMock.data).not.toHaveBeenCalled();
        expect(clientMock.send).not.toHaveBeenCalled();
        release();
        await settle();
        expect(clientMock.data.mock.calls.length + clientMock.send.mock.calls.length).toBe(1);
      }
      if (item.background) {
        const sent = clientMock.send.mock.calls[0]?.[0] as Record<string, unknown>;
        reply(String(sent.requestId), { ok: true, state: "idle" });
        await promise;
        expect(settled).toBe(true);
      } else {
        await promise;
        expect(settled).toBe(true);
      }
      unregister();
    });
  }
});
