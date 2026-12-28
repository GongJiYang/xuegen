import { compareText } from "./text-order.js";

export interface HomeCanvasCandidate {
  id: string;
  subject: string | null;
  created: string;
  home?: true;
  broken?: true;
}

export function pickSubjectHomeCanvas<T extends HomeCanvasCandidate>(
  items: readonly T[],
  subject: string,
): T | null {
  let best: T | null = null;
  for (const item of items) {
    if (item.broken === true) continue;
    if (item.home !== true || item.subject !== subject) continue;
    if (best === null) {
      best = item;
      continue;
    }
    if (item.created < best.created) best = item;
    else if (item.created === best.created && compareText(item.id, best.id) < 0) best = item;
  }
  return best;
}
