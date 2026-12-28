import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { SessionManager } from "@earendil-works/pi-coding-agent";
import { historyFromEntries } from "./agent/history.js";
import { runSessionRequest, type TurnDeps, type TurnSession } from "./agent/turn.js";
import { articleCards } from "./renderer/core/lesson-article/cards.js";
import { articleLayout } from "./renderer/core/lesson-article/layout.js";
import { canvasGraph } from "./renderer/core/lesson-canvas/graph.js";
import { canvasStateFromEntries } from "./shared/lesson-calls.js";
import { emptyCanvasState, type CanvasState } from "./shared/lesson-canvas.js";
import type { AgentToHostEvent } from "./shared/protocol.js";

interface BranchEntry {
  type?: unknown;
  id?: unknown;
  parentId?: string | null;
  message?: { role?: unknown; content?: unknown };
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

function userMessages(manager: SessionManager): Array<{ entryId: string; text: string }> {
  const messages: Array<{ entryId: string; text: string }> = [];
  for (const raw of manager.getBranch()) {
    const entry = raw as unknown as BranchEntry;
    if (entry.type !== "message" || entry.message?.role !== "user") continue;
    if (typeof entry.id !== "string" || entry.id === "") continue;
    messages.push({ entryId: entry.id, text: textOf(entry.message.content) });
  }
  return messages;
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

function turnSessionFor(manager: SessionManager): TurnSession {
  return {
    sessionId: "S1",
    isStreaming: false,
    prompt: async () => undefined,
    compact: async () => undefined,
    abort: async () => undefined,
    clearQueue: () => ({ steering: [], followUp: [] }),
    navigateTree: async (targetId) => rewindBeforeUser(manager, targetId),
    getUserMessagesForForking: () => userMessages(manager),
    sessionManager: manager,
  };
}

function depsFor(session: TurnSession, posted: AgentToHostEvent[]): TurnDeps {
  return {
    session,
    post: (event) => posted.push(event),
    nextId: (prefix) => `${prefix}-1`,
    appendUserMessage: () => undefined,
    removeLastUserMessages: () => [],
    emitState: () => undefined,
    refreshHistory: () => undefined,
    asked: null,
  };
}

function eventsOfType<T extends AgentToHostEvent["type"]>(
  posted: AgentToHostEvent[],
  type: T,
): Extract<AgentToHostEvent, { type: T }>[] {
  return posted.filter((event) => event.type === type) as Extract<AgentToHostEvent, { type: T }>[];
}

function canvasState(color: "2" | "4", x: number): CanvasState {
  return {
    ...emptyCanvasState(),
    positions: { "card:1": { x, y: 20 } },
    colors: { "card:1": color },
  };
}

describe("retract keeps the canvas arrangement on the new branch", () => {
  let root: string;

  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), "xuegen-retract-canvas-"));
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

  it("restores the canvas saved after the question onto the new branch", async () => {
    const Manager = await sessionManagerClass();
    const manager = Manager.create(join(root, "vault-a"), join(root, "sessions-a"));
    const before = canvasState("2", 10);
    const after = canvasState("4", 120);
    manager.appendCustomEntry("xuegen.lesson-canvas", { state: before });
    appendUser(manager, "为什么？");
    manager.appendCustomEntry("xuegen.lesson-canvas", { state: after });
    const posted: AgentToHostEvent[] = [];
    await runSessionRequest(depsFor(turnSessionFor(manager), posted), { type: "retract" });
    expect(canvasStateFromEntries(manager.getBranch())).toEqual(after);
    expect(eventsOfType(posted, "retracted")).toHaveLength(1);
  });

  it("does not append a canvas entry when the question saved no new canvas", async () => {
    const Manager = await sessionManagerClass();
    const manager = Manager.create(join(root, "vault-same"), join(root, "sessions-same"));
    const before = canvasState("2", 10);
    manager.appendCustomEntry("xuegen.lesson-canvas", { state: before });
    appendUser(manager, "为什么？");
    const count = manager.getEntries().length;
    const posted: AgentToHostEvent[] = [];
    await runSessionRequest(depsFor(turnSessionFor(manager), posted), { type: "retract" });
    expect(eventsOfType(posted, "retracted")).toHaveLength(1);
    expect(manager.getEntries().length).toBe(count);
    expect(canvasStateFromEntries(manager.getBranch())).toEqual(before);
  });

  it("does not append a canvas entry for a plain conversation with no canvas", async () => {
    const Manager = await sessionManagerClass();
    const manager = Manager.create(join(root, "vault-plain"), join(root, "sessions-plain"));
    appendUser(manager, "你好");
    const count = manager.getEntries().length;
    const posted: AgentToHostEvent[] = [];
    await runSessionRequest(depsFor(turnSessionFor(manager), posted), { type: "retract" });
    expect(eventsOfType(posted, "retracted")).toHaveLength(1);
    expect(manager.getEntries().length).toBe(count);
    expect(canvasStateFromEntries(manager.getBranch())).toEqual(emptyCanvasState());
  });

  it("keeps a note attached to the retracted question visible in the graph", async () => {
    const Manager = await sessionManagerClass();
    const manager = Manager.create(join(root, "vault-note"), join(root, "sessions-note"));
    appendCard(manager, 1);
    const questionId = appendUser(manager, "为什么？");
    manager.appendCustomEntry("xuegen.lesson-asked", {
      entryId: questionId,
      askId: "user-ask-1",
      cardN: 1,
    });
    appendAssistant(manager, "答");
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
    const beforeMessages = historyFromEntries(manager.getBranch(), "s").messages;
    expect(articleLayout(beforeMessages, "下一张").notes[0]?.key).toBe("user-ask-1");
    const posted: AgentToHostEvent[] = [];
    await runSessionRequest(depsFor(turnSessionFor(manager), posted), { type: "retract" });
    const branch = manager.getBranch();
    const restored = canvasStateFromEntries(branch);
    expect(restored.notes).toHaveLength(1);
    const messages = historyFromEntries(branch, "s").messages;
    const graph = canvasGraph({
      cards: articleCards(messages),
      asksOf: () => [],
      questions: articleLayout(messages, "下一张").notes,
      state: restored,
      root: null,
    });
    expect(graph.nodes.some((node) => node.id === "note:n1")).toBe(true);
    expect(graph.edges.some((edge) => edge.id === "note:note:n1")).toBe(false);
  });
});
