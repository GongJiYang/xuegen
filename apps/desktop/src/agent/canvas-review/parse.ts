import type { TeachCard } from "../../shared/canvas-teach.js";
import type { TeachResult } from "./parse-types.js";
import { parseNextTeach } from "../canvas-teach/parse.js";

function preserveFields(card: TeachCard, old: TeachCard): TeachCard {
  const covers = old.covers.length > 0 ? old.covers : card.covers;
  const terms = old.terms.length > 0 ? old.terms : card.terms;
  const check = card.check ?? old.check;
  const pages = old.pages ?? card.pages;
  return {
    n: card.n,
    ...(old.total !== undefined ? { total: old.total } : {}),
    title: card.title,
    covers,
    paragraphs: card.paragraphs,
    ...(check !== undefined ? { check } : {}),
    terms,
    ...(pages !== undefined ? { pages } : {}),
  };
}

export function parseFixReply(raw: string, old: TeachCard): TeachResult {
  const parsed = parseNextTeach(raw, old.n, old.total ?? old.n, true);
  if (!parsed.ok) return parsed;
  const card = preserveFields(parsed.card, old);
  return {
    ok: true,
    card,
    summary: parsed.summary,
    ...(parsed.lengthProblem !== undefined ? { lengthProblem: parsed.lengthProblem } : {}),
  };
}
