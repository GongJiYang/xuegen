import type { CanvasDoc, CanvasDocNode } from "@shared/canvas-doc.js";
import { parseCardTries, type GradeVerdict } from "@shared/canvas-ask.js";
import { teachStateFrom, type TeachSectionState } from "@shared/canvas-teach.js";
import { splitEnglish } from "../terms/terms-view.js";
import type { TermIndex, TermInfo } from "../terms/term-index.js";
import { lessonCardOf, sectionCards, type LessonCardData } from "./teach-view.js";

export type CanvasStudyCheckStatus = "unanswered" | "right" | "retry";

export interface CanvasStudyTerm {
  term: string;
  en: string | null;
  definition: string | null;
  cardId: string;
}

export interface CanvasStudyPlanRow {
  title: string;
  cardId: string | null;
}

export interface CanvasStudyBlock {
  key: string;
  title: string;
  missing: boolean;
  items: CanvasStudyPlanRow[];
}

export interface CanvasStudyCheck {
  cardId: string;
  question: string;
  status: CanvasStudyCheckStatus;
}

export interface CanvasStudyView {
  terms: CanvasStudyTerm[];
  blocks: CanvasStudyBlock[];
  checks: CanvasStudyCheck[];
  checksDone: number;
  checksTotal: number;
}

export interface CanvasStudyOptions {
  termIndex?: TermIndex | null | undefined;
  verdictOf?: ((nodeId: string) => GradeVerdict | null) | null | undefined;
}

interface LessonCard {
  node: CanvasDocNode;
  data: LessonCardData;
  index: number;
}

function lessonCardsOf(doc: CanvasDoc, key: string): LessonCard[] {
  const all: LessonCard[] = [];
  doc.nodes.forEach((node, index) => {
    if (node.xuegen.lesson !== key) return;
    const data = lessonCardOf(node);
    if (data !== null) all.push({ node, data, index });
  });
  const entry = doc.xuegen.lessons?.[key];
  const sections = entry?.sections ?? [];
  if (sections.length === 0) {
    return all.sort((left, right) => left.data.card.n - right.data.card.n || left.index - right.index);
  }
  const ordered: LessonCard[] = [];
  const used = new Set<string>();
  for (const section of sections) {
    const cards = sectionCards(doc, section.material, section.section)
      .map((node) => all.find((item) => item.node.id === node.id))
      .filter((item): item is LessonCard => item !== undefined && !used.has(item.node.id));
    for (const item of cards) {
      used.add(item.node.id);
      ordered.push(item);
    }
  }
  const rest = all
    .filter((item) => !used.has(item.node.id))
    .sort((left, right) => left.data.card.n - right.data.card.n || left.index - right.index);
  return [...ordered, ...rest];
}

interface TermAliases {
  index: TermIndex | null;
  byAlias: Map<string, TermInfo>;
}

function lower(value: string): string {
  return value.trim().toLowerCase();
}

function termAliases(index: TermIndex | null | undefined): TermAliases {
  const byAlias = new Map<string, TermInfo>();
  if (index === null || index === undefined) return { index: null, byAlias };
  for (const info of index.byKey.values()) {
    byAlias.set(lower(info.term), info);
    if (info.en !== null && info.en.trim() !== "") byAlias.set(lower(info.en), info);
  }
  return { index, byAlias };
}

function libraryInfoOf(
  aliases: TermAliases,
  raw: string,
  term: string,
  en: string | null,
): TermInfo | null {
  for (const candidate of [raw, term, en]) {
    if (candidate === null || candidate.trim() === "") continue;
    const found = aliases.byAlias.get(lower(candidate));
    if (found !== undefined) return found;
  }
  return null;
}

function termsOf(cards: readonly LessonCard[], termIndex: TermIndex | null | undefined): CanvasStudyTerm[] {
  const aliases = termAliases(termIndex);
  const rows: Array<CanvasStudyTerm & { aliases: Set<string>; hasLibrary: boolean }> = [];
  const byAlias = new Map<string, (typeof rows)[number]>();
  for (const card of cards) {
    for (const raw of card.data.card.terms) {
      const trimmed = raw.trim();
      if (trimmed === "") continue;
      const split = splitEnglish(trimmed);
      const info = libraryInfoOf(aliases, trimmed, split.term, split.en);
      const names = new Set<string>();
      for (const value of [trimmed, split.term, split.en, info?.term ?? null, info?.en ?? null]) {
        if (value !== null && value.trim() !== "") names.add(lower(value));
      }
      let row: (typeof rows)[number] | undefined;
      for (const name of names) {
        row = byAlias.get(name);
        if (row !== undefined) break;
      }
      if (row === undefined) {
        row = {
          term: info?.term ?? split.term,
          en: info?.en ?? null,
          definition: info?.definition ?? null,
          cardId: card.node.id,
          aliases: new Set<string>(),
          hasLibrary: info !== null,
        };
        rows.push(row);
      } else if (info !== null && !row.hasLibrary) {
        row.term = info.term;
        row.en = info.en;
        row.definition = info.definition;
        row.hasLibrary = true;
      }
      for (const name of names) {
        row.aliases.add(name);
        byAlias.set(name, row);
      }
    }
  }
  return rows.map(({ term, en, definition, cardId }) => ({ term, en, definition, cardId }));
}

function blockItems(
  state: TeachSectionState | undefined,
  cards: readonly LessonCard[],
): CanvasStudyPlanRow[] {
  const plan = state?.plan ?? [];
  if (plan.length === 0) return [];
  const byN = new Map<number, CanvasDocNode>();
  for (const card of cards) {
    if (!byN.has(card.data.card.n)) byN.set(card.data.card.n, card.node);
  }
  return plan.map((item, index) => {
    const node = byN.get(index + 1);
    return { title: item.title, cardId: node?.id ?? null };
  });
}

function cardsInSection(cards: readonly LessonCard[], material: string, section: string): LessonCard[] {
  return cards.filter(
    (card) => card.data.source.material === material && card.data.source.section === section,
  );
}

function sectionStateOf(doc: CanvasDoc, materialId: string, sectionId: string): TeachSectionState | undefined {
  const node = doc.nodes.find((item) => item.id === materialId);
  if (node === undefined) return undefined;
  return teachStateFrom(node.xuegen.teach)[sectionId];
}

function blocksOf(doc: CanvasDoc, key: string, cards: readonly LessonCard[]): CanvasStudyBlock[] {
  const entry = doc.xuegen.lessons?.[key];
  if (entry === undefined) return [];
  const hasBook = entry.sections.length > 0 || entry.missing.length > 0;
  if (!hasBook) {
    return [
      {
        key: "lesson",
        title: entry.topic.trim() !== "" ? entry.topic : key,
        missing: false,
        items: blockItems(entry.teach, cards),
      },
    ];
  }
  const blocks: CanvasStudyBlock[] = [];
  for (const section of entry.sections) {
    blocks.push({
      key: `${section.material}\u0000${section.section}`,
      title: section.label,
      missing: false,
      items: blockItems(
        sectionStateOf(doc, section.material, section.section),
        cardsInSection(cards, section.material, section.section),
      ),
    });
  }
  entry.missing.forEach((label, index) => {
    blocks.push({
      key: `missing\u0000${index}\u0000${label}`,
      title: label,
      missing: true,
      items: [],
    });
  });
  return blocks;
}

function firstLine(text: string): string {
  return text.split("\n")[0]?.trim() ?? "";
}

function verdictOfCard(
  node: CanvasDocNode,
  verdictOf: ((nodeId: string) => GradeVerdict | null) | null | undefined,
): GradeVerdict | null {
  const live = verdictOf?.(node.id) ?? null;
  if (live !== null) return live;
  const tries = parseCardTries(node.xuegen.tries);
  return tries[tries.length - 1]?.verdict ?? null;
}

function checksOf(
  cards: readonly LessonCard[],
  verdictOf: ((nodeId: string) => GradeVerdict | null) | null | undefined,
): CanvasStudyCheck[] {
  const checks: CanvasStudyCheck[] = [];
  for (const card of cards) {
    const check = card.data.card.check;
    if (check === undefined || check.trim() === "") continue;
    const verdict = verdictOfCard(card.node, verdictOf);
    checks.push({
      cardId: card.node.id,
      question: firstLine(check),
      status: verdict === null ? "unanswered" : verdict === "right" ? "right" : "retry",
    });
  }
  return checks;
}

export function canvasStudyOf(
  doc: CanvasDoc,
  key: string | null | undefined,
  options: CanvasStudyOptions = {},
): CanvasStudyView {
  if (key === null || key === undefined || key === "") {
    return { terms: [], blocks: [], checks: [], checksDone: 0, checksTotal: 0 };
  }
  const cards = lessonCardsOf(doc, key);
  const checks = checksOf(cards, options.verdictOf);
  return {
    terms: termsOf(cards, options.termIndex),
    blocks: blocksOf(doc, key, cards),
    checks,
    checksDone: checks.filter((check) => check.status !== "unanswered").length,
    checksTotal: checks.length,
  };
}
