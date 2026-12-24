import { beforeEach, describe, expect, it, vi } from "vitest";
import { emptyCanvasDoc, emptyRest, type CanvasDoc, type CanvasDocNode } from "@shared/canvas-doc.js";
import type { CanvasFindRequest } from "@shared/canvas-find.js";

const clientMock = vi.hoisted(() => ({
  send: vi.fn(),
  listeners: [] as ((event: unknown) => void)[],
}));

vi.mock("../client.js", () => ({
  send: clientMock.send,
  subscribe: (listener: (event: unknown) => void) => {
    clientMock.listeners.push(listener);
    return () => {
      const index = clientMock.listeners.indexOf(listener);
      if (index >= 0) clientMock.listeners.splice(index, 1);
    };
  },
}));

import {
  ackFindSettle,
  beginFindAdd,
  dismissFind,
  failFindAdd,
  finishFindAdd,
  getFindEntries,
  getFindEntry,
  moreFind,
  moveFind,
  resetFindStore,
  setFindHeight,
  setFindRequestView,
  retryFind,
  startFind,
  stopFind,
  switchFind,
} from "./find-store.js";

const NOW = "2026-12-22T09:00:00.000Z";
const A1 = "https://example.com/a1";
const P1 = "https://example.com/p1";

function node(id: string, over: Partial<CanvasDocNode> = {}): CanvasDocNode {
  return {
    id,
    type: "text",
    x: 0,
    y: 0,
    width: 480,
    height: 200,
    text: `## ${id}`,
    xuegen: {
      kind: "card",
      card: { n: 1, total: 1, title: `标题 ${id}`, paragraphs: ["正文"], terms: [] },
      summary: "小结",
      source: { material: "m1", section: "s1", title: "第一节" },
      at: NOW,
    },
    ...over,
  };
}

function docOf(nodes: CanvasDocNode[] = [node("c1")]): CanvasDoc {
  const doc = emptyCanvasDoc({ title: "画布", subject: null, now: NOW });
  return { ...doc, nodes, edges: [], rest: emptyRest() };
}

function requests(): CanvasFindRequest[] {
  return clientMock.send.mock.calls
    .map((call) => call[0] as CanvasFindRequest)
    .filter((message) => message?.type === "canvas-find");
}

function reply(requestId: string, payload: Record<string, unknown>): void {
  for (const listener of [...clientMock.listeners]) {
    listener({ type: "canvas-find-reply", requestId, ...payload });
  }
}

function replyOk(requestId: string, items: unknown[] = [], over: Record<string, unknown> = {}): void {
  reply(requestId, {
    ok: true,
    direction: "article",
    note: "先看这几篇",
    items,
    ...over,
  });
}

function item(id: string, over: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    id,
    kind: "article",
    title: `文章 ${id}`,
    why: "讲得清楚",
    url: `https://example.com/${id}`,
    canAdd: true,
    ...over,
  };
}

beforeEach(() => {
  resetFindStore();
  clientMock.send.mockReset();
  clientMock.listeners.length = 0;
});

describe("find-store", () => {
  it("starts a find to the right of the card, sends the request, and stores it only in the store", () => {
    const key = startFind({ canvasId: "a", doc: docOf(), nodeId: "c1", text: "", prefer: "auto" });
    expect(key).toBeTruthy();
    expect(requests()).toHaveLength(1);
    expect(requests()[0]).toMatchObject({
      type: "canvas-find",
      canvasId: "a",
      nodeId: "c1",
      text: "",
      prefer: "auto",
      exclude: [],
    });
    const entry = getFindEntry(key!);
    expect(entry).toMatchObject({
      canvasId: "a",
      nodeId: "c1",
      sourceTitle: "标题 c1",
      status: "pending",
      x: 504,
      y: 0,
      width: 360,
    });
  });

  it("keeps the same small card for the same card and does not search again", () => {
    const first = startFind({ canvasId: "a", doc: docOf(), nodeId: "c1", text: "", prefer: "auto" });
    const second = startFind({ canvasId: "a", doc: docOf(), nodeId: "c1", text: "", prefer: "auto" });
    expect(second).toBe(first);
    expect(requests()).toHaveLength(1);
    expect(getFindEntries()).toHaveLength(1);
  });

  it("uses one small card per canvas and card, replaces in place and keeps add records", () => {
    const first = startFind({ canvasId: "a", doc: docOf(), nodeId: "c1", text: "好懂的", prefer: "auto" })!;
    replyOk(requests()[0]!.requestId, [item("a1")]);
    expect(beginFindAdd(first, A1)).toBe(true);
    finishFindAdd(first, A1, "m1");
    moveFind(first, 120, 40);
    const same = startFind({ canvasId: "a", doc: docOf(), nodeId: "c1", text: "好懂的", prefer: "auto" });
    expect(same).toBe(first);
    expect(requests()).toHaveLength(1);
    expect(getFindEntry(first)).toMatchObject({
      status: "ok",
      items: [expect.objectContaining({ id: "a1" })],
      x: 120,
      y: 40,
    });
    const changed = startFind({ canvasId: "a", doc: docOf(), nodeId: "c1", text: "换成论文", prefer: "auto" });
    expect(changed).toBe(first);
    expect(requests()).toHaveLength(2);
    expect(getFindEntry(first)).toMatchObject({
      text: "换成论文",
      status: "pending",
      x: 120,
      y: 40,
      addStates: { [A1]: { status: "added", nodeId: "m1" } },
    });
    expect(getFindEntry(first)?.items).toEqual([]);
    replyOk(requests()[1]!.requestId, [item("p1", { kind: "paper", url: P1 })], { direction: "paper" });
    expect(getFindEntry(first)).toMatchObject({
      text: "换成论文",
      direction: "paper",
      items: [expect.objectContaining({ id: "p1" })],
      addStates: { [A1]: { status: "added", nodeId: "m1" } },
    });
    expect(getFindEntries()).toHaveLength(1);
  });

  it("toolbar find on a card with an existing small card only reveals it and keeps its search", () => {
    const key = startFind({ canvasId: "a", doc: docOf(), nodeId: "c1", text: "好懂的", prefer: "auto" })!;
    replyOk(requests()[0]!.requestId, [item("a1")]);
    const again = startFind({ canvasId: "a", doc: docOf(), nodeId: "c1", text: "", prefer: "auto" });
    expect(again).toBe(key);
    expect(requests()).toHaveLength(1);
    expect(getFindEntry(key)).toMatchObject({
      text: "好懂的",
      status: "ok",
      items: [expect.objectContaining({ id: "a1" })],
    });
  });

  it("shares one small card for the whole canvas when there is no card", () => {
    const first = startFind({ canvasId: "a", doc: docOf(), nodeId: null, text: "第一句", prefer: "auto" })!;
    const second = startFind({ canvasId: "a", doc: docOf(), nodeId: null, text: "第二句", prefer: "auto" })!;
    expect(second).toBe(first);
    expect(requests()).toHaveLength(2);
    expect(getFindEntry(first)?.text).toBe("第二句");
    const otherCanvas = startFind({ canvasId: "b", doc: docOf(), nodeId: null, text: "第一句", prefer: "auto" })!;
    expect(otherCanvas).not.toBe(first);
  });

  it("drops the old reply when the sentence changes while searching", () => {
    const key = startFind({ canvasId: "a", doc: docOf(), nodeId: "c1", text: "第一句", prefer: "auto" })!;
    const oldId = requests()[0]!.requestId;
    const samePending = startFind({ canvasId: "a", doc: docOf(), nodeId: "c1", text: "第一句", prefer: "auto" });
    expect(samePending).toBe(key);
    expect(requests()).toHaveLength(1);
    startFind({ canvasId: "a", doc: docOf(), nodeId: "c1", text: "第二句", prefer: "auto" });
    expect(requests()).toHaveLength(2);
    const newId = requests()[1]!.requestId;
    replyOk(oldId, [item("old")]);
    expect(getFindEntry(key)).toMatchObject({ text: "第二句", status: "pending" });
    expect(getFindEntry(key)?.items).toEqual([]);
    replyOk(newId, [item("new")]);
    expect(getFindEntry(key)).toMatchObject({
      text: "第二句",
      status: "ok",
      items: [expect.objectContaining({ id: "new" })],
    });
  });

  it("stores results and clears pending; stop removes the card and late replies are dropped", () => {
    const key = startFind({ canvasId: "a", doc: docOf(), nodeId: "c1", text: "", prefer: "auto" })!;
    const requestId = requests()[0]!.requestId;
    replyOk(requestId, [item("a1")], { direction: "paper", note: "论文也行" });
    expect(getFindEntry(key)).toMatchObject({
      status: "ok",
      direction: "paper",
      note: "论文也行",
      items: [expect.objectContaining({ id: "a1" })],
    });

    const second = startFind({ canvasId: "a", doc: docOf(), nodeId: "c2", text: "", prefer: "auto" })!;
    const secondRequest = requests()[1]!.requestId;
    stopFind(second);
    expect(getFindEntry(second)).toBeUndefined();
    replyOk(secondRequest, [item("late")]);
    expect(getFindEntry(second)).toBeUndefined();
    expect(getFindEntries()).toHaveLength(1);
  });

  it("moreFind sends the exclude list, appends results, and stops at 9", () => {
    const key = startFind({ canvasId: "a", doc: docOf(), nodeId: "c1", text: "", prefer: "auto" })!;
    replyOk(requests()[0]!.requestId, [
      item("a1"),
      item("a2", { url: "https://example.com/a2", canAdd: false }),
      item("a3", { url: "https://example.com/a3" }),
    ]);
    moreFind(key);
    expect(requests()).toHaveLength(2);
    expect(requests()[1]).toMatchObject({
      text: "",
      prefer: "article",
      exclude: ["a1", "https://example.com/a1", "a2", "https://example.com/a2", "a3", "https://example.com/a3"],
    });
    replyOk(requests()[1]!.requestId, [item("a4"), item("a5"), item("a6")]);
    expect(getFindEntry(key)?.items.map((entry) => entry.id)).toEqual(["a1", "a2", "a3", "a4", "a5", "a6"]);
    moreFind(key);
    replyOk(requests()[2]!.requestId, [item("a7"), item("a8"), item("a9"), item("a10")]);
    expect(getFindEntry(key)?.items).toHaveLength(9);
    moreFind(key);
    expect(requests()).toHaveLength(3);
  });

  it("switchFind asks for the other direction and replaces old results", () => {
    const key = startFind({ canvasId: "a", doc: docOf(), nodeId: "c1", text: "", prefer: "auto" })!;
    replyOk(requests()[0]!.requestId, [item("a1")], { direction: "article" });
    switchFind(key);
    expect(requests()[1]).toMatchObject({ prefer: "paper", exclude: [] });
    replyOk(requests()[1]!.requestId, [item("p1", { kind: "paper", url: "https://example.com/p1" })], {
      direction: "paper",
    });
    expect(getFindEntry(key)).toMatchObject({
      direction: "paper",
      items: [expect.objectContaining({ id: "p1" })],
    });
    switchFind(key);
    expect(requests()[2]).toMatchObject({ prefer: "article", exclude: [] });
  });

  it("records no-key, not-ready and failed, and retries the same request", () => {
    const key = startFind({ canvasId: "a", doc: docOf(), nodeId: "c1", text: "", prefer: "auto" })!;
    reply(requests()[0]!.requestId, { ok: false, code: "no-key", error: "没有密钥" });
    expect(getFindEntry(key)).toMatchObject({ status: "no-key" });
    const second = startFind({ canvasId: "a", doc: docOf(), nodeId: "c2", text: "", prefer: "auto" })!;
    reply(requests()[1]!.requestId, { ok: false, code: "not-ready", error: "还没接上" });
    expect(getFindEntry(second)).toMatchObject({ status: "not-ready" });
    const third = startFind({ canvasId: "a", doc: docOf(), nodeId: "c3", text: "", prefer: "auto" })!;
    reply(requests()[2]!.requestId, { ok: false, code: "failed", error: "搜索坏了" });
    expect(getFindEntry(third)).toMatchObject({ status: "failed", error: "搜索坏了" });
    retryFind(third);
    expect(requests()).toHaveLength(4);
    expect(requests()[3]).toMatchObject({ canvasId: "a", nodeId: "c3", text: "", prefer: "auto", exclude: [] });
  });

  it("moves only in the store and tracks add outcomes", () => {
    const key = startFind({ canvasId: "a", doc: docOf(), nodeId: "c1", text: "", prefer: "auto" })!;
    replyOk(requests()[0]!.requestId, [item("a1")]);
    moveFind(key, 120, 40);
    expect(getFindEntry(key)).toMatchObject({ x: 120, y: 40 });
    expect(requests()).toHaveLength(1);
    expect(beginFindAdd(key, A1)).toBe(true);
    expect(beginFindAdd(key, A1)).toBe(false);
    expect(getFindEntry(key)?.addStates[A1]).toEqual({ status: "adding" });
    failFindAdd(key, A1, "要付费");
    expect(getFindEntry(key)?.addStates[A1]).toEqual({ status: "failed", error: "要付费" });
    expect(beginFindAdd(key, A1)).toBe(true);
    finishFindAdd(key, A1, "m2");
    expect(getFindEntry(key)?.addStates[A1]).toEqual({ status: "added", nodeId: "m2" });
    expect(beginFindAdd(key, A1)).toBe(false);
    expect(beginFindAdd(key, A1, true)).toBe(true);
    dismissFind(key);
    expect(getFindEntry(key)).toBeUndefined();
  });
  it("keeps add records by url across switch and more, including late finishes", () => {
    const view = { x: 0, y: 0, scale: 1 };
    const key = startFind({ canvasId: "a", doc: docOf(), nodeId: "c1", text: "", prefer: "auto", view })!;
    replyOk(requests()[0]!.requestId, [item("a1")]);
    expect(beginFindAdd(key, A1)).toBe(true);
    switchFind(key, { x: 10, y: 20, scale: 1 });
    expect(getFindEntry(key)?.requestView).toEqual({ x: 10, y: 20, scale: 1 });
    replyOk(requests()[1]!.requestId, [item("p1", { kind: "paper", url: P1 })], { direction: "paper" });
    expect(getFindEntry(key)?.addStates[A1]).toEqual({ status: "adding" });
    finishFindAdd(key, A1, "m1");
    expect(getFindEntry(key)?.addStates[A1]).toEqual({ status: "added", nodeId: "m1" });
    moreFind(key, { x: 30, y: 40, scale: 1 });
    expect(getFindEntry(key)?.requestView).toEqual({ x: 30, y: 40, scale: 1 });
    replyOk(requests()[2]!.requestId, [item("p2", { kind: "paper", url: "https://example.com/p2" })], {
      direction: "paper",
    });
    expect(getFindEntry(key)?.addStates[A1]).toEqual({ status: "added", nodeId: "m1" });
    switchFind(key, view);
    replyOk(requests()[3]!.requestId, [item("a1")], { direction: "article" });
    expect(getFindEntry(key)?.items.map((entry) => entry.id)).toEqual(["a1"]);
    expect(getFindEntry(key)?.addStates[A1]).toEqual({ status: "added", nodeId: "m1" });
  });

  it("starts adding right when results arrive and does not lose adding on the next reply", () => {
    const key = startFind({ canvasId: "a", doc: docOf(), nodeId: "c1", text: "", prefer: "auto" })!;
    replyOk(requests()[0]!.requestId, [item("a1")], { direction: "article" });
    switchFind(key);
    replyOk(requests()[1]!.requestId, [item("p1", { kind: "paper", url: P1 })], { direction: "paper" });
    expect(beginFindAdd(key, P1)).toBe(true);
    expect(getFindEntry(key)?.addStates[P1]).toEqual({ status: "adding" });
    finishFindAdd(key, P1, "m9");
    expect(getFindEntry(key)?.addStates[P1]).toEqual({ status: "added", nodeId: "m9" });
    moreFind(key);
    replyOk(requests()[2]!.requestId, [item("p2", { kind: "paper", url: "https://example.com/p2" })], {
      direction: "paper",
    });
    expect(getFindEntry(key)?.addStates[P1]).toEqual({ status: "added", nodeId: "m9" });
  });

  it("tracks measured height, settle sequence and request views", () => {
    const view = { x: 0, y: 0, scale: 1 };
    const key = startFind({ canvasId: "a", doc: docOf(), nodeId: "c1", text: "", prefer: "auto", view })!;
    expect(getFindEntry(key)).toMatchObject({ height: 0, requestView: view, settleSeq: 1, ackedSeq: 0 });
    replyOk(requests()[0]!.requestId, [item("a1")]);
    expect(getFindEntry(key)?.settleSeq).toBe(2);
    setFindHeight(key, 321.6);
    expect(getFindEntry(key)?.height).toBe(322);
    ackFindSettle(key, 2);
    expect(getFindEntry(key)?.ackedSeq).toBe(2);
    setFindRequestView(key, { x: 5, y: 6, scale: 1 });
    expect(getFindEntry(key)?.requestView).toEqual({ x: 5, y: 6, scale: 1 });
  });

});
