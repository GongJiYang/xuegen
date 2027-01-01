export interface SubjectStructureLesson {
  id: string;
  date: string;
  done: boolean;
}

export interface SubjectStructureSection {
  label: string;
  title: string;
  titleZh: string | null;
  state: "done" | "now" | "todo";
  lessons: SubjectStructureLesson[];
  plan: string[];
  concepts: string[];
}

export interface SubjectStructureChapter {
  label: string;
  title: string;
  titleZh: string | null;
  state: "done" | "now" | "todo";
  sections: SubjectStructureSection[];
}

export interface SubjectStructureConcept {
  title: string;
  definition: string | null;
  pages: string | null;
  learned: { lesson: string | null; date: string } | null;
  terms: { term: string; en: string | null }[];
  cards: number;
  pending: string[];
  deps: string[];
}

export interface SubjectStructure {
  subject: { id: string; title: string };
  course: { slug: string; title: string; book: string } | null;
  today: { lesson: string; date: string; content: string; plan: string[]; done: boolean } | null;
  chapters: SubjectStructureChapter[];
  concepts: Record<string, SubjectStructureConcept>;
}

export type SubjectStructureRequest = { kind: "subject.structure"; subject: string; today: string };

export interface SubjectStructureResponseMap {
  "subject.structure": SubjectStructure;
}

export type SubjectCreateRequest = { kind: "subject.create"; title: string };

export interface SubjectCreateResponseMap {
  "subject.create": { ok: true; id: string; title: string; created: boolean; jj?: string };
}

export interface CourseAliasChange {
  file: string;
  course: string;
  from: string;
  to: string;
  occurrence: number;
}

export interface SubjectRenameFormerRemoved {
  name: string;
  index: number;
}

export interface SubjectRenameFormer {
  hadFrontmatter: boolean;
  line: string | null;
  added: string[];
  removed: SubjectRenameFormerRemoved[];
}

export interface SubjectRenameName {
  title: string;
  short: string | null;
  shorts?: Record<string, string>;
  courseAliases?: CourseAliasChange[];
  former?: SubjectRenameFormer;
}

export interface SubjectRenameCanvas {
  id: string | null;
  changed: boolean;
  backup: string | null;
  error?: string;
}

export interface SubjectRenameResult {
  ok: true;
  id: string;
  changed: boolean;
  before: SubjectRenameName;
  after: SubjectRenameName;
  files: string[];
  backup: string | null;
  jj: string;
  canvas: SubjectRenameCanvas;
}

export type SubjectRenameRequest = {
  kind: "subject.rename";
  id: string;
  title: string;
  restore?: SubjectRenameName;
};

export interface SubjectRenameResponseMap {
  "subject.rename": SubjectRenameResult;
}

function isStringRecord(value: unknown): value is Record<string, string> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return false;
  return Object.values(value).every((item) => typeof item === "string");
}

function isCourseAliasChange(value: unknown): boolean {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return false;
  const record = value as Record<string, unknown>;
  return (
    Object.keys(record).every((key) => ["file", "course", "from", "to", "occurrence"].includes(key)) &&
    typeof record.file === "string" &&
    typeof record.course === "string" &&
    typeof record.from === "string" &&
    typeof record.to === "string" &&
    typeof record.occurrence === "number" &&
    Number.isInteger(record.occurrence) &&
    record.occurrence >= 1
  );
}

function isFormerRemoved(value: unknown): boolean {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return false;
  const record = value as Record<string, unknown>;
  return (
    Object.keys(record).every((key) => ["name", "index"].includes(key)) &&
    typeof record.name === "string" &&
    typeof record.index === "number" &&
    Number.isInteger(record.index) &&
    record.index >= 0
  );
}

function isRenameFormer(value: unknown): boolean {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return false;
  const record = value as Record<string, unknown>;
  return (
    Object.keys(record).every((key) => ["hadFrontmatter", "line", "added", "removed"].includes(key)) &&
    typeof record.hadFrontmatter === "boolean" &&
    (record.line === null || typeof record.line === "string") &&
    Array.isArray(record.added) &&
    record.added.every((item) => typeof item === "string") &&
    Array.isArray(record.removed) &&
    record.removed.every(isFormerRemoved)
  );
}

function isRenameName(value: unknown): value is SubjectRenameName {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return false;
  const record = value as Record<string, unknown>;
  if (
    !Object.keys(record).every((key) =>
      ["title", "short", "shorts", "courseAliases", "former"].includes(key),
    )
  ) {
    return false;
  }
  if (typeof record.title !== "string" || record.title.trim().length === 0 || record.title.length > 60) return false;
  if (!(record.short === null || typeof record.short === "string")) return false;
  if (record.shorts !== undefined && !isStringRecord(record.shorts)) return false;
  if (record.courseAliases !== undefined && (!Array.isArray(record.courseAliases) || !record.courseAliases.every(isCourseAliasChange))) return false;
  if (record.former !== undefined && !isRenameFormer(record.former)) return false;
  return true;
}

export function isSubjectRenameRequest(value: Record<string, unknown>): boolean {
  if (typeof value.id !== "string" || !/^[a-z0-9][a-z0-9-]*$/.test(value.id)) return false;
  if (typeof value.title !== "string" || value.title.trim().length === 0 || value.title.length > 60) return false;
  if (value.restore === undefined) return true;
  return isRenameName(value.restore);
}
