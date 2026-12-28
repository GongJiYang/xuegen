import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AgentSessionEvent, SessionManager } from "@earendil-works/pi-coding-agent";
import { AskedCardRecorder } from "./agent/asked-card.js";
import { historyFromEntries } from "./agent/history.js";
import { runSessionRequest, type TurnDeps, type TurnSession } from "./agent/turn.js";
import { articleCards } from "./renderer/core/lesson-article/cards.js";
import { articleLayout } from "./renderer/core/lesson-article/layout.js";
import { canvasGraph } from "./renderer/core/lesson-canvas/graph.js";
import { canvasStateFromEntries, lessonNotesFromEntries } from "./shared/lesson-calls.js";
import { emptyCanvasState, type CanvasState } from "./shared/lesson-canvas.js";
import { LESSON_ASKED_CUSTOM_TYPE } from "./shared/lesson-asked.js";
import type { AgentToHostEvent } from "./shared/protocol.js";

interface BranchEntry {
  type?: unknown;
  id?: unknown;
  parentId?: string | null;
  customType?: unknown;
  data?: unknown;
  message?: {
    role?: unknown;
    content?: unknown;
    stopReason?: unknown;
  };
}

function textOf(content: unknown): string {
  if (typeof content === "string") return content;
  if (!Array.isArray(content)) return "";
  const parts: string[] = [];
  for (const block of content) {
    if (typeof block !== "object" || block === null) continue;
    const text = (block as { text?: unknown }).text;
    if (typeof text === "string") parts.push(text);
  }
  return parts.join("");
}

function appendUser(manager: SessionManager, text: string): string {
  return manager.appendMessage({
    role: "user",
    content: [{ type: "text", text }],
    timestamp: Date.now(),
  } as unknown as Parameters<SessionManager["appendMessage"]>[0]);
}

function appendAssistant(
  manager: SessionManager,
  text: string,
  stopReason = "stop",
  extra: { errorMessage?: string; provider?: string } = {},
): string {
  return manager.appendMessage({
    role: "assistant",
    content: [{ type: "text", text }],
    stopReason,
    ...extra,
    timestamp: Date.now(),
  } as unknown as Parameters<SessionManager["appendMessage"]>[0]);
}

function appendCard(manager: SessionManager, n: number): string {
  return manager.appendMessage({
    role: "assistant",
    content: [
      {
        type: "toolCall",
        id: `call_card_${n}`,
        name: "lesson_card",
        arguments: { n, title: `卡 ${n}`, covers: [], paragraphs: ["正文"], terms: [] },
      },
    ],
    stopReason: "toolUse",
    timestamp: Date.now(),
  } as unknown as Parameters<SessionManager["appendMessage"]>[0]);
}

function seedQuestion(manager: SessionManager, text: string, askId: string, cardN: number | undefined): string {
  const id = appendUser(manager, text);
  manager.appendCustomEntry(LESSON_ASKED_CUSTOM_TYPE, {
    entryId: id,
    askId,
    ...(cardN !== undefined ? { cardN } : {}),
  });
  return id;
}

function appendParagraphAsk(manager: SessionManager): void {
  manager.appendCustomEntry("xuegen.lesson-ask", {
    toolCallId: "call_card_1",
    note: {
      paragraph: 0,
      question: "这一段什么意思",
      answer: "这个意思",
      at: "2026-12-10T00:00:00.000Z",
    },
  });
}

function appendReview(manager: SessionManager): void {
  manager.appendCustomEntry("xuegen.lesson-review", {
    toolCallId: "call_card_1",
    review: { verdict: "ok", issues: [], model: "m", same: true },
  });
}

function rewindBeforeUser(
  manager: SessionManager,
  targetId: string,
): { editorText?: string; cancelled: boolean } {
  const target = manager.getEntry(targetId) as unknown as BranchEntry | undefined;
  if (target === undefined) throw new Error(`Entry ${targetId} not found`);
  if (target.type !== "message" || target.message?.role !== "user") {
    manager.branch(targetId);
    return { cancelled: false };
  }
  const parentId = target.parentId ?? null;
  if (parentId === null) manager.resetLeaf();
  else manager.branch(parentId);
  return { editorText: textOf(target.message.content), cancelled: false };
}

function promptFor(
  manager: SessionManager,
  asked: AskedCardRecorder,
  stops: readonly string[] = ["stop"],
): ReturnType<typeof vi.fn> {
  let index = 0;
  return vi.fn(async (text: string) => {
    const stopReason = stops[Math.min(index, stops.length - 1)] ?? "stop";
    index += 1;
    const session = { sessionManager: manager };
    const userMessage = { role: "user", content: [{ type: "text", text }] };
    asked.handleEvent(session, { type: "message_end", message: userMessage } as unknown as AgentSessionEvent);
    appendUser(manager, text);
    asked.handleEvent(
      session,
      { type: "message_start", message: { role: "assistant", content: [] } } as unknown as AgentSessionEvent,
    );
    appendAssistant(manager, stopReason === "stop" ? "答" : "", stopReason);
  });
}

interface Harness {
  deps: TurnDeps;
  posted: AgentToHostEvent[];
  targets: string[];
  nextId: ReturnType<typeof vi.fn>;
  refreshed: () => number;
}

function harnessFor(
  manager: SessionManager,
  asked: AskedCardRecorder,
  prompt: TurnSession["prompt"],
): Harness {
  const posted: AgentToHostEvent[] = [];
  const targets: string[] = [];
  const nextId = vi.fn((prefix: string) => `${prefix}-new`);
  let refreshes = 0;
  const session: TurnSession = {
    sessionId: "S1",
    isStreaming: false,
    prompt,
    compact: async () => undefined,
    abort: async () => undefined,
    clearQueue: () => ({ steering: [], followUp: [] }),
    navigateTree: async (targetId) => {
      targets.push(targetId);
      return rewindBeforeUser(manager, targetId);
    },
    sessionManager: manager,
  };
  const deps: TurnDeps = {
    session,
    post: (event) => posted.push(event),
    nextId,
    appendUserMessage: () => undefined,
    removeLastUserMessages: () => [],
    emitState: () => undefined,
    refreshHistory: () => {
      refreshes += 1;
    },
    asked,
  };
  return { deps, posted, targets, nextId, refreshed: () => refreshes };
}

function eventsOfType<T extends AgentToHostEvent["type"]>(
  posted: AgentToHostEvent[],
  type: T,
): Extract<AgentToHostEvent, { type: T }>[] {
  return posted.filter((event) => event.type === type) as Extract<AgentToHostEvent, { type: T }>[];
}

function customEntries(manager: SessionManager, customType: string): BranchEntry[] {
  return manager.getBranch().filter((raw) => {
    const entry = raw as unknown as BranchEntry;
    return entry.type === "custom" && entry.customType === customType;
  }) as unknown as BranchEntry[];
}

describe("retry rewinds to before the question and resends once", () => {
  let root: string;

  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), "xuegen-retry-canvas-"));
    process.env.XUEGEN_HOME = join(root, "home");
  });

  afterEach(() => {
    delete process.env.XUEGEN_HOME;
    rmSync(root, { recursive: true, force: true });
  });

  async function sessionManagerClass(): Promise<typeof SessionManager> {
    const { SessionManager: Manager } = await import("@earendil-works/pi-coding-agent");
    return Manager;
  }

  it("keeps one question and one note with the original key across two retries", async () => {
    const Manager = await sessionManagerClass();
    const manager = Manager.create(join(root, "vault-two"), join(root, "sessions-two"));
    appendCard(manager, 1);
    seedQuestion(manager, "为什么？", "user-ask-1", 1);
    appendAssistant(manager, "", "error");
    const asked = new AskedCardRecorder();
    const prompt = promptFor(manager, asked, ["error", "stop"]);
    const h = harnessFor(manager, asked, prompt);
    await runSessionRequest(h.deps, { type: "prompt", text: "为什么？", cardN: 1, retryAskId: "user-ask-1" });
    const firstMessages = historyFromEntries(manager.getBranch(), "s").messages;
    expect(firstMessages.filter((message) => message.role === "user")).toHaveLength(1);
    expect(articleLayout(firstMessages, "下一张").notes).toHaveLength(1);
    expect(articleLayout(firstMessages, "下一张").notes[0]?.key).toBe("user-ask-1");
    await runSessionRequest(h.deps, { type: "prompt", text: "为什么？", cardN: 1, retryAskId: "user-ask-1" });
    const secondMessages = historyFromEntries(manager.getBranch(), "s").messages;
    expect(secondMessages.filter((message) => message.role === "user")).toHaveLength(1);
    expect(articleLayout(secondMessages, "下一张").notes).toHaveLength(1);
    expect(articleLayout(secondMessages, "下一张").notes[0]?.key).toBe("user-ask-1");
    expect(h.nextId).not.toHaveBeenCalled();
    expect(eventsOfType(h.posted, "error")).toEqual([]);
  });

  it("keeps the question's canvas position, color, link and note in the graph", async () => {
    const Manager = await sessionManagerClass();
    const manager = Manager.create(join(root, "vault-graph"), join(root, "sessions-graph"));
    appendCard(manager, 1);
    seedQuestion(manager, "为什么？", "user-ask-1", 1);
    appendAssistant(manager, "", "error");
    const questionNodeId = "q:user-ask-1";
    const state: CanvasState = {
      ...emptyCanvasState(),
      positions: { [questionNodeId]: { x: 10, y: 20 } },
      colors: { [questionNodeId]: "2" },
      notes: [
        {
          id: "note:n1",
          parent: questionNodeId,
          paragraph: null,
          quote: null,
          text: "笔记",
          shape: "box",
        },
      ],
      links: [{ id: "l1", from: questionNodeId, to: "card:1", color: "4", label: "连" }],
    };
    manager.appendCustomEntry("xuegen.lesson-canvas", { state });
    const asked = new AskedCardRecorder();
    const h = harnessFor(manager, asked, promptFor(manager, asked));
    await runSessionRequest(h.deps, { type: "prompt", text: "为什么？", cardN: 1, retryAskId: "user-ask-1" });
    const branch = manager.getBranch();
    const restored = canvasStateFromEntries(branch);
    expect(restored.positions[questionNodeId]).toEqual({ x: 10, y: 20 });
    expect(restored.colors[questionNodeId]).toBe("2");
    expect(restored.links).toEqual(state.links);
    expect(restored.notes).toEqual(state.notes);
    const messages = historyFromEntries(branch, "s").messages;
    const graph = canvasGraph({
      cards: articleCards(messages),
      asksOf: () => [],
      questions: articleLayout(messages, "下一张").notes,
      state: restored,
      root: null,
    });
    expect(graph.nodes.some((node) => node.id === questionNodeId)).toBe(true);
    expect(graph.edges.some((edge) => edge.id === "link:l1")).toBe(true);
    expect(customEntries(manager, "xuegen.lesson-canvas")).toHaveLength(1);
  });

  it("keeps the askId of a card-less question after rebuilding history and reopening", async () => {
    const Manager = await sessionManagerClass();
    const manager = Manager.create(join(root, "vault-plain-ask"), join(root, "sessions-plain-ask"));
    const oldQuestionId = appendUser(manager, "旧问");
    appendAssistant(manager, "", "error");
    const asked = new AskedCardRecorder();
    const h = harnessFor(manager, asked, promptFor(manager, asked));
    await runSessionRequest(h.deps, { type: "prompt", text: "旧问", retryAskId: oldQuestionId });
    const history = historyFromEntries(manager.getBranch(), "s").messages;
    expect(history.filter((message) => message.role === "user")).toHaveLength(1);
    expect(history.find((message) => message.role === "user")?.askId).toBe(oldQuestionId);
    const file = manager.getSessionFile();
    if (!file) throw new Error("session file missing");
    const reopened = Manager.open(file);
    const reopenedHistory = historyFromEntries(reopened.getBranch(), "s").messages;
    expect(reopenedHistory.find((message) => message.role === "user")?.askId).toBe(oldQuestionId);
    expect(reopenedHistory.find((message) => message.role === "user")?.askedCardN).toBeUndefined();
    expect(h.nextId).not.toHaveBeenCalled();
  });

  it("keeps paragraph asks and review records when retrying", async () => {
    const Manager = await sessionManagerClass();
    const manager = Manager.create(join(root, "vault-notes-retry"), join(root, "sessions-notes-retry"));
    appendCard(manager, 1);
    seedQuestion(manager, "为什么？", "user-ask-1", 1);
    appendAssistant(manager, "", "error");
    appendParagraphAsk(manager);
    appendReview(manager);
    const asked = new AskedCardRecorder();
    const h = harnessFor(manager, asked, promptFor(manager, asked));
    await runSessionRequest(h.deps, { type: "prompt", text: "为什么？", cardN: 1, retryAskId: "user-ask-1" });
    const branch = manager.getBranch();
    expect(lessonNotesFromEntries(branch, "call_card_1")).toHaveLength(1);
    expect(lessonNotesFromEntries(branch, "call_card_1")[0]?.question).toBe("这一段什么意思");
    expect(customEntries(manager, "xuegen.lesson-review")).toHaveLength(1);
    const kinds = branch
      .map((raw) => (raw as unknown as BranchEntry).customType)
      .filter((type) => type === "xuegen.lesson-ask" || type === "xuegen.lesson-review");
    expect(kinds).toEqual(["xuegen.lesson-ask", "xuegen.lesson-review"]);
  });

  it("keeps paragraph asks when retracting", async () => {
    const Manager = await sessionManagerClass();
    const manager = Manager.create(join(root, "vault-notes-retract"), join(root, "sessions-notes-retract"));
    appendCard(manager, 1);
    seedQuestion(manager, "为什么？", "user-ask-1", 1);
    appendAssistant(manager, "", "error");
    appendParagraphAsk(manager);
    const asked = new AskedCardRecorder();
    const h = harnessFor(manager, asked, promptFor(manager, asked));
    await runSessionRequest(h.deps, { type: "retract" });
    expect(lessonNotesFromEntries(manager.getBranch(), "call_card_1")).toHaveLength(1);
    expect(eventsOfType(h.posted, "retracted")).toHaveLength(1);
  });

  it("rewinds A, not the retracted B, and retracts A on the second retract", async () => {
    const Manager = await sessionManagerClass();
    const manager = Manager.create(join(root, "vault-a-b"), join(root, "sessions-a-b"));
    appendCard(manager, 1);
    const aId = seedQuestion(manager, "问 A", "ask-A", 1);
    appendAssistant(manager, "", "error");
    const bId = seedQuestion(manager, "问 B", "ask-B", 1);
    appendAssistant(manager, "答 B");
    const asked = new AskedCardRecorder();
    const h = harnessFor(manager, asked, promptFor(manager, asked));
    await runSessionRequest(h.deps, { type: "retract" });
    await runSessionRequest(h.deps, { type: "prompt", text: "问 A", cardN: 1, retryAskId: "ask-A" });
    expect(h.targets).toEqual([bId, aId]);
    const messages = historyFromEntries(manager.getBranch(), "s").messages;
    const users = messages.filter((message) => message.role === "user");
    expect(users).toHaveLength(1);
    expect(users[0]?.markdown).toBe("问 A");
    expect(h.nextId).not.toHaveBeenCalled();
  });

  it("retracts B first and A second when retracting twice", async () => {
    const Manager = await sessionManagerClass();
    const manager = Manager.create(join(root, "vault-twice"), join(root, "sessions-twice"));
    appendCard(manager, 1);
    const aId = seedQuestion(manager, "问 A", "ask-A", 1);
    appendAssistant(manager, "", "error");
    const bId = seedQuestion(manager, "问 B", "ask-B", 1);
    appendAssistant(manager, "答 B");
    const asked = new AskedCardRecorder();
    const h = harnessFor(manager, asked, promptFor(manager, asked));
    await runSessionRequest(h.deps, { type: "retract" });
    await runSessionRequest(h.deps, { type: "retract" });
    expect(h.targets).toEqual([bId, aId]);
    expect(eventsOfType(h.posted, "retracted").map((event) => event.text)).toEqual(["问 B", "问 A"]);
  });

  it("writes no canvas record on an empty session retry", async () => {
    const Manager = await sessionManagerClass();
    const manager = Manager.create(join(root, "vault-empty-retry"), join(root, "sessions-empty-retry"));
    const asked = new AskedCardRecorder();
    const h = harnessFor(manager, asked, promptFor(manager, asked));
    await runSessionRequest(h.deps, { type: "prompt", text: "你好", retryAskId: "ask-empty" });
    expect(customEntries(manager, "xuegen.lesson-canvas")).toEqual([]);
    expect(h.targets).toEqual([]);
    expect(h.nextId).toHaveBeenCalled();
  });

  it("rebuilds a failed question with a failure and retries it by the rebuilt askId on the canvas", async () => {
    const Manager = await sessionManagerClass();
    const manager = Manager.create(join(root, "vault-rebuilt-failure"), join(root, "sessions-rebuilt-failure"));
    appendCard(manager, 3);
    seedQuestion(manager, "第 3 张这个式子怎么来的？", "user-ask-3", 3);
    appendAssistant(manager, "", "error", { errorMessage: "connection reset", provider: "deepseek" });
    const questionNodeId = "q:user-ask-3";
    const state: CanvasState = {
      ...emptyCanvasState(),
      positions: { [questionNodeId]: { x: 30, y: 40 } },
      colors: { [questionNodeId]: "5" },
      notes: [
        {
          id: "note:n2",
          parent: questionNodeId,
          paragraph: null,
          quote: null,
          text: "先把条件写出来",
          shape: "box",
        },
      ],
      links: [{ id: "l2", from: questionNodeId, to: "card:3", color: "2", label: "问" }],
    };
    manager.appendCustomEntry("xuegen.lesson-canvas", { state });
    const rebuilt = historyFromEntries(manager.getBranch(), "s").messages;
    const layoutBefore = articleLayout(rebuilt, "下一张");
    expect(layoutBefore.failure).not.toBeNull();
    expect(layoutBefore.failure?.errorMessage).toBe("connection reset");
    expect(layoutBefore.failure?.provider).toBe("deepseek");
    expect(layoutBefore.notes).toHaveLength(1);
    expect(layoutBefore.notes[0]?.key).toBe("user-ask-3");
    expect(layoutBefore.notes[0]?.streaming).toBe(false);
    const rebuiltAsk = rebuilt.find((message) => message.role === "user")?.askId;
    expect(rebuiltAsk).toBe("user-ask-3");
    if (rebuiltAsk === undefined) throw new Error("rebuilt askId missing");
    const asked = new AskedCardRecorder();
    const h = harnessFor(manager, asked, promptFor(manager, asked));
    await runSessionRequest(h.deps, {
      type: "prompt",
      text: "第 3 张这个式子怎么来的？",
      cardN: 3,
      retryAskId: rebuiltAsk,
    });
    const after = historyFromEntries(manager.getBranch(), "s").messages;
    const layoutAfter = articleLayout(after, "下一张");
    expect(after.filter((message) => message.role === "user")).toHaveLength(1);
    expect(layoutAfter.failure).toBeNull();
    expect(layoutAfter.notes).toHaveLength(1);
    expect(layoutAfter.notes[0]?.key).toBe("user-ask-3");
    const restored = canvasStateFromEntries(manager.getBranch());
    expect(restored.positions[questionNodeId]).toEqual({ x: 30, y: 40 });
    expect(restored.colors[questionNodeId]).toBe("5");
    expect(restored.links).toEqual(state.links);
    expect(restored.notes).toEqual(state.notes);
    const graph = canvasGraph({
      cards: articleCards(after),
      asksOf: () => [],
      questions: layoutAfter.notes,
      state: restored,
      root: null,
    });
    expect(graph.nodes.some((node) => node.id === questionNodeId)).toBe(true);
    expect(graph.edges.some((edge) => edge.id === "link:l2")).toBe(true);
  });

  it("keeps the record id as the key of an old lesson question across a retry", async () => {
    const Manager = await sessionManagerClass();
    const manager = Manager.create(join(root, "vault-old-key"), join(root, "sessions-old-key"));
    appendCard(manager, 7);
    const recordId = appendUser(manager, "第 7 张这句话怎么理解？");
    appendAssistant(manager, "", "error", { errorMessage: "模型返回错误" });
    const rebuilt = historyFromEntries(manager.getBranch(), "s").messages;
    const layoutBefore = articleLayout(rebuilt, "下一张");
    expect(layoutBefore.failure).not.toBeNull();
    expect(layoutBefore.notes[0]?.key).toBe(recordId);
    const rebuiltAsk = rebuilt.find((message) => message.role === "user")?.askId;
    expect(rebuiltAsk).toBe(recordId);
    if (rebuiltAsk === undefined) throw new Error("rebuilt askId missing");
    const asked = new AskedCardRecorder();
    const h = harnessFor(manager, asked, promptFor(manager, asked));
    await runSessionRequest(h.deps, {
      type: "prompt",
      text: "第 7 张这句话怎么理解？",
      retryAskId: rebuiltAsk,
    });
    const after = historyFromEntries(manager.getBranch(), "s").messages;
    const layoutAfter = articleLayout(after, "下一张");
    expect(layoutAfter.failure).toBeNull();
    expect(layoutAfter.notes).toHaveLength(1);
    expect(layoutAfter.notes[0]?.key).toBe(recordId);
    expect(after.filter((message) => message.role === "user")).toHaveLength(1);
  });

  it("writes no canvas record on a plain retry without a canvas", async () => {
    const Manager = await sessionManagerClass();
    const manager = Manager.create(join(root, "vault-plain-retry"), join(root, "sessions-plain-retry"));
    seedQuestion(manager, "你好", "ask-plain", undefined);
    appendAssistant(manager, "", "error");
    const asked = new AskedCardRecorder();
    const h = harnessFor(manager, asked, promptFor(manager, asked));
    await runSessionRequest(h.deps, { type: "prompt", text: "你好", retryAskId: "ask-plain" });
    expect(customEntries(manager, "xuegen.lesson-canvas")).toEqual([]);
    expect(historyFromEntries(manager.getBranch(), "s").messages.filter((m) => m.role === "user")).toHaveLength(1);
  });
});
