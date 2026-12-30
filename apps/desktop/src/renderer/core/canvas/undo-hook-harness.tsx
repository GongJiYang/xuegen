import { act, renderHook } from "@testing-library/react";
import {
  emptyCanvasDoc,
  type CanvasDoc,
  type CanvasDocEdge,
  type CanvasDocNode,
} from "@shared/canvas-doc.js";
import { VaultReloadProvider } from "../board/reload-registry.js";
import { useVaultReloadTriggers } from "../board/use-vault-reload.js";
import { useCanvasDoc, type CanvasDocStore } from "./use-canvas-doc.js";

export const NOW = "2026-12-22T09:00:00.000Z";

export function node(id: string, over: Partial<CanvasDocNode> = {}): CanvasDocNode {
  return {
    id,
    type: "text",
    x: 0,
    y: 0,
    width: 340,
    height: 80,
    text: id,
    xuegen: { kind: "note", shape: "box" },
    ...over,
  };
}

export function edge(
  id: string,
  fromNode: string,
  toNode: string,
  by: "flow" | "ai" | "user" = "user",
): CanvasDocEdge {
  return { id, fromNode, toNode, xuegen: { by } };
}

export function makeDoc(
  nodes: CanvasDocNode[] = [node("a"), node("b")],
  edges: CanvasDocEdge[] = [],
  updated = "u1",
): CanvasDoc {
  const doc = emptyCanvasDoc({ title: "画布", subject: null, now: NOW });
  return { ...doc, nodes, edges, xuegen: { ...doc.xuegen, updated } };
}

export interface Deferred {
  promise: Promise<unknown>;
  resolve(value: unknown): void;
}

export function deferred(): Deferred {
  let resolve!: (value: unknown) => void;
  const promise = new Promise<unknown>((res) => {
    resolve = res;
  });
  return { promise, resolve };
}

function wrapper({ children }: { children: React.ReactNode }): React.ReactElement {
  return <VaultReloadProvider>{children}</VaultReloadProvider>;
}

export function renderDoc(id: string | null = "a") {
  return renderHook(
    ({ currentId }: { currentId: string | null }): CanvasDocStore => {
      useVaultReloadTriggers(false);
      return useCanvasDoc(currentId);
    },
    { initialProps: { currentId: id }, wrapper },
  );
}

export async function settle(): Promise<void> {
  await act(async () => {
    await Promise.resolve();
    await Promise.resolve();
  });
}

export function actValue<T>(fn: () => T): T {
  let out: T | undefined;
  act(() => {
    out = fn();
  });
  return out as T;
}

export async function reloadFromServer(store: () => CanvasDocStore): Promise<void> {
  await act(async () => {
    await store().reload();
  });
}

export async function ready(id = "a"): Promise<ReturnType<typeof renderDoc>> {
  const hook = renderDoc(id);
  await settle();
  return hook;
}

export async function saved(store: () => CanvasDocStore): Promise<void> {
  act(() => store().flush());
  await settle();
  await settle();
}

export function lessonCard(
  id: string,
  material: string,
  section: string,
  n: number,
  lesson?: string,
): CanvasDocNode {
  return node(id, {
    xuegen: {
      kind: "card",
      card: { n, title: id, covers: [], paragraphs: ["正文"], terms: [] },
      summary: "",
      source: { material, section, title: section },
      at: NOW,
      ...(lesson === undefined ? {} : { lesson }),
    },
  });
}

export type LessonEntry = NonNullable<CanvasDoc["xuegen"]["lessons"]>[string];

export function lessonEntry(key: string, cards: string[], finished = false): LessonEntry {
  return {
    course: "math",
    lesson: key.slice(key.indexOf("/") + 1),
    topic: "主题",
    sections: [],
    missing: [],
    at: NOW,
    teach: { status: "teaching", plan: [{ title: "一" }, { title: "二" }, { title: "三" }], cards },
    ...(finished ? { finish: { record: "2026-12-22-01", at: NOW, undoable: true } } : {}),
  };
}

export function entry(key: string, cards: string[], finished = false): NonNullable<CanvasDoc["xuegen"]["lessons"]> {
  return { [key]: lessonEntry(key, cards, finished) };
}
