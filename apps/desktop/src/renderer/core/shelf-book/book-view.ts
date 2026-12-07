/**
 * The book panel's view model (shelf-1206 ②): segments when the book page has
 * 「## 分段」, chapters and sections when it only has 「## 目录」. The course
 * textbook is read by chapter, so its stale self-read segments are ignored.
 */

import type { BookOutline } from "@shared/shelf-reading.js";
import { shelfReadingStrings } from "../shelf-reading/strings.js";
import { bookPanelStrings } from "./panel-strings.js";

export interface BookPanelRow {
  key: string;
  label: string;
  title: string;
  pages: string;
  state: "read" | "today" | "none";
  digest: boolean;
  ask: string;
}

export interface BookPanelView {
  slug: string;
  short: string;
  /** 「Models · 自己读 · 1 / 26 段」这一行。 */
  head: string;
  /** 有「## 分段」时是分段；只有「## 目录」时是目录的小节（章名作分组）。 */
  groups: { title: string | null; rows: BookPanelRow[] }[];
  digests: { index: number; heading: string }[];
}

/** The optional thread props the book panel adds to the skin contract. */
export interface BookThreadProps {
  book?: BookPanelView | null | "loading" | "failed";
  onBookAsk?(text: string): void;
  onBookDigest?(index: number): Promise<string | null>;
}

function pagesText(from: number, to: number): string {
  return from === to ? `p.${from}` : `pp.${from}–${to}`;
}

function headOf(outline: BookOutline): string {
  const prefix = `${outline.short} · ${shelfReadingStrings.modes[outline.mode]}`;
  return outline.total === 0 ? prefix : `${prefix} · ${outline.position} / ${outline.total} ${outline.unit}`;
}

function segmentGroups(outline: BookOutline): { title: null; rows: BookPanelRow[] }[] {
  return [
    {
      title: null,
      rows: outline.rows.map((row) => {
        const pages = pagesText(row.from, row.to);
        return {
          key: String(row.index),
          label: String(row.index),
          title: row.title,
          pages,
          state: row.read ? "read" : row.index === outline.today ? "today" : "none",
          digest: row.digest,
          ask: bookPanelStrings.askSegment(row.index, row.title, pages),
        };
      }),
    },
  ];
}

function sectionRows(
  chapter: BookOutline["toc"][number],
): BookPanelRow[] {
  const sections =
    chapter.sections.length > 0
      ? chapter.sections
      : [{ label: chapter.label, title: chapter.title, from: chapter.from, to: chapter.to }];
  return sections.map((section) => {
    const pages = pagesText(section.from, section.to);
    return {
      key: `${chapter.label}:${section.label}`,
      label: section.label,
      title: section.title,
      pages,
      state: "none",
      digest: false,
      ask: bookPanelStrings.askSection(section.label, section.title, pages),
    };
  });
}

function tocGroups(outline: BookOutline): { title: string; rows: BookPanelRow[] }[] {
  return outline.toc.map((chapter) => ({
    title: `${chapter.label} ${chapter.title}`,
    rows: sectionRows(chapter),
  }));
}

export function bookPanelView(outline: BookOutline): BookPanelView {
  const useToc = outline.mode === "course" && outline.toc.length > 0;
  const groups = !useToc && outline.rows.length > 0 ? segmentGroups(outline) : tocGroups(outline);
  return {
    slug: outline.slug,
    short: outline.short,
    head: headOf(outline),
    groups,
    digests: outline.digests.map((digest) => ({ index: digest.index, heading: digest.heading })),
  };
}
