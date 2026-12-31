export type SubjectCreateRequest = { kind: "subject.create"; title: string };

export interface SubjectCreateResponseMap {
  "subject.create": { ok: true; id: string; title: string; created: boolean; jj?: string };
}
