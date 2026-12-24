import type { CanvasColor, CanvasNote, CanvasState } from "@shared/lesson-canvas.js";
import type { ArticleCard } from "../lesson-article/cards.js";
import type { ArticleNote } from "../lesson-article/layout.js";
import type { ParagraphAsk } from "../lesson-article/use-lesson-asks.js";

export type CanvasNodeView =
  | { id: string; kind: "card"; card: ArticleCard }
  | { id: string; kind: "ask"; cardId: string; paragraph: number; asks: ParagraphAsk[] }
  | { id: string; kind: "question"; cardId: string; note: ArticleNote }
  | { id: string; kind: "note"; note: CanvasNote }
  | { id: string; kind: "root"; title: string };

export interface CanvasEdgeView {
  id: string;
  from: string;
  to: string;
  kind: "seq" | "root" | "ask" | "note" | "link" | "flow";
  paragraph: number | null;
  color: CanvasColor | null;
  label: string;
  ai: boolean;
}

export interface CanvasOpenParagraph {
  n: number;
  paragraph: number;
}

export interface CanvasGraphInput {
  cards: readonly ArticleCard[];
  asksOf(card: ArticleCard): readonly ParagraphAsk[];
  questions: readonly ArticleNote[];
  state: CanvasState;
  root: string | null;
  open?: readonly CanvasOpenParagraph[];
}

const ROOT_ID = "root";

export function cardNodeId(n: number): string {
  return `card:${n}`;
}

function askNodeId(cardN: number, paragraph: number): string {
  return `ask:${cardN}:${paragraph}`;
}

function questionNodeId(key: string): string {
  return `q:${key}`;
}

function groupAsks(asks: readonly ParagraphAsk[]): Map<number, ParagraphAsk[]> {
  const grouped = new Map<number, ParagraphAsk[]>();
  for (const ask of asks) {
    const list = grouped.get(ask.paragraph);
    if (list === undefined) grouped.set(ask.paragraph, [ask]);
    else list.push(ask);
  }
  return grouped;
}

function notesByParent(notes: readonly CanvasNote[]): Map<string, CanvasNote[]> {
  const grouped = new Map<string, CanvasNote[]>();
  for (const note of notes) {
    if (note.parent === null) continue;
    const list = grouped.get(note.parent);
    if (list === undefined) grouped.set(note.parent, [note]);
    else list.push(note);
  }
  return grouped;
}

function sortedCards(cards: readonly ArticleCard[]): ArticleCard[] {
  return [...cards].sort((a, b) => a.card.n - b.card.n);
}

function addNoteTree(
  note: CanvasNote,
  children: ReadonlyMap<string, readonly CanvasNote[]>,
  nodes: CanvasNodeView[],
  added: Set<string>,
): void {
  if (added.has(note.id)) return;
  added.add(note.id);
  nodes.push({ id: note.id, kind: "note", note });
  for (const child of children.get(note.id) ?? []) {
    addNoteTree(child, children, nodes, added);
  }
}

function askParagraphs(
  input: CanvasGraphInput,
  card: ArticleCard,
  grouped: ReadonlyMap<number, ParagraphAsk[]>,
): number[] {
  const paragraphs = new Set(grouped.keys());
  for (const entry of input.open ?? []) {
    if (entry.n === card.card.n) paragraphs.add(entry.paragraph);
  }
  return [...paragraphs].sort((a, b) => a - b);
}

function buildNodes(input: CanvasGraphInput, cards: readonly ArticleCard[]): CanvasNodeView[] {

  const nodes: CanvasNodeView[] = [];
  if (input.root !== null) {
    nodes.push({ id: ROOT_ID, kind: "root", title: input.root });
  }
  const children = notesByParent(input.state.notes);
  const added = new Set<string>();
  for (const card of cards) {
    const cardId = cardNodeId(card.card.n);
    nodes.push({ id: cardId, kind: "card", card });
    const grouped = groupAsks(input.asksOf(card));
    const paragraphs = askParagraphs(input, card, grouped);
    for (const paragraph of paragraphs) {
      const asks = grouped.get(paragraph) ?? [];
      nodes.push({
        id: askNodeId(card.card.n, paragraph),
        kind: "ask",
        cardId,
        paragraph,
        asks,
      });
    }
    for (const question of input.questions) {
      if (question.cardN !== card.card.n) continue;
      nodes.push({
        id: questionNodeId(question.key),
        kind: "question",
        cardId,
        note: question,
      });
    }
    for (const note of children.get(cardId) ?? []) {
      addNoteTree(note, children, nodes, added);
    }
  }
  for (const note of input.state.notes) {
    addNoteTree(note, children, nodes, added);
  }
  return nodes;
}

function colorOf(state: CanvasState, id: string): CanvasColor | null {
  return state.colors[id] ?? null;
}

function buildEdges(
  nodes: readonly CanvasNodeView[],
  cards: readonly ArticleCard[],
  input: CanvasGraphInput,
): CanvasEdgeView[] {
  const edges: CanvasEdgeView[] = [];
  const color = (id: string): CanvasColor | null => colorOf(input.state, id);
  for (let index = 1; index < cards.length; index += 1) {
    const previous = cards[index - 1];
    const current = cards[index];
    if (previous === undefined || current === undefined) continue;
    const from = cardNodeId(previous.card.n);
    const to = cardNodeId(current.card.n);
    edges.push({
      id: `seq:${from}:${to}`,
      from,
      to,
      kind: "seq",
      paragraph: null,
      color: color(to),
      label: "",
      ai: false,
    });
  }
  if (input.root !== null) {
    for (const card of cards) {
      const to = cardNodeId(card.card.n);
      edges.push({
        id: `root:${to}`,
        from: ROOT_ID,
        to,
        kind: "root",
        paragraph: null,
        color: color(to),
        label: "",
        ai: false,
      });
    }
  }
  for (const card of cards) {
    const cardId = cardNodeId(card.card.n);
    const grouped = groupAsks(input.asksOf(card));
    const paragraphs = askParagraphs(input, card, grouped);
    for (const paragraph of paragraphs) {
      const to = askNodeId(card.card.n, paragraph);
      edges.push({
        id: `ask:${to}`,
        from: cardId,
        to,
        kind: "ask",
        paragraph,
        color: color(to),
        label: "",
        ai: false,
      });
    }
    for (const question of input.questions) {
      if (question.cardN !== card.card.n) continue;
      const to = questionNodeId(question.key);
      edges.push({
        id: `ask:${to}`,
        from: cardId,
        to,
        kind: "ask",
        paragraph: null,
        color: color(to),
        label: "",
        ai: false,
      });
    }
  }
  const nodeIds = new Set(nodes.map((node) => node.id));
  for (const node of nodes) {
    if (node.kind !== "note") continue;
    const parent = node.note.parent;
    if (parent === null || !nodeIds.has(parent)) continue;
    edges.push({
      id: `note:${node.id}`,
      from: parent,
      to: node.id,
      kind: "note",
      paragraph: node.note.paragraph,
      color: color(node.id),
      label: "",
      ai: false,
    });
  }
  for (const link of input.state.links) {
    if (!nodeIds.has(link.from) || !nodeIds.has(link.to)) continue;
    edges.push({
      id: `link:${link.id}`,
      from: link.from,
      to: link.to,
      kind: "link",
      paragraph: null,
      color: link.color,
      label: link.label,
      ai: false,
    });
  }
  return edges;
}

export function canvasGraph(input: CanvasGraphInput): {
  nodes: CanvasNodeView[];
  edges: CanvasEdgeView[];
} {
  const cards = sortedCards(input.cards);
  const nodes = buildNodes(input, cards);
  const edges = buildEdges(nodes, cards, input);
  return { nodes, edges };
}
