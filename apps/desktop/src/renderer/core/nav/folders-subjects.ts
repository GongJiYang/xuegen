import { shortName, subjectForCourse, subjectIdOf, type NamedSubjectRow } from "./name-match.js";

export { shortName };

export function lessonOnly(label: string): string {
  const cut = label.lastIndexOf(" ");
  return cut < 0 ? label : label.slice(cut + 1);
}

export function courseChatName(subjectName: string, lesson: string, topic: string): string {
  const base = `${subjectName} ${lesson}`.trim();
  return topic === "" ? base : `${base} · ${topic}`;
}

export interface SubjectMatch {
  id: string;
  title: string;
  courses?: readonly string[];
  former?: readonly string[];
}

export function subjectFor(
  slug: string,
  name: string,
  domains: { readonly domains: readonly NamedSubjectRow[] } | null,
): SubjectMatch | null {
  const found = subjectForCourse(slug, name, domains);
  if (found === null) return null;
  return {
    id: subjectIdOf(found),
    title: found.title,
    ...(found.courses === undefined ? {} : { courses: found.courses }),
    ...(found.former === undefined ? {} : { former: found.former }),
  };
}
