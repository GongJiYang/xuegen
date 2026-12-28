import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { AgentSessionEvent, SessionManager } from "@earendil-works/pi-coding-agent";
import { AskedCardRecorder, type AskedCardSession } from "./agent/asked-card.js";
import { historyFromEntries, withQueued } from "./agent/history.js";
import { articleCards } from "./renderer/core/lesson-article/cards.js";
import { articleLayout } from "./renderer/core/lesson-article/layout.js";
import { canvasGraph } from "./renderer/core/lesson-canvas/graph.js";
import { emptyCanvasState, type CanvasState } from "./shared/lesson-canvas.js";
import type { ChatMessage } from "./shared/protocol.js";

function userEvent(type: "message_start" | "message_end", text: string): AgentSessionEvent {
  return { type, message: { role: "user", content: text } } as unknown as AgentSessionEvent;
}

function assistantStart(): AgentSessionEvent {
  return { type: "message_start", message: { role: "assistant", content: [] } } as unknown as AgentSessionEvent;
}

describe("asked card ids through a real session", () => {
  let root: string;

  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), "xuegen-asked-id-"));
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

  function appendUser(manager: SessionManager, text: string): string {
    return manager.appendMessage({
      role: "user",
      content: [{ type: "text", text }],
      timestamp: Date.now(),
    } as unknown as Parameters<SessionManager["appendMessage"]>[0]);
  }

  function appendAssistant(manager: SessionManager, text: string): string {
    return manager.appendMessage({
      role: "assistant",
      content: [{ type: "text", text }],
      stopReason: "stop",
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

  function deliver(
    manager: SessionManager,
    recorder: AskedCardRecorder,
    text: string,
  ): string {
    const session: AskedCardSession = { sessionManager: manager };
    recorder.handleEvent(session, userEvent("message_start", text));
    recorder.handleEvent(session, userEvent("message_end", text));
    const entryId = appendUser(manager, text);
    recorder.handleEvent(session, assistantStart());
    appendAssistant(manager, "答");
    return entryId;
  }

  function ask(
    manager: SessionManager,
    recorder: AskedCardRecorder,
    text: string,
    cardN: number,
    askId: string,
  ): string {
    recorder.enqueue(cardN, askId);
    return deliver(manager, recorder, text);
  }

  it("keeps the question card key stable across rebuilds with different id prefixes", async () => {
    const Manager = await sessionManagerClass();
    const manager = Manager.create(join(root, "vault-key"), join(root, "sessions-key"));
    const recorder = new AskedCardRecorder();
    appendCard(manager, 1);
    const question = "为什么？";
    const askId = "user-live-1";
    const beforeAsk = historyFromEntries(manager.getBranch(), "live").messages;
    const liveUser: ChatMessage = {
      id: askId,
      role: "user",
      markdown: question,
      streaming: false,
      toolCalls: [],
      askedCardN: 1,
    };
    const liveKey = articleLayout([...beforeAsk, liveUser], "下一张").notes[0]?.key;
    expect(liveKey).toBe(askId);

    ask(manager, recorder, question, 1, askId);
    const first = historyFromEntries(manager.getBranch(), "prefix-a").messages;
    const second = historyFromEntries(manager.getBranch(), "prefix-b").messages;
    expect(first.find((message) => message.role === "user")?.id).toBe("prefix-a-history-1");
    expect(second.find((message) => message.role === "user")?.id).toBe("prefix-b-history-1");
    expect(first.find((message) => message.role === "user")?.askId).toBe(askId);
    expect(articleLayout(first, "下一张").notes[0]?.key).toBe(liveKey);
    expect(articleLayout(second, "下一张").notes[0]?.key).toBe(liveKey);
  });

  it("keeps canvas colors, links and notes attached to the rebuilt question", async () => {
    const Manager = await sessionManagerClass();
    const manager = Manager.create(join(root, "vault-graph"), join(root, "sessions-graph"));
    const recorder = new AskedCardRecorder();
    appendCard(manager, 1);
    const askId = "user-live-graph";
    ask(manager, recorder, "为什么？", 1, askId);
    const rebuilt = historyFromEntries(manager.getBranch(), "rebuild").messages;
    const questionNodeId = `q:${askId}`;
    const state: CanvasState = {
      ...emptyCanvasState(),
      positions: { [questionNodeId]: { x: 10, y: 20 } },
      colors: { [questionNodeId]: "2" },
      notes: [
        { id: "note:n1", parent: questionNodeId, paragraph: null, quote: null, text: "笔记", shape: "box" },
      ],
      links: [{ id: "l1", from: questionNodeId, to: "card:1", color: "4", label: "连" }],
    };
    const graph = canvasGraph({
      cards: articleCards(rebuilt),
      asksOf: () => [],
      questions: articleLayout(rebuilt, "下一张").notes,
      state,
      root: null,
    });
    const question = graph.nodes.find((node) => node.kind === "question");
    expect(question?.id).toBe(questionNodeId);
    const note = graph.nodes.find((node) => node.kind === "note");
    expect(note?.kind === "note" ? note.note.parent : null).toBe(questionNodeId);
    expect(graph.edges.find((edge) => edge.id === `ask:${questionNodeId}`)?.color).toBe("2");
    const noteEdge = graph.edges.find((edge) => edge.kind === "note");
    expect(noteEdge).toMatchObject({ from: questionNodeId, to: "note:n1" });
    const link = graph.edges.find((edge) => edge.kind === "link");
    expect(link).toMatchObject({ from: questionNodeId, to: "card:1", color: "4", label: "连" });
    expect(graph.nodes.some((node) => node.id === link?.from)).toBe(true);
    expect(graph.nodes.some((node) => node.id === link?.to)).toBe(true);
  });

  it("keeps queued prompts' ids while queued and their keys after they reach the session", async () => {
    const Manager = await sessionManagerClass();
    const manager = Manager.create(join(root, "vault-queue"), join(root, "sessions-queue"));
    const recorder = new AskedCardRecorder();
    appendCard(manager, 1);
    appendCard(manager, 2);
    const firstId = "user-first";
    ask(manager, recorder, "第一问", 1, firstId);
    const q1Id = "user-queue-1";
    const q2Id = "user-queue-2";
    recorder.enqueue(2, q1Id);
    recorder.enqueue(1, q2Id);
    let fallback = 0;
    const nextId = (prefix: string): string => `${prefix}-fallback-${(fallback += 1)}`;
    const queuedHistory = withQueued(
      historyFromEntries(manager.getBranch(), "session"),
      ["排队一", "排队二"],
      nextId,
      recorder.queuedAsks(),
    );
    expect(queuedHistory.messages.slice(-2).map((message) => message.id)).toEqual([q1Id, q2Id]);
    expect(queuedHistory.messages.slice(-2).map((message) => message.askedCardN)).toEqual([2, 1]);
    deliver(manager, recorder, "排队一");
    deliver(manager, recorder, "排队二");
    const rebuilt = historyFromEntries(manager.getBranch(), "rebuilt").messages;
    const notes = articleLayout(rebuilt, "下一张").notes;
    expect(notes.map((note) => note.key)).toEqual([firstId, q1Id, q2Id]);
    expect(notes.map((note) => note.cardN)).toEqual([1, 2, 1]);
  });

  it("handles an empty session and a session without lesson cards", async () => {
    const Manager = await sessionManagerClass();
    const empty = Manager.create(join(root, "vault-empty"), join(root, "sessions-empty"));
    expect(historyFromEntries(empty.getBranch(), "s").messages).toEqual([]);
    expect(articleLayout([], "下一张").notes).toEqual([]);
    expect(
      canvasGraph({
        cards: [],
        asksOf: () => [],
        questions: [],
        state: emptyCanvasState(),
        root: null,
      }),
    ).toEqual({ nodes: [], edges: [] });
    const noCards = Manager.create(join(root, "vault-nocard"), join(root, "sessions-nocard"));
    appendUser(noCards, "随便问问");
    const rebuilt = historyFromEntries(noCards.getBranch(), "s").messages;
    expect(rebuilt).toHaveLength(1);
    expect(articleLayout(rebuilt, "下一张").notes).toEqual([]);
  });
});
