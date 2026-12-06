import { useRef, useState } from "react";
import * as client from "../client.js";
import { todayKey } from "../today.js";
import { compactStrings } from "./strings.js";
import { compactSection, type CompactSectionView } from "./view.js";

export interface CompactDialogView {
  sections: CompactSectionView[];
  /** 打开的几门课都没有要挪的：弹框只说「后面的课不用挪。」和「知道了」。 */
  nothing: boolean;
  pending: boolean;
  error: string | null;
  onKeepDates(slug: string, keep: boolean): void;
  onConfirm(): void;
  onCancel(): void;
}

export interface CompactPreview {
  /** 关着为 null。 */
  dialog: CompactDialogView | null;
  /** 对这几门课跑预览并打开弹框。 */
  open(courses: { slug: string; title: string }[]): void;
}

interface SectionSeed {
  slug: string;
  title: string;
}

type PreviewOutcome =
  | { ok: true; section: CompactSectionView }
  | { ok: false; error: string };

async function previewSection(
  seed: SectionSeed,
  keepDates: boolean | undefined,
  changed: boolean | null,
): Promise<PreviewOutcome> {
  const base = { kind: "course.compactPreview" as const, slug: seed.slug, today: todayKey() };
  const result = await client.data(keepDates === undefined ? base : { ...base, keepDates });
  if (!result.ok) return { ok: false, error: result.error };
  const moved = changed ?? result.data.moves.length > 0;
  return { ok: true, section: compactSection(seed.slug, seed.title, result.data, moved) };
}

export function useCompactPreview(onApplied: () => void): CompactPreview {
  const [dialog, setDialog] = useState<CompactDialogView | null>(null);
  const dialogRef = useRef<CompactDialogView | null>(null);
  const inFlight = useRef(false);
  const seeds = useRef<SectionSeed[]>([]);

  const publish = (next: CompactDialogView | null): void => {
    dialogRef.current = next;
    setDialog(next);
  };

  const cancel = (): void => {
    publish(null);
  };

  const keepDates = (slug: string, keep: boolean): void => {
    const seed = seeds.current.find((candidate) => candidate.slug === slug);
    if (!seed) return;
    void (async () => {
      const outcome = await previewSection(seed, keep, true);
      const current = dialogRef.current;
      if (current === null) return;
      if (!outcome.ok) {
        publish({ ...current, error: compactStrings.failed(outcome.error) });
        return;
      }
      publish({
        ...current,
        sections: current.sections.map((section) => (section.slug === slug ? outcome.section : section)),
      });
    })();
  };

  const confirm = (): void => {
    const current = dialogRef.current;
    if (current === null) return;
    if (current.nothing) {
      publish(null);
      return;
    }
    if (current.pending || inFlight.current) return;
    inFlight.current = true;
    const sections = current.sections;
    publish({ ...current, pending: true, error: null });
    void (async () => {
      try {
        let failure: string | null = null;
        for (const section of sections) {
          const result = await client.data({
            kind: "course.compactApply",
            slug: section.slug,
            today: todayKey(),
            keepDates: section.keepDates,
          });
          if (!result.ok) {
            failure = result.error;
            break;
          }
        }
        const latest = dialogRef.current;
        if (latest === null) return;
        if (failure === null) {
          publish(null);
          onApplied();
        } else {
          publish({ ...latest, pending: false, error: compactStrings.failed(failure) });
        }
      } finally {
        inFlight.current = false;
      }
    })();
  };

  const open = (courses: SectionSeed[]): void => {
    if (inFlight.current) return;
    inFlight.current = true;
    seeds.current = courses;
    void (async () => {
      try {
        const sections: CompactSectionView[] = [];
        let firstError: string | null = null;
        for (const course of courses) {
          const outcome = await previewSection(course, undefined, null);
          if (!outcome.ok) {
            firstError ??= outcome.error;
            continue;
          }
          if (outcome.section.changed) sections.push(outcome.section);
        }
        publish({
          sections,
          nothing: sections.length === 0 && firstError === null,
          pending: false,
          error: firstError === null ? null : compactStrings.failed(firstError),
          onKeepDates: keepDates,
          onConfirm: confirm,
          onCancel: cancel,
        });
      } finally {
        inFlight.current = false;
      }
    })();
  };

  return { dialog, open };
}
