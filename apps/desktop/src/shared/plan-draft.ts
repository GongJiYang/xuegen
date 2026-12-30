/**
 * 做计划 · 课程草稿（plan-map-1208 ②）：`plan-draft.mjs list|accept|drop --json`
 * 的输出与桌面请求。data-protocol.ts 已到行数上限，所以单放。
 */

export type PlanDraftPlace = "route" | "now" | "shelf";
export interface PlanDraftLesson { id: string; title: string; from: number; to: number; weight?: number }
export interface PlanDraftSubject { id: string; name: string; new: boolean; layer: string | null; why: string }
export interface PlanDraftReport {
  lessons: PlanDraftLesson[];
  weeks: number | null;
  problems: string[];
  dayProblems?: string[];
  oversize?: { label: string; weight: number }[];
}
/** One draft of `plan-draft.mjs list --json`；读坏的草稿只有 slug + error。 */
export type PlanDraft =
  | {
      slug: string;
      title: string;
      source: { type: "book" | "course" | "syllabus"; ref: string; shelf: string | null };
      subject: PlanDraftSubject;
      place: PlanDraftPlace;
      routeCycle: string | null;
      days: string[];
      deadline: string | null;
      gaps: string[];
      practice: "book" | "list" | "tutor" | null;
      report: PlanDraftReport;
    }
  | { slug: string; error: string };

export type PlanDraftRequest =
  | { kind: "plan.drafts"; today: string }
  | { kind: "plan.draftAccept"; slug: string; today: string }
  | { kind: "plan.draftDrop"; slug: string };

export interface PlanDraftResponseMap {
  "plan.drafts": PlanDraft[];
  "plan.draftAccept": { ok: true; slug: string; place: "route"; subject: string; lessons: number; jj: string };
  "plan.draftDrop": { ok: true; slug: string; dropped: boolean };
}
