import { teachStateFrom, type TeachState } from "./canvas-teach.js";

export type SectionTone = 1 | 2 | 3 | 4;

export const SECTION_TONE_COUNT = 4;

export function isSectionTone(value: unknown): value is SectionTone {
  return value === 1 || value === 2 || value === 3 || value === 4;
}

function cycleTone(index: number): SectionTone {
  return (((index % SECTION_TONE_COUNT) + 1) as SectionTone);
}

export function sectionToneMap(
  sections: readonly { id: string }[],
  teachValue: unknown,
  activeIds: readonly string[] = [],
): Map<string, SectionTone> {
  const teach = teachStateFrom(teachValue);
  const known = new Set(sections.map((section) => section.id));
  const out = new Map<string, SectionTone>();
  let ordinal = 0;
  for (const [id, state] of Object.entries(teach)) {
    if (!known.has(id)) continue;
    out.set(id, state.tone ?? cycleTone(ordinal));
    ordinal += 1;
  }
  let next = nextSectionTone(teachValue);
  for (const section of sections) {
    if (out.has(section.id)) continue;
    if (!activeIds.includes(section.id)) continue;
    out.set(section.id, next);
    next = cycleTone(next);
  }
  return out;
}

export function sectionToneOf(
  sections: readonly { id: string }[],
  teachValue: unknown,
  sectionId: string,
  activeIds: readonly string[] = [],
): SectionTone | undefined {
  return sectionToneMap(sections, teachValue, activeIds).get(sectionId);
}

export function nextSectionTone(teachValue: unknown): SectionTone {
  const teach: TeachState = teachStateFrom(teachValue);
  const entries = Object.values(teach);
  if (entries.length === 0) return 1;
  const last = entries[entries.length - 1];
  const lastTone = last?.tone ?? cycleTone(entries.length - 1);
  return cycleTone(lastTone);
}

export function sectionReleaseTone(teachValue: unknown, sectionId: string): SectionTone {
  const teach: TeachState = teachStateFrom(teachValue);
  const entries = Object.entries(teach);
  const index = entries.findIndex(([id]) => id === sectionId);
  if (index < 0) return nextSectionTone(teachValue);
  return entries[index]?.[1].tone ?? cycleTone(index);
}
