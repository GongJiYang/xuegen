import type { ArticleView } from "./cards.js";

export type DotState = "read" | "current" | "ready" | "todo";

export interface ArticleProgress {
  n: number;
  total: number;
  dots: { n: number; state: DotState }[];
}

export function articleProgress(view: ArticleView): ArticleProgress | null {
  if (view.current === null) return null;
  const n = view.current.card.n;
  let maxN = 0;
  let maxTotal: number | null = null;
  const submitted = new Set<number>();
  for (const entry of view.cards) {
    submitted.add(entry.card.n);
    if (entry.card.n > maxN) maxN = entry.card.n;
    const total = entry.card.total;
    if (typeof total === "number" && (maxTotal === null || total > maxTotal)) maxTotal = total;
  }
  const total = Math.max(maxTotal ?? maxN, maxN);
  const dots: { n: number; state: DotState }[] = [];
  for (let index = 1; index <= total; index += 1) {
    let state: DotState;
    if (index === n) state = "current";
    else if (!submitted.has(index)) state = "todo";
    else if (index < n) state = "read";
    else state = "ready";
    dots.push({ n: index, state });
  }
  return { n, total, dots };
}
