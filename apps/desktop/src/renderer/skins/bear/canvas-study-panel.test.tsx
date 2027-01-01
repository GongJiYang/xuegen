import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import {
  applyCanvasPatch,
  emptyCanvasDoc,
  emptyRest,
  type CanvasDoc,
  type CanvasDocNode,
  type CanvasLessonEntry,
  type CanvasListItem,
  type CanvasPatch,
} from "@shared/canvas-doc.js";
import { LESSON_TARGET } from "@shared/canvas-teach.js";
import { canvasStudyStrings } from "../../core/canvas/study-strings.js";
import {
  CANVAS_STUDY_HIDDEN_KEY,
  readCanvasStudyHidden,
  writeCanvasStudyHidden,
} from "../../core/canvas/study-store.js";
import { resetGradeStore } from "../../core/canvas/grade-store.js";
import { resetTeachStore } from "../../core/canvas/teach-store.js";
import { resetAskStore } from "../../core/canvas/ask-store.js";
import { resetLinkStore } from "../../core/canvas/link-store.js";
import { resetFindStore } from "../../core/canvas/find-store.js";
import { resetReviewStore } from "../../core/canvas/review-store.js";
import { PIN_HIDDEN_KEY } from "./pin-rail.js";
import { CanvasStudyPanel } from "./canvas-study-panel.js";
import { StudySlotContext } from "./study-slot.js";
import { CanvasPage, type CanvasPageProps } from "./canvas-page.js";
import { LearningProvider } from "../../core/settings/learning-context.js";

const NOW = "2026-12-29T09:00:00.000Z";
const KEY = "math/D9";

const clientMock = vi.hoisted(() => ({
  data: vi.fn(),
  send: vi.fn(),
  listeners: [] as ((event: unknown) => void)[],
}));

vi.mock("../../core/client.js", () => ({
  data: clientMock.data,
  pathForFile: vi.fn(),
  send: clientMock.send,
  subscribe: (listener: (event: unknown) => void) => {
    clientMock.listeners.push(listener);
    return () => {
      const index = clientMock.listeners.indexOf(listener);
      if (index >= 0) clientMock.listeners.splice(index, 1);
    };
  },
}));

interface CardOptions {
  n?: number;
  title?: string;
  terms?: string[];
  check?: string;
  tries?: unknown[];
  x?: number;
  y?: number;
  lesson?: string | undefined;
}

function cardNode(id: string, over: CardOptions = {}): CanvasDocNode {
  const lesson = over.lesson === undefined ? KEY : over.lesson;
  const card: Record<string, unknown> = {
    n: over.n ?? 1,
    total: 3,
    title: over.title ?? `卡${id}`,
    covers: [],
    paragraphs: ["正文"],
    terms: over.terms ?? [],
  };
  if (over.check !== undefined) card.check = over.check;
  return {
    id,
    type: "text",
    x: over.x ?? 0,
    y: over.y ?? 0,
    width: 480,
    height: 90,
    text: `## ${over.title ?? `卡${id}`}`,
    xuegen: {
      kind: "card",
      card,
      summary: "小结",
      source: { material: LESSON_TARGET, section: lesson, title: "主题" },
      at: NOW,
      ...(lesson === "" ? {} : { lesson }),
      ...(over.tries === undefined ? {} : { tries: over.tries }),
    },
  };
}

function lessonEntry(planTitles: string[], topic = "这节课的主题"): CanvasLessonEntry {
  return {
    course: "math",
    lesson: "D9",
    topic,
    sections: [],
    missing: [],
    at: NOW,
    teach: {
      status: "teaching",
      plan: planTitles.map((title) => ({ title })),
      cards: [],
    },
  };
}

function docOf(
  nodes: CanvasDocNode[],
  over: {
    learning?: string | null;
    lessons?: Record<string, CanvasLessonEntry>;
    home?: boolean;
    subject?: string | null;
    plugins?: Record<string, boolean>;
  } = {},
): CanvasDoc {
  const doc = emptyCanvasDoc({
    title: "画布",
    subject: over.subject === undefined ? "math" : over.subject,
    now: NOW,
  });
  return {
    ...doc,
    nodes,
    edges: [],
    rest: emptyRest(),
    xuegen: {
      ...doc.xuegen,
      ...(over.home === false ? {} : { home: true as const }),
      ...(over.learning === null ? {} : { learning: over.learning ?? KEY }),
      lessons: over.lessons ?? { [KEY]: lessonEntry(["第一张", "第二张", "第三张"]) },
      ...(over.plugins === undefined ? {} : { plugins: over.plugins }),
    },
  };
}

function makeSlot(): HTMLDivElement {
  const slot = document.createElement("div");
  slot.className = "bear-study-slot";
  document.body.appendChild(slot);
  return slot;
}

function renderPanel(doc: CanvasDoc, onGoToCard = vi.fn(), lessonKey = KEY) {
  const slot = makeSlot();
  const view = render(
    <StudySlotContext.Provider value={slot}>
      <CanvasStudyPanel canvasId="a" doc={doc} lessonKey={lessonKey} onGoToCard={onGoToCard} />
    </StudySlotContext.Provider>,
  );
  return { slot, onGoToCard, ...view };
}

function stubMatchMedia(narrow: boolean): void {
  window.matchMedia = vi.fn().mockImplementation((query: string) => ({
    matches: narrow,
    media: query,
    onchange: null,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    addListener: vi.fn(),
    removeListener: vi.fn(),
    dispatchEvent: vi.fn(),
  })) as unknown as typeof window.matchMedia;
}

let docs: Map<string, CanvasDoc>;

beforeEach(() => {
  docs = new Map();
  window.localStorage.clear();
  clientMock.data.mockReset();
  clientMock.send.mockReset();
  clientMock.listeners.length = 0;
  resetTeachStore();
  resetAskStore();
  resetLinkStore();
  resetFindStore();
  resetGradeStore();
  resetReviewStore();
  clientMock.data.mockImplementation((request: Record<string, unknown>) => {
    const kind = request.kind as string;
    if (kind === "canvas.read") {
      const doc = docs.get(request.id as string);
      if (doc === undefined) return Promise.resolve({ ok: false, code: "invalid-request", error: "找不到画布。" });
      return Promise.resolve({ ok: true, data: doc });
    }
    if (kind === "canvas.patch") {
      const id = request.id as string;
      const current = docs.get(id);
      if (current === undefined) return Promise.resolve({ ok: false, code: "invalid-request", error: "找不到画布。" });
      const result = applyCanvasPatch(current, request.patch as CanvasPatch, NOW);
      if (!result.ok) return Promise.resolve({ ok: false, code: "invalid-request", error: result.reason });
      docs.set(id, result.doc);
      return Promise.resolve({ ok: true, data: { doc: result.doc, changed: result.changed } });
    }
    if (kind === "subject.outline") {
      return Promise.resolve({
        ok: true,
        data: { subject: { id: "math", title: "离散数学" }, courses: [], concepts: [] },
      });
    }
    if (kind === "course.today") return Promise.resolve({ ok: true, data: [] });
    return Promise.resolve({ ok: false, code: "unknown", error: `no handler ${kind}` });
  });
  vi.spyOn(HTMLElement.prototype, "offsetWidth", "get").mockReturnValue(340);
  vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockReturnValue(80);
  vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(800);
  vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(600);
});

afterEach(() => {
  cleanup();
  document.body.innerHTML = "";
  window.localStorage.clear();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("CanvasStudyPanel", () => {
  it("starts collapsed, opens on 这节课, remembers open state, and leaves the session panel alone", async () => {
    const doc = docOf([cardNode("c1", { terms: ["归纳"], check: "第一题" })]);
    const first = renderPanel(doc);
    expect(first.slot.querySelector(".bear-study")).toBeNull();
    const show = first.slot.querySelector<HTMLButtonElement>(".bear-study-show");
    expect(show?.textContent).toBe("学习栏");
    expect(window.localStorage.getItem(PIN_HIDDEN_KEY)).toBeNull();
    await userEvent.click(show!);
    expect(first.slot.querySelector(".bear-study")).not.toBeNull();
    expect(screen.getByRole("tab", { name: "这节课" }).getAttribute("aria-selected")).toBe("true");
    expect(window.localStorage.getItem(CANVAS_STUDY_HIDDEN_KEY)).toBe("0");
    expect(window.localStorage.getItem(PIN_HIDDEN_KEY)).toBeNull();
    first.unmount();
    document.body.innerHTML = "";
    const reopenedSlot = makeSlot();
    const reopened = render(
      <StudySlotContext.Provider value={reopenedSlot}>
        <CanvasStudyPanel canvasId="a" doc={doc} lessonKey={KEY} onGoToCard={vi.fn()} />
      </StudySlotContext.Provider>,
    );
    expect(reopenedSlot.querySelector(".bear-study")).not.toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "收起" }));
    expect(window.localStorage.getItem(CANVAS_STUDY_HIDDEN_KEY)).toBe("1");
    reopened.unmount();
    document.body.innerHTML = "";
    const slot = makeSlot();
    render(
      <StudySlotContext.Provider value={slot}>
        <CanvasStudyPanel canvasId="a" doc={doc} lessonKey={KEY} onGoToCard={vi.fn()} />
      </StudySlotContext.Provider>,
    );
    expect(slot.querySelector(".bear-study")).toBeNull();
    expect(window.localStorage.getItem(PIN_HIDDEN_KEY)).toBeNull();
    writeCanvasStudyHidden(false);
    window.localStorage.setItem(PIN_HIDDEN_KEY, "1");
    const other = renderPanel(doc);
    expect(other.slot.querySelector(".bear-study")).not.toBeNull();
    expect(window.localStorage.getItem(PIN_HIDDEN_KEY)).toBe("1");
    expect(readCanvasStudyHidden()).toBe(false);
  });

  it("shows terms, lesson rows and check rows with empty copy, and clicks the three kinds of rows", async () => {
    const doc = docOf(
      [
        cardNode("c1", { n: 1, title: "一", terms: ["甲"], x: 0 }),
        cardNode("c2", { n: 2, title: "二", terms: ["乙"], check: "想一想题\n第二行", x: 1000, tries: [{ answer: "答", verdict: "right", text: "对", at: NOW }] }),
        cardNode("c3", { n: 3, title: "三", terms: ["丙"], check: "另一题", x: 2000, tries: [{ answer: "答", verdict: "wrong", text: "不对", at: NOW }] }),
      ],
      { lessons: { [KEY]: lessonEntry(["第一张", "第二张", "第三张", "没讲的第四张"]) } },
    );
    writeCanvasStudyHidden(false);
    const { slot, onGoToCard } = renderPanel(doc);
    expect(screen.getByRole("tab", { name: "检查理解 2 / 2" })).toBeTruthy();
    await userEvent.click(screen.getByRole("tab", { name: "术语" }));
    const termRows = [...slot.querySelectorAll<HTMLButtonElement>(".bear-cstudy-term")];
    expect(termRows.map((row) => row.textContent)).toEqual(["甲", "乙", "丙"]);
    await userEvent.click(termRows[1]!);
    expect(onGoToCard).toHaveBeenLastCalledWith("c2");

    await userEvent.click(screen.getByRole("tab", { name: "这节课" }));
    const planRows = [...slot.querySelectorAll<HTMLButtonElement>(".bear-cstudy-item")];
    expect(planRows).toHaveLength(4);
    expect(planRows[0]!.disabled).toBe(false);
    expect(planRows[1]!.disabled).toBe(false);
    expect(planRows[3]!.disabled).toBe(true);
    await userEvent.click(planRows[0]!);
    expect(onGoToCard).toHaveBeenLastCalledWith("c1");
    const before = onGoToCard.mock.calls.length;
    fireEvent.click(planRows[3]!);
    expect(onGoToCard).toHaveBeenCalledTimes(before);

    await userEvent.click(screen.getByRole("tab", { name: "检查理解 2 / 2" }));
    expect(slot.textContent).toContain("想一想题");
    expect(slot.textContent).not.toContain("第二行");
    expect(slot.textContent).toContain(canvasStudyStrings.status.right);
    expect(slot.textContent).toContain(canvasStudyStrings.status.retry);
    const checks = [...slot.querySelectorAll<HTMLButtonElement>(".bear-cstudy-check")];
    await userEvent.click(checks[0]!);
    expect(onGoToCard).toHaveBeenLastCalledWith("c2", true);
  });

  it("shows the empty copy before any card exists and keeps the tab after closing reset to 这节课", async () => {
    const doc = docOf([]);
    writeCanvasStudyHidden(false);
    const { slot } = renderPanel(doc);
    await userEvent.click(screen.getByRole("tab", { name: "术语" }));
    expect(slot.querySelector(".bear-study-body")?.textContent).toBe(canvasStudyStrings.empty);
    await userEvent.click(screen.getByRole("tab", { name: "检查理解 0 / 0" }));
    expect(slot.querySelector(".bear-study-body")?.textContent).toBe(canvasStudyStrings.empty);
    await userEvent.click(screen.getByRole("button", { name: "收起" }));
    await userEvent.click(slot.querySelector<HTMLButtonElement>(".bear-study-show")!);
    expect(screen.getByRole("tab", { name: "这节课" }).getAttribute("aria-selected")).toBe("true");
  });

  it("uses the narrow floating marker and does not close on Escape", async () => {
    stubMatchMedia(true);
    const doc = docOf([cardNode("c1", { terms: ["甲"] })]);
    writeCanvasStudyHidden(false);
    const { slot } = renderPanel(doc);
    const aside = slot.querySelector<HTMLElement>(".bear-study");
    expect(aside?.hasAttribute("data-canvas-narrow")).toBe(true);
    fireEvent.keyDown(document, { key: "Escape" });
    expect(slot.querySelector(".bear-study")).not.toBeNull();
  });

  it("hides in view mode without changing the saved open state", () => {
    const doc = docOf([cardNode("c1")]);
    writeCanvasStudyHidden(false);
    window.localStorage.setItem("xuegen.canvas.viewMode.page", "1");
    const { slot } = renderPanel(doc);
    expect(slot.querySelector(".bear-study")).toBeNull();
    expect(slot.querySelector(".bear-study-show")).toBeNull();
    expect(readCanvasStudyHidden()).toBe(false);
  });
});

function pageProps(id: string, items: CanvasListItem[]): CanvasPageProps {
  return {
    canvasId: id,
    items,
    create: vi.fn(async () => null),
    rename: vi.fn(async () => true),
    onOpen: vi.fn(),
    onStudyCourse: vi.fn(),
    agentReady: true,
  };
}

function renderPageWithSlot(id: string, doc: CanvasDoc) {
  docs.set(id, doc);
  const item: CanvasListItem = {
    id,
    title: doc.xuegen.title,
    subject: doc.xuegen.subject,
    type: "note",
    ...(doc.xuegen.home === true ? { home: true as const } : {}),
    created: NOW,
    updated: NOW,
    worked: NOW,
    nodes: doc.nodes.length,
    ...(doc.xuegen.learning === undefined
      ? {}
      : {
          learning: {
            course: doc.xuegen.lessons?.[doc.xuegen.learning]?.course ?? "math",
            lesson: doc.xuegen.lessons?.[doc.xuegen.learning]?.lesson ?? "D9",
            topic: doc.xuegen.lessons?.[doc.xuegen.learning]?.topic ?? "主题",
          },
        }),
  };
  const slot = makeSlot();
  const view = render(
    <LearningProvider settings={{ ahead: false, review: false }} update={() => undefined}>
      <StudySlotContext.Provider value={slot}>
        <CanvasPage {...pageProps(id, [item])} />
      </StudySlotContext.Provider>
    </LearningProvider>,
  );
  return { slot, item, ...view };
}

function savedView(id: string): { x: number; y: number; scale: number } {
  return JSON.parse(window.localStorage.getItem(`xuegen.canvas.view.${id}`) ?? "null") as {
    x: number;
    y: number;
    scale: number;
  };
}

describe("CanvasPage 学习栏接线", () => {
  it("has no study bar or strip on own canvas, without a lesson, with course progress off", async () => {
    const own = renderPageWithSlot("a", docOf([cardNode("c1")], { home: false }));
    await screen.findByText("卡c1");
    expect(own.slot.querySelector(".bear-study")).toBeNull();
    expect(own.slot.querySelector(".bear-study-show")).toBeNull();
    cleanup();
    document.body.innerHTML = "";
    const noLesson = renderPageWithSlot("b", docOf([cardNode("c1")], { learning: null }));
    await screen.findByText("卡c1");
    expect(noLesson.slot.querySelector(".bear-study")).toBeNull();
    expect(noLesson.slot.querySelector(".bear-study-show")).toBeNull();
    cleanup();
    document.body.innerHTML = "";
    const pluginOff = renderPageWithSlot(
      "c",
      docOf([cardNode("c1")], { plugins: { course: false } }),
    );
    await screen.findByText("卡c1");
    expect(pluginOff.slot.querySelector(".bear-study")).toBeNull();
    expect(pluginOff.slot.querySelector(".bear-study-show")).toBeNull();
  });

  it("moves to the right card for each row, leaves untested rows without a move, and updates when a card is deleted", async () => {
    const doc = docOf(
      [
        cardNode("c1", { n: 1, title: "一", terms: ["甲"], x: 0 }),
        cardNode("c2", { n: 2, title: "二", terms: ["乙"], check: "题二", x: 1000 }),
        cardNode("c3", { n: 3, title: "三", terms: ["丙"], check: "题三", x: 2000 }),
      ],
      { lessons: { [KEY]: lessonEntry(["第一张", "第二张", "第三张", "第四张"]) } },
    );
    window.localStorage.setItem("xuegen.canvas.view.a", JSON.stringify({ x: 0, y: 0, scale: 1 }));
    const { slot } = renderPageWithSlot("a", doc);
    await screen.findByText("一");
    await userEvent.click(slot.querySelector<HTMLButtonElement>(".bear-study-show")!);
    expect(slot.querySelector(".bear-study")).not.toBeNull();

    await userEvent.click(screen.getByRole("tab", { name: "术语" }));
    const terms = [...slot.querySelectorAll<HTMLButtonElement>(".bear-cstudy-term")];
    await userEvent.click(terms[1]!);
    await waitFor(() => expect(savedView("a").x).toBeCloseTo(160 - 1000, 0));

    await userEvent.click(screen.getByRole("tab", { name: "这节课" }));
    const items = [...slot.querySelectorAll<HTMLButtonElement>(".bear-cstudy-item")];
    await userEvent.click(items[0]!);
    await waitFor(() => expect(savedView("a").x).toBeCloseTo(160, 0));
    const afterFirst = savedView("a").x;
    expect(items[3]!.disabled).toBe(true);
    fireEvent.click(items[3]!);
    expect(savedView("a").x).toBe(afterFirst);

    await userEvent.click(screen.getByRole("tab", { name: /检查理解/ }));
    const checks = [...slot.querySelectorAll<HTMLButtonElement>(".bear-cstudy-check")];
    await userEvent.click(checks[1]!);
    await waitFor(() => expect(savedView("a").x).toBeCloseTo(160 - 2000, 0));

    const slotC2 = document.querySelector<HTMLElement>('[data-node-slot="c2"]');
    fireEvent.click(slotC2!.querySelector<HTMLElement>(".bear-node-head")!);
    fireEvent.keyDown(document.querySelector<HTMLElement>(".bear-canvas")!, { key: "Delete" });
    await waitFor(() => expect(docs.get("a")?.nodes.some((node) => node.id === "c2")).toBe(false));
    await userEvent.click(screen.getByRole("tab", { name: "这节课" }));
    const afterDelete = [...slot.querySelectorAll<HTMLButtonElement>(".bear-cstudy-item")];
    expect(afterDelete[1]!.disabled).toBe(true);
  });

  it("opening and collapsing writes no canvas patch and sends no model request", async () => {
    const doc = docOf([cardNode("c1", { n: 1, terms: ["甲"] })]);
    const { slot } = renderPageWithSlot("a", doc);
    await screen.findByText("卡c1");
    await waitFor(() =>
      expect(clientMock.data.mock.calls.some((call) => (call[0] as { kind: string }).kind === "canvas.read")).toBe(true),
    );
    clientMock.data.mockClear();
    clientMock.send.mockClear();
    await userEvent.click(slot.querySelector<HTMLButtonElement>(".bear-study-show")!);
    await userEvent.click(screen.getByRole("button", { name: "收起" }));
    expect(clientMock.data).not.toHaveBeenCalled();
    expect(clientMock.send).not.toHaveBeenCalled();
    expect(docs.get("a")?.nodes).toHaveLength(1);
  });
});
