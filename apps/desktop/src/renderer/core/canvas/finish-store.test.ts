import { beforeEach, describe, expect, it } from "vitest";
import {
  emptyRest,
  type CanvasDoc,
  type CanvasDocNode,
  type CanvasLessonEntry,
  type CanvasPatch,
} from "@shared/canvas-doc.js";
import { buildFoldNode, isFoldNode } from "@shared/canvas-fold.js";
import {
  assignAndFinish,
  checkFinish,
  finishLesson,
  skipFree,
  getFinishState,
  resetFinishStore,
  retryFinish,
  undoFinish,
  type FinishDeps,
} from "./finish-store.js";

type Bg = Awaited<ReturnType<FinishDeps["background"]>>;
type Status = Awaited<ReturnType<FinishDeps["recordStatus"]>>;

function deferred<T>(): { promise: Promise<T>; resolve: (value: T) => void; reject: (reason?: unknown) => void } {
  let resolve: (value: T) => void = () => undefined;
  let reject: (reason?: unknown) => void = () => undefined;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

async function flush(): Promise<void> {
  for (let index = 0; index < 12; index += 1) await Promise.resolve();
}

const bgOk = (state: "written" | "writing" | "idle"): Bg => ({ ok: true, state });

function entryOf(key: string, extra: Partial<CanvasLessonEntry> = {}): CanvasLessonEntry {
  const at = key.indexOf("/");
  return {
    course: key.slice(0, at),
    lesson: key.slice(at + 1),
    topic: "课",
    sections: [],
    missing: [],
    at: "2026-12-01T00:00:00.000Z",
    ...extra,
  };
}

function docOf(entries: Record<string, CanvasLessonEntry>, nodes: CanvasDocNode[] = []): CanvasDoc {
  return {
    nodes,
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

function answeredNode(key: string): CanvasDocNode {
  return {
    id: "c1",
    type: "text",
    x: 0,
    y: 0,
    width: 100,
    height: 100,
    xuegen: {
      kind: "card",
      lesson: key,
      card: { n: 1, title: "卡", paragraphs: ["内容"] },
      tries: [{ answer: "答", verdict: "right", text: "对", at: "2026-12-10T00:00:00.000Z" }],
    },
  };
}

interface FakeOptions {
  docs?: Record<string, CanvasDoc>;
  readDoc?: FinishDeps["readDoc"];
  assignSection?: NonNullable<FinishDeps["assignSection"]>;
  unassignSection?: NonNullable<FinishDeps["unassignSection"]>;
  clearFree?: NonNullable<FinishDeps["clearFree"]>;
  finish?: FinishDeps["finish"];
  unfinish?: FinishDeps["unfinish"];
  recordStatus?: FinishDeps["recordStatus"];
  background?: FinishDeps["background"];
}

function assignDefault(docs: Map<string, CanvasDoc>, input: {
  canvasId: string;
  course: string;
  lesson: string;
}): { ok: true; key: string; from: NonNullable<CanvasDoc["xuegen"]["free"]> } | { ok: false; error: string } {
  const doc = docs.get(input.canvasId);
  const free = doc?.xuegen.free;
  if (doc === undefined || free === undefined) return { ok: false, error: "这一小节已经不在了" };
  const key = `${input.course}/${input.lesson}`;
  const previous = doc.xuegen.lessons?.[key];
  const sections = previous?.sections ?? [];
  const nextSections = sections.some((item) => item.material === free.material && item.section === free.section)
    ? sections
    : [...sections, { material: free.material, section: free.section, label: free.label }];
  doc.xuegen.lessons = {
    ...(doc.xuegen.lessons ?? {}),
    [key]: {
      ...(previous ?? {
        course: input.course,
        lesson: input.lesson,
        topic: "课",
        sections: nextSections,
        missing: [],
        at: "2026-12-01T00:00:00.000Z",
      }),
      sections: nextSections,
    },
  };
  doc.xuegen.learning = key;
  delete doc.xuegen.free;
  for (const node of doc.nodes) {
    const source = node.xuegen.source as { material?: string; section?: string } | undefined;
    if (node.xuegen.kind === "card" && source?.material === free.material && source?.section === free.section && node.xuegen.lesson === undefined) {
      node.xuegen.lesson = key;
    }
  }
  return { ok: true, key, from: free };
}

function fakeEnv(options: FakeOptions = {}) {
  const docs = new Map<string, CanvasDoc>();
  for (const [id, doc] of Object.entries(options.docs ?? {})) docs.set(id, doc);
  const calls: string[] = [];
  const notifications: string[] = [];
  const patches: CanvasPatch[] = [];
  const deps: FinishDeps = {
    async readDoc(canvasId) {
      calls.push("readDoc");
      if (options.readDoc !== undefined) return options.readDoc(canvasId);
      const doc = docs.get(canvasId);
      if (doc === undefined) throw new Error("画布不在了");
      return doc;
    },
    async patchLesson(canvasId, key, change, extra) {
      calls.push("patchLesson");
      const doc = docs.get(canvasId);
      if (doc === undefined) return;
      const entry = doc.xuegen.lessons?.[key];
      if (entry === undefined) return;
      const next = change(entry);
      if (next === entry) return;
      const extraPatch = extra === undefined ? null : extra(doc, next);
      const full: CanvasPatch = { ...(extraPatch ?? {}), lessons: { [key]: next } };
      patches.push(full);
      if (full.addNodes !== undefined) {
        doc.nodes = [...doc.nodes, ...full.addNodes.map((node) => structuredClone(node))];
      }
      for (const fields of full.setNodes ?? []) {
        const index = doc.nodes.findIndex((node) => node.id === fields.id);
        const node = doc.nodes[index];
        if (node === undefined) continue;
        const copy = structuredClone(node) as CanvasDocNode & Record<string, unknown>;
        for (const [field, value] of Object.entries(fields)) {
          if (field === "id" || value === undefined) continue;
          if (field === "xuegen" && typeof value === "object" && value !== null) {
            copy.xuegen = { ...copy.xuegen, ...(value as Record<string, unknown>) };
          } else {
            copy[field] = value;
          }
        }
        doc.nodes = [...doc.nodes];
        doc.nodes[index] = copy;
      }
      for (const id of full.removeNodes ?? []) {
        doc.nodes = doc.nodes.filter((node) => node.id !== id);
        doc.edges = doc.edges.filter((edge) => edge.fromNode !== id && edge.toNode !== id);
      }
      if (doc.xuegen.lessons === undefined) doc.xuegen.lessons = {};
      doc.xuegen.lessons[key] = next;
    },
    async assignSection(input) {
      calls.push("assignSection");
      if (options.assignSection !== undefined) return options.assignSection(input);
      return assignDefault(docs, input);
    },
    async unassignSection(input) {
      calls.push("unassignSection");
      if (options.unassignSection !== undefined) return options.unassignSection(input);
      const doc = docs.get(input.canvasId);
      if (doc === undefined) return { ok: false, error: "画布不在了" };
      const key = `${input.course}/${input.lesson}`;
      doc.xuegen.free = input.from;
      if (input.learning === null) delete doc.xuegen.learning;
      else doc.xuegen.learning = input.learning;
      if (input.previous === null) {
        if (doc.xuegen.lessons !== undefined) delete doc.xuegen.lessons[key];
      } else {
        if (doc.xuegen.lessons === undefined) doc.xuegen.lessons = {};
        doc.xuegen.lessons[key] = input.previous;
      }
      const cards = new Set(input.cards);
      for (const node of doc.nodes) {
        if (cards.has(node.id) && node.xuegen.lesson === key) delete node.xuegen.lesson;
      }
      const folds = doc.nodes.filter((node) => isFoldNode(node) && node.xuegen.lesson === key);
      if (folds.length > 0) {
        const ids = new Set(folds.map((node) => node.id));
        doc.nodes = doc.nodes.filter((node) => !ids.has(node.id));
        doc.edges = doc.edges.filter((edge) => !ids.has(edge.fromNode) && !ids.has(edge.toNode));
      }
      return { ok: true };
    },
    async clearFree(canvasId) {
      calls.push("clearFree");
      if (options.clearFree !== undefined) return options.clearFree(canvasId);
      const doc = docs.get(canvasId);
      if (doc === undefined) return { ok: false, error: "画布不在了" };
      delete doc.xuegen.free;
      return { ok: true };
    },
    async finish(input) {
      calls.push("finish");
      if (options.finish !== undefined) return options.finish(input);
      return { ok: true, record: "2026-12-14-01", undoable: true };
    },
    async unfinish(input) {
      calls.push("unfinish");
      if (options.unfinish !== undefined) return options.unfinish(input);
      return { ok: true };
    },
    async recordStatus(input) {
      calls.push("recordStatus");
      if (options.recordStatus !== undefined) return options.recordStatus(input);
      return { ok: true, exists: true, pending: false };
    },
    async background(input) {
      calls.push(`background:${input.action}`);
      if (options.background !== undefined) return options.background(input);
      return bgOk("written");
    },
    notify(message) {
      notifications.push(message);
    },
    now: () => "2026-12-14T10:00:00.000Z",
  };
  return { deps, docs, calls, notifications, patches };
}

beforeEach(() => {
  resetFinishStore();
});

describe("finish-store", () => {
  it("点学完了的顺序、连点只跑一次、答过没答过分得清", async () => {
    const key = "epp/D8";
    const write = deferred<Bg>();
    const finishInputs: Parameters<FinishDeps["finish"]>[0][] = [];
    const env = fakeEnv({
      docs: { a: docOf({ [key]: entryOf(key) }) },
      finish: async (input) => {
        finishInputs.push(input);
        return { ok: true, record: "2026-12-14-01", undoable: true };
      },
      background: async (input) => (input.action === "write" ? write.promise : bgOk("written")),
    });
    let stopCalls = 0;
    const stopTeaching = () => {
      stopCalls += 1;
      env.calls.push("stopTeaching");
    };
    const first = finishLesson("a", key, stopTeaching, env.deps);
    void finishLesson("a", key, stopTeaching, env.deps);
    await flush();
    expect(stopCalls).toBe(1);
    expect(env.calls).toEqual(["stopTeaching", "readDoc", "finish", "patchLesson", "background:write"]);
    expect(finishInputs).toEqual([{ slug: "epp", lesson: "D8", unanswered: true }]);
    expect(getFinishState("a", key)).toEqual({ phase: "writing", error: null });
    expect(env.docs.get("a")?.xuegen.lessons?.[key]?.finish).toEqual({
      record: "2026-12-14-01",
      at: "2026-12-14T10:00:00.000Z",
      undoable: true,
    });
    write.resolve(bgOk("written"));
    await first;
    expect(getFinishState("a", key)).toEqual({ phase: "written", error: null });

    const answeredKey = "epp/D9";
    const answeredInputs: Parameters<FinishDeps["finish"]>[0][] = [];
    const env2 = fakeEnv({
      docs: { b: docOf({ [answeredKey]: entryOf(answeredKey) }, [answeredNode(answeredKey)]) },
      finish: async (input) => {
        answeredInputs.push(input);
        return { ok: true, record: "2026-12-14-02", undoable: false };
      },
    });
    await finishLesson("b", answeredKey, () => undefined, env2.deps);
    expect(answeredInputs).toEqual([{ slug: "epp", lesson: "D9", unanswered: false }]);
    expect(getFinishState("b", answeredKey)).toEqual({ phase: "written", error: null });
  });

  it("finish 失败或读画布出错：回到 none、有提示、没写画布", async () => {
    const key = "epp/D8";
    const env = fakeEnv({
      docs: { a: docOf({ [key]: entryOf(key) }) },
      finish: async () => ({ ok: false, error: "这节课不在计划里" }),
    });
    await finishLesson("a", key, () => undefined, env.deps);
    expect(getFinishState("a", key)).toEqual({ phase: "none", error: null });
    expect(env.notifications).toEqual(["这节课不在计划里"]);
    expect(env.calls).not.toContain("patchLesson");
    expect(env.docs.get("a")?.xuegen.lessons?.[key]?.finish).toBeUndefined();

    const missing = fakeEnv();
    await finishLesson("a", key, () => undefined, missing.deps);
    expect(getFinishState("a", key)).toEqual({ phase: "none", error: null });
    expect(missing.notifications).toEqual(["画布不在了"]);
    expect(missing.calls).not.toContain("patchLesson");
    expect(missing.calls).not.toContain("background:write");
  });

  it("写失败留在 failed 并写 error，再试去掉 error，写成后 written", async () => {
    const key = "epp/D8";
    const retryWrite = deferred<Bg>();
    let writeCount = 0;
    const env = fakeEnv({
      docs: { a: docOf({ [key]: entryOf(key) }) },
      background: async (input) => {
        if (input.action !== "write") return bgOk("written");
        writeCount += 1;
        if (writeCount === 1) return { ok: false, error: "写不动" };
        return retryWrite.promise;
      },
    });
    await finishLesson("a", key, () => undefined, env.deps);
    expect(getFinishState("a", key)).toEqual({ phase: "failed", error: "写不动" });
    expect(env.docs.get("a")?.xuegen.lessons?.[key]?.finish?.error).toBe("写不动");

    const retry = retryFinish("a", key, env.deps);
    await flush();
    expect(getFinishState("a", key)).toEqual({ phase: "writing", error: null });
    expect(env.docs.get("a")?.xuegen.lessons?.[key]?.finish?.error).toBeUndefined();
    expect(env.docs.get("a")?.xuegen.lessons?.[key]?.finish?.record).toBe("2026-12-14-01");
    retryWrite.resolve(bgOk("written"));
    await retry;
    expect(getFinishState("a", key)).toEqual({ phase: "written", error: null });
    expect(env.docs.get("a")?.xuegen.lessons?.[key]?.finish).toEqual({
      record: "2026-12-14-01",
      at: "2026-12-14T10:00:00.000Z",
      undoable: true,
    });
    const before = writeCount;
    await retryFinish("a", key, env.deps);
    expect(writeCount).toBe(before);
  });

  it("写的时候撤销：先 stop 后 unfinish，原来 write 后到的失败不改状态也不写画布", async () => {
    const key = "epp/D8";
    const write = deferred<Bg>();
    const env = fakeEnv({
      docs: { a: docOf({ [key]: entryOf(key) }) },
      background: async (input) => (input.action === "write" ? write.promise : bgOk("idle")),
    });
    const finishing = finishLesson("a", key, () => undefined, env.deps);
    await flush();
    expect(getFinishState("a", key)).toEqual({ phase: "writing", error: null });
    await undoFinish("a", key, env.deps);
    expect(getFinishState("a", key)).toEqual({ phase: "none", error: null });
    expect(env.docs.get("a")?.xuegen.lessons?.[key]?.finish).toBeUndefined();
    const stopAt = env.calls.indexOf("background:stop");
    const unfinishAt = env.calls.indexOf("unfinish");
    expect(stopAt).toBeGreaterThan(-1);
    expect(unfinishAt).toBeGreaterThan(stopAt);
    const patchCount = env.calls.filter((call) => call === "patchLesson").length;
    write.resolve({ ok: false, error: "已停下" });
    await finishing;
    expect(getFinishState("a", key)).toEqual({ phase: "none", error: null });
    expect(env.docs.get("a")?.xuegen.lessons?.[key]?.finish).toBeUndefined();
    expect(env.calls.filter((call) => call === "patchLesson")).toHaveLength(patchCount);
    expect(env.notifications).toEqual([]);
  });

  it("撤销被拒：原来已写好、stop 时刚好写完都回到 written", async () => {
    const key = "epp/D8";
    const envA = fakeEnv({
      docs: { a: docOf({ [key]: entryOf(key) }) },
      background: async (input) => (input.action === "write" ? bgOk("written") : bgOk("idle")),
      unfinish: async () => ({ ok: false, error: "已经写好，不能撤销" }),
    });
    await finishLesson("a", key, () => undefined, envA.deps);
    await undoFinish("a", key, envA.deps);
    expect(getFinishState("a", key)).toEqual({ phase: "written", error: null });
    expect(envA.notifications).toEqual(["已经写好，不能撤销"]);
    expect(envA.docs.get("a")?.xuegen.lessons?.[key]?.finish?.record).toBe("2026-12-14-01");

    const write = deferred<Bg>();
    const envB = fakeEnv({
      docs: { b: docOf({ [key]: entryOf(key) }) },
      background: async (input) => (input.action === "write" ? write.promise : bgOk("written")),
      unfinish: async () => ({ ok: false, error: "刚写完，不能撤销" }),
    });
    const finishing = finishLesson("b", key, () => undefined, envB.deps);
    await flush();
    expect(getFinishState("b", key).phase).toBe("writing");
    await undoFinish("b", key, envB.deps);
    expect(getFinishState("b", key)).toEqual({ phase: "written", error: null });
    write.resolve({ ok: false, error: "已停下" });
    await finishing;
    expect(getFinishState("b", key)).toEqual({ phase: "written", error: null });
  });

  it("撤销被停在半路：failed 已停下，还能再试、再撤销", async () => {
    const key = "epp/D8";
    const write = deferred<Bg>();
    let writeCalls = 0;
    let unfinishCalls = 0;
    const env = fakeEnv({
      docs: { a: docOf({ [key]: entryOf(key) }) },
      background: async (input) => {
        if (input.action === "stop") return bgOk("idle");
        writeCalls += 1;
        if (writeCalls === 1) return write.promise;
        return bgOk("written");
      },
      unfinish: async () => {
        unfinishCalls += 1;
        if (unfinishCalls === 1) return { ok: false, error: "这次记录写了一半，先停下" };
        return { ok: true };
      },
    });
    const finishing = finishLesson("a", key, () => undefined, env.deps);
    await flush();
    await undoFinish("a", key, env.deps);
    expect(getFinishState("a", key)).toEqual({ phase: "failed", error: "已停下" });
    expect(env.docs.get("a")?.xuegen.lessons?.[key]?.finish?.error).toBe("已停下");
    expect(env.notifications).toEqual(["这次记录写了一半，先停下"]);
    write.resolve({ ok: false, error: "已停下" });
    await finishing;

    await retryFinish("a", key, env.deps);
    expect(getFinishState("a", key)).toEqual({ phase: "written", error: null });
    expect(env.docs.get("a")?.xuegen.lessons?.[key]?.finish?.error).toBeUndefined();

    await undoFinish("a", key, env.deps);
    expect(getFinishState("a", key)).toEqual({ phase: "none", error: null });
    expect(env.docs.get("a")?.xuegen.lessons?.[key]?.finish).toBeUndefined();
  });

  it("撤销被拒时提示用 unfinish 的原因，不用 stop 的", async () => {
    const key = "epp/D8";
    const env = fakeEnv({
      docs: { a: docOf({ [key]: entryOf(key) }) },
      background: async (input) => (input.action === "write" ? bgOk("written") : { ok: false, error: "停不下" }),
      unfinish: async () => ({ ok: false, error: "已经写好，不能撤销" }),
    });
    await finishLesson("a", key, () => undefined, env.deps);
    await undoFinish("a", key, env.deps);
    expect(env.notifications).toEqual(["已经写好，不能撤销"]);
  });

  it("checkFinish：没有 finish 或状态不是 none 就什么都不查", async () => {
    const key = "epp/D8";
    const env = fakeEnv({ docs: { a: docOf({ [key]: entryOf(key) }) } });
    await checkFinish("a", key, env.deps);
    expect(env.calls).toEqual(["readDoc"]);
    expect(getFinishState("a", key)).toEqual({ phase: "none", error: null });

    const env2 = fakeEnv({ docs: { a: docOf({}) } });
    await checkFinish("a", key, env2.deps);
    expect(env2.calls).not.toContain("recordStatus");

    const env3 = fakeEnv({ docs: { a: docOf({ [key]: entryOf(key) }) } });
    await finishLesson("a", key, () => undefined, env3.deps);
    env3.calls.length = 0;
    await checkFinish("a", key, env3.deps);
    expect(env3.calls).toEqual([]);
  });

  it("checkFinish：查不了下次再查、记录不在删 finish、不是待写标 written", async () => {
    const key = "epp/D8";
    const finish = { record: "2026-12-14-01", at: "2026-12-14T10:00:00.000Z", undoable: true };
    let statusCalls = 0;
    const env = fakeEnv({
      docs: { a: docOf({ [key]: entryOf(key, { finish }) }) },
      recordStatus: async () => {
        statusCalls += 1;
        if (statusCalls === 1) return { ok: false, error: "查不了" };
        return { ok: true, exists: false, pending: false };
      },
    });
    await checkFinish("a", key, env.deps);
    expect(getFinishState("a", key)).toEqual({ phase: "none", error: null });
    expect(env.docs.get("a")?.xuegen.lessons?.[key]?.finish).toEqual(finish);
    expect(statusCalls).toBe(1);
    await checkFinish("a", key, env.deps);
    expect(statusCalls).toBe(2);
    expect(env.docs.get("a")?.xuegen.lessons?.[key]?.finish).toBeUndefined();

    const envWritten = fakeEnv({
      docs: { b: docOf({ [key]: entryOf(key, { finish }) }) },
      recordStatus: async () => ({ ok: true, exists: true, pending: false }),
    });
    await checkFinish("b", key, envWritten.deps);
    expect(getFinishState("b", key)).toEqual({ phase: "written", error: null });
  });

  it("checkFinish：记录不在了，去掉 finish 也去掉收起来的卡", async () => {
    const key = "epp/D10";
    const finish = { record: "2026-12-14-01", at: "2026-12-14T10:00:00.000Z", undoable: true };
    const fold = buildFoldNode({
      id: "fold-1",
      lesson: key,
      topic: "课",
      open: false,
      at: "2026-12-14T10:00:00.000Z",
      x: 0,
      y: 0,
    });
    const env = fakeEnv({
      docs: { a: docOf({ [key]: entryOf(key, { finish }) }, [fold]) },
      recordStatus: async () => ({ ok: true, exists: false, pending: false }),
    });
    await checkFinish("a", key, env.deps);
    expect(env.docs.get("a")?.xuegen.lessons?.[key]?.finish).toBeUndefined();
    expect(env.docs.get("a")?.nodes.some((node) => isFoldNode(node))).toBe(false);
    expect(env.patches.at(-1)?.removeNodes).toEqual([fold.id]);
  });

  it("checkFinish：记录不在了，算进某一节的 free 和 learning 退回去", async () => {
    const key = "epp/D10";
    const free = { material: "m1", section: "s2", label: "§5.2 乙", at: "2026-12-14T09:00:00.000Z" };
    const previous = entryOf(key, {
      sections: [{ material: "m1", section: "s2", label: "§5.2 乙" }],
    });
    const fold = buildFoldNode({
      id: "fold-1",
      lesson: key,
      topic: "课",
      open: false,
      at: "2026-12-14T10:00:00.000Z",
      x: 0,
      y: 0,
    });
    const doc = docOf(
      {
        "epp/D8": entryOf("epp/D8"),
        [key]: entryOf(key, {
          finish: {
            record: "2026-12-14-01",
            at: "2026-12-14T10:00:00.000Z",
            undoable: true,
            from: free,
            assign: { learning: "epp/D8", previous, cards: [] },
          },
        }),
      },
      [fold],
    );
    doc.xuegen.learning = key;
    const env = fakeEnv({
      docs: { a: doc },
      recordStatus: async () => ({ ok: true, exists: false, pending: false }),
    });
    await checkFinish("a", key, env.deps);
    expect(env.calls).toContain("unassignSection");
    expect(env.docs.get("a")?.xuegen.free).toEqual(free);
    expect(env.docs.get("a")?.xuegen.learning).toBe("epp/D8");
    expect(env.docs.get("a")?.xuegen.lessons?.[key]).toEqual(previous);
    expect(env.docs.get("a")?.nodes.some((node) => isFoldNode(node))).toBe(false);
  });

  it("checkFinish：同时查两次只查一次", async () => {
    const key = "epp/D8";
    const finish = { record: "2026-12-14-01", at: "2026-12-14T10:00:00.000Z", undoable: true };
    const status = deferred<Status>();
    const env = fakeEnv({
      docs: { a: docOf({ [key]: entryOf(key, { finish }) }) },
      recordStatus: async () => status.promise,
    });
    const first = checkFinish("a", key, env.deps);
    const second = checkFinish("a", key, env.deps);
    expect(second).toBe(first);
    await flush();
    expect(env.calls.filter((call) => call === "recordStatus")).toHaveLength(1);
    status.resolve({ ok: true, exists: true, pending: false });
    await first;
    expect(getFinishState("a", key)).toEqual({ phase: "written", error: null });
  });

  it("checkFinish：待写且后台还在写就标 writing 并再发一次 write", async () => {
    const key = "epp/D8";
    const finish = { record: "2026-12-14-01", at: "2026-12-14T10:00:00.000Z", undoable: true };
    const write = deferred<Bg>();
    const env = fakeEnv({
      docs: { a: docOf({ [key]: entryOf(key, { finish }) }) },
      recordStatus: async () => ({ ok: true, exists: true, pending: true }),
      background: async (input) => (input.action === "status" ? bgOk("writing") : write.promise),
    });
    const checking = checkFinish("a", key, env.deps);
    await flush();
    expect(env.calls.filter((call) => call === "background:status")).toHaveLength(1);
    expect(env.calls.filter((call) => call === "background:write")).toHaveLength(1);
    expect(getFinishState("a", key)).toEqual({ phase: "writing", error: null });
    write.resolve(bgOk("written"));
    await checking;
    expect(getFinishState("a", key)).toEqual({ phase: "written", error: null });
    expect(env.calls.filter((call) => call === "background:write")).toHaveLength(1);
  });

  it("checkFinish：待写但后台没在写就标 failed，原因取 finish.error 或学根中途关掉了", async () => {
    const key = "epp/D8";
    const base = { record: "2026-12-14-01", at: "2026-12-14T10:00:00.000Z", undoable: true };
    const env1 = fakeEnv({
      docs: { a: docOf({ [key]: entryOf(key, { finish: { ...base, error: "上次写一半" } }) }) },
      recordStatus: async () => ({ ok: true, exists: true, pending: true }),
      background: async () => bgOk("idle"),
    });
    await checkFinish("a", key, env1.deps);
    expect(getFinishState("a", key)).toEqual({ phase: "failed", error: "上次写一半" });

    const env2 = fakeEnv({
      docs: { b: docOf({ [key]: entryOf(key, { finish: base }) }) },
      recordStatus: async () => ({ ok: true, exists: true, pending: true }),
      background: async () => ({ ok: false, error: "没接上" }),
    });
    await checkFinish("b", key, env2.deps);
    expect(getFinishState("b", key)).toEqual({ phase: "failed", error: "学根中途关掉了" });
  });

  it("两张画布、两节课互不影响", async () => {
    const k8 = "epp/D8";
    const k9 = "epp/D9";
    const d8 = deferred<Bg>();
    const d9 = deferred<Bg>();
    const db = deferred<Bg>();
    const env = fakeEnv({
      docs: {
        a: docOf({ [k8]: entryOf(k8), [k9]: entryOf(k9) }),
        b: docOf({ [k8]: entryOf(k8) }),
      },
      background: async (input) => {
        if (input.action !== "write") return bgOk("written");
        if (input.canvasId === "a" && input.key === k8) return d8.promise;
        if (input.canvasId === "a" && input.key === k9) return d9.promise;
        return db.promise;
      },
    });
    const p8 = finishLesson("a", k8, () => undefined, env.deps);
    const p9 = finishLesson("a", k9, () => undefined, env.deps);
    const pb = finishLesson("b", k8, () => undefined, env.deps);
    await flush();
    expect(getFinishState("a", k8).phase).toBe("writing");
    expect(getFinishState("a", k9).phase).toBe("writing");
    expect(getFinishState("b", k8).phase).toBe("writing");
    d8.resolve({ ok: false, error: "a8 写不动" });
    d9.resolve(bgOk("written"));
    db.resolve(bgOk("written"));
    await Promise.all([p8, p9, pb]);
    expect(getFinishState("a", k8)).toEqual({ phase: "failed", error: "a8 写不动" });
    expect(getFinishState("a", k9)).toEqual({ phase: "written", error: null });
    expect(getFinishState("b", k8)).toEqual({ phase: "written", error: null });
    expect(env.docs.get("a")?.xuegen.lessons?.[k8]?.finish?.error).toBe("a8 写不动");
    expect(env.docs.get("a")?.xuegen.lessons?.[k9]?.finish?.error).toBeUndefined();
    expect(env.docs.get("b")?.xuegen.lessons?.[k8]?.finish?.error).toBeUndefined();
    await undoFinish("a", k9, env.deps);
    expect(getFinishState("a", k9)).toEqual({ phase: "none", error: null });
    expect(getFinishState("a", k8)).toEqual({ phase: "failed", error: "a8 写不动" });
    expect(getFinishState("b", k8)).toEqual({ phase: "written", error: null });
    expect(env.docs.get("a")?.xuegen.lessons?.[k9]?.finish).toBeUndefined();
    expect(env.docs.get("a")?.xuegen.lessons?.[k8]?.finish?.error).toBe("a8 写不动");
    expect(env.docs.get("b")?.xuegen.lessons?.[k8]?.finish?.record).toBe("2026-12-14-01");
  });
  it("assignAndFinish：没讲完就带 left 和 partial，存下 from；都讲完了不带 left", async () => {
    const free = { material: "m1", section: "s2", label: "§5.2 乙", at: "2026-12-14T09:00:00.000Z" };
    const material = {
      id: "m1",
      type: "text" as const,
      x: 0,
      y: 0,
      width: 320,
      height: 200,
      text: "# Stars",
      xuegen: {
        kind: "material" as const,
        format: "pdf",
        title: "Stars",
        file: "raw/books/stars.md",
        shelf: "stars",
        pages: 100,
        status: "ready",
        sections: [
          { id: "s1", level: 2, title: "5.1 甲", from: 1, to: 20 },
          { id: "s2", level: 2, title: "5.2 乙", from: 21, to: 40 },
        ],
        teach: {
          s1: { status: "done", plan: [{ title: "甲" }], cards: ["c1"] },
        },
      },
    };
    const card = (id: string, section: string): CanvasDocNode => ({
      id,
      type: "text",
      x: 0,
      y: 0,
      width: 400,
      height: 80,
      xuegen: {
        kind: "card",
        card: { n: 1, total: 1, title: id, covers: [], paragraphs: ["正文"], terms: [] },
        source: { material: "m1", section, title: section },
        summary: "小结",
        at: "2026-12-01T00:00:00.000Z",
      },
    });
    const key = "epp/D10";
    const partialDoc = docOf(
      {
        [key]: entryOf(key, {
          sections: [
            { material: "m1", section: "s1", label: "§5.1" },
            { material: "m1", section: "s2", label: "§5.2" },
          ],
        }),
      },
      [material, card("c1", "s1"), card("c2", "s2")],
    );
    partialDoc.xuegen.learning = "epp/D9";
    partialDoc.xuegen.lessons!["epp/D9"] = entryOf("epp/D9");
    partialDoc.xuegen.free = free;
    const finishInputs: Parameters<FinishDeps["finish"]>[0][] = [];
    const env = fakeEnv({
      docs: { a: partialDoc },
      finish: async (input) => {
        finishInputs.push(input);
        return { ok: true, record: "2026-12-14-01", undoable: true };
      },
    });
    await assignAndFinish("a", "epp", "D10", () => undefined, env.deps);
    await flush();
    expect(finishInputs[0]).toEqual({
      slug: "epp",
      lesson: "D10",
      unanswered: true,
      left: "§5.2",
      partial: true,
    });
    expect(getFinishState("a", key)).toEqual({ phase: "written", error: null, partial: true });
    expect(env.patches[0]?.addNodes).toBeUndefined();
    expect(env.docs.get("a")?.nodes.some((node) => isFoldNode(node))).toBe(false);
    expect(env.docs.get("a")?.xuegen.lessons?.[key]?.finish).toEqual({
      record: "2026-12-14-01",
      at: "2026-12-14T10:00:00.000Z",
      undoable: true,
      from: free,
      partial: true,
      assign: {
        learning: "epp/D9",
        previous: entryOf(key, {
          sections: [
            { material: "m1", section: "s1", label: "§5.1" },
            { material: "m1", section: "s2", label: "§5.2" },
          ],
        }),
        cards: ["c2"],
      },
    });
    expect(env.docs.get("a")?.xuegen.free).toBeUndefined();
    expect(env.docs.get("a")?.nodes.find((node) => node.id === "c2")?.xuegen.lesson).toBe(key);

    const doneMaterial = {
      ...material,
      xuegen: {
        ...material.xuegen,
        teach: {
          s1: { status: "done", plan: [{ title: "甲" }], cards: ["c1"] },
          s2: { status: "done", plan: [{ title: "乙" }], cards: ["c2"] },
        },
      },
    };
    const doneDoc = docOf(
      {
        [key]: entryOf(key, {
          sections: [
            { material: "m1", section: "s1", label: "§5.1" },
            { material: "m1", section: "s2", label: "§5.2" },
          ],
        }),
      },
      [doneMaterial, card("c1", "s1"), card("c2", "s2")],
    );
    doneDoc.xuegen.learning = "epp/D9";
    doneDoc.xuegen.lessons!["epp/D9"] = entryOf("epp/D9");
    doneDoc.xuegen.free = free;
    const doneInputs: Parameters<FinishDeps["finish"]>[0][] = [];
    const doneEnv = fakeEnv({
      docs: { a: doneDoc },
      finish: async (input) => {
        doneInputs.push(input);
        return { ok: true, record: "2026-12-14-02", undoable: true };
      },
    });
    await assignAndFinish("a", "epp", "D10", () => undefined, doneEnv.deps);
    await flush();
    expect(doneInputs[0]).toEqual({ slug: "epp", lesson: "D10", unanswered: true });
    expect(doneEnv.docs.get("a")?.xuegen.lessons?.[key]?.finish).toEqual({
      record: "2026-12-14-02",
      at: "2026-12-14T10:00:00.000Z",
      undoable: true,
      from: free,
      assign: {
        learning: "epp/D9",
        previous: entryOf(key, {
          sections: [
            { material: "m1", section: "s1", label: "§5.1" },
            { material: "m1", section: "s2", label: "§5.2" },
          ],
        }),
        cards: ["c2"],
      },
    });
  });

  it("学完了：一次 patch 里写 finish 和 fold；没卡不建；撤销去掉 fold，别的节点不变", async () => {
    const key = "epp/D10";
    const card = (id: string, n: number): CanvasDocNode => ({
      id,
      type: "text",
      x: 100 * n,
      y: 200 * n,
      width: 640,
      height: 200,
      xuegen: {
        kind: "card",
        lesson: key,
        card: { n, total: 2, title: `卡 ${n}`, paragraphs: ["正文"] },
        source: { material: "m1", section: "s1", title: "节" },
        summary: "小结",
        at: "2026-12-01T00:00:00.000Z",
      },
    });
    const c1 = card("c1", 1);
    const c2 = card("c2", 2);
    const baseDoc = docOf(
      {
        [key]: entryOf(key, {
          topic: "强归纳",
          sections: [{ material: "m1", section: "s1", label: "§5.4" }],
        }),
      },
      [c1, c2],
    );
    const cardBefore = JSON.stringify(c1);
    const otherBefore = JSON.stringify(c2);
    const env = fakeEnv({ docs: { a: structuredClone(baseDoc) } });
    await finishLesson("a", key, () => undefined, env.deps);
    await flush();
    expect(env.patches).toHaveLength(1);
    expect(env.patches[0]?.lessons?.[key]?.finish).toEqual({
      record: "2026-12-14-01",
      at: "2026-12-14T10:00:00.000Z",
      undoable: true,
    });
    expect(env.patches[0]?.addNodes).toHaveLength(1);
    const fold = env.docs.get("a")?.nodes.find((node) => isFoldNode(node));
    expect(fold).toBeDefined();
    expect(fold).toMatchObject({
      type: "text",
      width: 480,
      height: 148,
      text: "D10 学的 · 强归纳",
      x: 100,
      y: 200 - 148 - 48,
      xuegen: { kind: "fold", lesson: key, open: false, at: "2026-12-14T10:00:00.000Z" },
    });
    expect(JSON.stringify(env.docs.get("a")?.nodes.find((node) => node.id === "c1"))).toBe(cardBefore);
    expect(JSON.stringify(env.docs.get("a")?.nodes.find((node) => node.id === "c2"))).toBe(otherBefore);

    await undoFinish("a", key, env.deps);
    expect(env.docs.get("a")?.nodes.find((node) => isFoldNode(node))).toBeUndefined();
    expect(env.docs.get("a")?.xuegen.lessons?.[key]?.finish).toBeUndefined();
    expect(JSON.stringify(env.docs.get("a")?.nodes.find((node) => node.id === "c1"))).toBe(cardBefore);
    expect(JSON.stringify(env.docs.get("a")?.nodes.find((node) => node.id === "c2"))).toBe(otherBefore);
    expect(env.patches.at(-1)?.removeNodes).toEqual([fold?.id]);
    expect(env.patches.at(-1)?.lessons?.[key]?.finish).toBeUndefined();
  });

  it("学完了：这一节一张卡都没有就不建 fold", async () => {
    const key = "epp/D10";
    const env = fakeEnv({
      docs: { a: docOf({ [key]: entryOf(key, { topic: "空课" }) }) },
    });
    await finishLesson("a", key, () => undefined, env.deps);
    await flush();
    expect(getFinishState("a", key)).toEqual({ phase: "written", error: null });
    expect(env.patches).toHaveLength(1);
    expect(env.patches[0]?.addNodes).toBeUndefined();
    expect(env.docs.get("a")?.nodes.some((node) => isFoldNode(node))).toBe(false);
  });

  it("assignAndFinish 的 course.finish 失败就退回点之前；撤销也回到点之前", async () => {
    const free = { material: "m1", section: "s2", label: "§5.2 乙", at: "2026-12-14T09:00:00.000Z" };
    const key = "epp/D10";
    const baseDoc = docOf(
      { "epp/D8": entryOf("epp/D8") },
      [{
        id: "c1",
        type: "text",
        x: 0,
        y: 0,
        width: 400,
        height: 80,
        xuegen: {
          kind: "card",
          card: { n: 1, total: 1, title: "c1", covers: [], paragraphs: ["正文"], terms: [] },
          source: { material: "m1", section: "s2", title: "s2" },
          summary: "小结",
          at: "2026-12-01T00:00:00.000Z",
        },
      }],
    );
    baseDoc.xuegen.learning = "epp/D8";
    baseDoc.xuegen.free = free;
    const before = JSON.stringify(baseDoc);

    const failing = fakeEnv({
      docs: { a: structuredClone(baseDoc) },
      finish: async () => ({ ok: false, error: "这门课不在计划里" }),
    });
    await assignAndFinish("a", "epp", "D10", () => undefined, failing.deps);
    await flush();
    expect(JSON.stringify(failing.docs.get("a"))).toBe(before);
    expect(failing.notifications).toEqual(["这门课不在计划里"]);
    expect(getFinishState("a", key)).toEqual({ phase: "none", error: null });
    expect(failing.calls).toContain("unassignSection");

    const env = fakeEnv({
      docs: { a: structuredClone(baseDoc) },
      finish: async () => ({ ok: true, record: "2026-12-14-01", undoable: true }),
    });
    await assignAndFinish("a", "epp", "D10", () => undefined, env.deps);
    await flush();
    expect(getFinishState("a", key)).toEqual({ phase: "written", error: null, partial: true });
    expect(env.docs.get("a")?.xuegen.lessons?.[key]?.finish?.from).toEqual(free);
    await undoFinish("a", key, env.deps);
    expect(JSON.stringify(env.docs.get("a"))).toBe(before);
    expect(env.calls).toContain("unfinish");
    expect(env.calls).toContain("unassignSection");
  });


  it("重开应用后撤销：assign 在画布上，清掉内存状态也能回到点之前", async () => {
    const free = { material: "m1", section: "s2", label: "§5.2 乙", at: "2026-12-14T09:00:00.000Z" };
    const key = "epp/D10";
    const baseDoc = docOf(
      { "epp/D8": entryOf("epp/D8") },
      [{
        id: "c1",
        type: "text",
        x: 0,
        y: 0,
        width: 400,
        height: 80,
        xuegen: {
          kind: "card",
          card: { n: 1, total: 1, title: "c1", covers: [], paragraphs: ["正文"], terms: [] },
          source: { material: "m1", section: "s2", title: "s2" },
          summary: "小结",
          at: "2026-12-01T00:00:00.000Z",
        },
      }],
    );
    baseDoc.xuegen.learning = "epp/D8";
    baseDoc.xuegen.free = free;
    const before = JSON.stringify(baseDoc);
    const env = fakeEnv({
      docs: { a: structuredClone(baseDoc) },
      finish: async () => ({ ok: true, record: "2026-12-14-01", undoable: true }),
    });
    await assignAndFinish("a", "epp", "D10", () => undefined, env.deps);
    await flush();
    expect(env.docs.get("a")?.xuegen.lessons?.[key]?.finish?.assign).toEqual({
      learning: "epp/D8",
      previous: null,
      cards: ["c1"],
    });
    resetFinishStore();
    await checkFinish("a", key, env.deps);
    expect(getFinishState("a", key)).toEqual({ phase: "written", error: null });
    await undoFinish("a", key, env.deps);
    expect(JSON.stringify(env.docs.get("a"))).toBe(before);
    expect(getFinishState("a", key)).toEqual({ phase: "none", error: null });
  });

  it("有 from 没有 assign 时撤销只去掉 finish，别的不动", async () => {
    const key = "epp/D8";
    const free = { material: "m1", section: "s2", label: "§5.2 乙", at: "2026-12-14T09:00:00.000Z" };
    const doc = docOf({
      [key]: entryOf(key, {
        finish: {
          record: "2026-12-14-01",
          at: "2026-12-14T10:00:00.000Z",
          undoable: true,
          from: free,
        },
      }),
    });
    doc.xuegen.learning = key;
    const env = fakeEnv({ docs: { a: doc } });
    await checkFinish("a", key, env.deps);
    expect(getFinishState("a", key)).toEqual({ phase: "written", error: null });
    await undoFinish("a", key, env.deps);
    expect(env.calls).not.toContain("unassignSection");
    expect(env.docs.get("a")?.xuegen.learning).toBe(key);
    expect(env.docs.get("a")?.xuegen.lessons?.[key]).toEqual(entryOf(key));
    expect(env.docs.get("a")?.xuegen.free).toBeUndefined();
  });

  it("skipFree：只清掉 free，别的不动，也不调库", async () => {
    const key = "epp/D8";
    const doc = docOf({ [key]: entryOf(key) });
    doc.xuegen.learning = key;
    doc.xuegen.free = { material: "m1", section: "s2", label: "§5.2 乙", at: "2026-12-01T00:00:00.000Z" };
    const env = fakeEnv({ docs: { a: doc } });
    await skipFree("a", env.deps);
    expect(env.docs.get("a")?.xuegen.free).toBeUndefined();
    expect(env.docs.get("a")?.xuegen.learning).toBe(key);
    expect(env.docs.get("a")?.xuegen.lessons?.[key]).toEqual(entryOf(key));
    expect(env.calls).toEqual(["clearFree"]);
  });
});
