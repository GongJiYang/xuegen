import { readFileSync } from "node:fs";
import { join } from "node:path";

export interface ReviewModelCandidate {
  provider: string;
  id: string;
  name?: string | undefined;
}

export interface ReviewModelRef {
  provider: string;
  id: string;
}

export interface PickedReviewModel {
  provider: string;
  id: string;
  same: boolean;
}

function sameAs(candidate: ReviewModelRef, current: ReviewModelRef | undefined): boolean {
  return current !== undefined && candidate.provider === current.provider && candidate.id === current.id;
}

function idPrefix(id: string): string {
  const dash = id.indexOf("-");
  return dash === -1 ? id : id.slice(0, dash);
}

export function pickReviewModel(
  available: readonly ReviewModelCandidate[],
  current: ReviewModelRef | undefined,
  preferred: ReviewModelRef | null,
): PickedReviewModel | null {
  if (preferred !== null) {
    const found = available.find(
      (model) => model.provider === preferred.provider && model.id === preferred.id,
    );
    if (found) return { provider: found.provider, id: found.id, same: sameAs(found, current) };
  }
  const haiku = available.find(
    (model) => model.id.toLowerCase().includes("haiku") || (model.name ?? "").toLowerCase().includes("haiku"),
  );
  if (haiku) return { provider: haiku.provider, id: haiku.id, same: sameAs(haiku, current) };
  if (current !== undefined) {
    const prefix = idPrefix(current.id);
    const different = available.find(
      (model) => model.provider !== current.provider || idPrefix(model.id) !== prefix,
    );
    if (different)
      return { provider: different.provider, id: different.id, same: sameAs(different, current) };
    return { provider: current.provider, id: current.id, same: true };
  }
  return null;
}

export function readReviewModel(home: string): ReviewModelRef | null {
  let raw: unknown;
  try {
    raw = JSON.parse(readFileSync(join(home, "lesson.json"), "utf8"));
  } catch {
    return null;
  }
  if (typeof raw !== "object" || raw === null) return null;
  const selected = (raw as { reviewModel?: unknown }).reviewModel;
  if (typeof selected !== "object" || selected === null) return null;
  const candidate = selected as { provider?: unknown; id?: unknown };
  if (typeof candidate.provider !== "string" || candidate.provider.trim() === "") return null;
  if (typeof candidate.id !== "string" || candidate.id.trim() === "") return null;
  return { provider: candidate.provider, id: candidate.id };
}
