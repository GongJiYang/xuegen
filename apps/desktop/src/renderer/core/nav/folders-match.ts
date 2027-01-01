import type { BuildFoldersInput, DomainSource } from "./folders.js";
import { courseChatName, shortName, subjectFor } from "./folders-subjects.js";
import type { NameMatchInput, NamedSubjectRow } from "./name-match.js";

export function folderMatchInput(input: BuildFoldersInput): NameMatchInput {
  return {
    courseNames: input.courseNames,
    courseRows: input.courseRows,
    subjectNames: input.subjectNames,
    subjects: input.domains?.domains ?? input.subjects ?? null,
    groups: input.groups,
  };
}

export function courseAliasesOf(
  slug: string,
  tag: string,
  courseLabel: string | undefined,
  currentName: string | undefined,
  domains: DomainSource | null,
  subjectNames: Readonly<Record<string, string>> | undefined,
): string[] {
  const label = courseLabel ?? "";
  const names = [tag, currentName, label, shortName(label)];
  const subject = subjectFor(slug, shortName(label || tag || slug), domains);
  if (subject !== null) {
    names.push(subject.title, ...(subject.former ?? []));
    const subjectShort = subjectNames?.[subject.id];
    if (subjectShort !== undefined) names.push(subjectShort);
  }
  return [...new Set(names.map((name) => (name ?? "").trim()).filter((name) => name !== ""))];
}

export function courseSubjectNameOf(
  slug: string,
  fallbackTag: string,
  labels: ReadonlyMap<string, string>,
  domains: DomainSource | null,
): string {
  const name = shortName(labels.get(slug) || fallbackTag || slug);
  return subjectFor(slug, name, domains)?.title ?? name;
}

export function chatNameOf(
  slug: string,
  tag: string,
  lesson: string,
  topic: string,
  labels: ReadonlyMap<string, string>,
  domains: DomainSource | null,
): string {
  return courseChatName(courseSubjectNameOf(slug, tag, labels, domains), lesson, topic);
}

export type { NamedSubjectRow };
