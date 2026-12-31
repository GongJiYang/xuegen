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
