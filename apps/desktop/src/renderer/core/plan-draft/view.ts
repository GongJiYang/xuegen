/**
 * 课程草稿卡（plan-map-1208 ②）：一份课程草稿 → 卡上的字。
 *
 * 数据：`plan.drafts`（`plan-draft.mjs list --json`，类型 `src/shared/plan-draft.ts`
 * 的 `PlanDraft`）。纯函数：不读时钟、不 import React / 皮肤 / client，
 * 皮肤只画返回的视图。读坏的草稿只出标题与错误。
 */

import type { PlanDraft, PlanDraftPlace } from "@shared/plan-draft.js";
import { planDraftStrings as s, WEEKDAY_LABEL } from "./strings.js";

export interface PlanPlaceChoice { place: PlanDraftPlace; title: string; line: string; accept: string }
export interface PlanLessonRow { id: string; title: string; pages: string }
export interface PlanDraftCardView {
  slug: string;
  heading: string;
  /** 读坏的草稿：错误文字；正常为 null（下面的字段都是空值）。 */
  broken: string | null;
  subject: string;
  subjectNote: string | null;
  why: string;
  choices: PlanPlaceChoice[];
  defaultPlace: PlanDraftPlace;
  draftPlace: PlanDraftPlace | null;
  lessons: string;
  lessonCount: number;
  lessonRows: PlanLessonRow[];
  schedule: (place: PlanDraftPlace) => string;
  problems: (place: PlanDraftPlace) => string[];
}

/** `["tue","thu"]` → 「周二、周四」；认不出的原样留着。 */
function daysText(days: string[]): string {
  return days.map((day) => WEEKDAY_LABEL[day] ?? day).join("、");
}

function brokenView(slug: string, error: string): PlanDraftCardView {
  return {
    slug,
    heading: s.heading(slug),
    broken: `${s.broken}：${error}`,
    subject: "",
    subjectNote: null,
    why: "",
    choices: [],
    defaultPlace: "now",
    draftPlace: null,
    lessons: "",
    lessonCount: 0,
    lessonRows: [],
    schedule: () => "",
    problems: () => [],
  };
}

export function planDraftCardView(draft: PlanDraft): PlanDraftCardView {
  if ("error" in draft) return brokenView(draft.slug, draft.error);

  const days = daysText(draft.days);
  const choices: PlanPlaceChoice[] = [];
  if (draft.routeCycle !== null) {
    choices.push({
      place: "route",
      title: s.placeRoute(draft.routeCycle),
      line: s.placeRouteLine,
      accept: s.acceptRoute,
    });
  }
  choices.push({ place: "now", title: s.placeNow, line: s.placeNowLine(days), accept: s.acceptNow });
  choices.push({ place: "shelf", title: s.placeShelf, line: s.placeShelfLine, accept: s.acceptShelf });

  const defaultPlace = choices.some((choice) => choice.place === draft.place) ? draft.place : "now";
  const lessons = s.lessons(draft.report.lessons.length) + (draft.gaps.length === 0 ? "" : s.gaps(draft.gaps.join("、")));

  const schedule = (place: PlanDraftPlace): string => {
    const base = place === "route" ? s.scheduleRoute(draft.routeCycle ?? "") : s.scheduleNow(days, draft.report.weeks);
    return draft.deadline === null ? base : base + s.deadline(draft.deadline.slice(5));
  };

  return {
    slug: draft.slug,
    heading: s.heading(draft.title),
    broken: null,
    subject: draft.subject.name,
    subjectNote: draft.subject.new ? s.newSubject(draft.subject.name) : null,
    why: draft.subject.why,
    choices,
    defaultPlace,
    draftPlace: draft.place,
    lessons,
    lessonCount: draft.report.lessons.length,
    lessonRows: draft.report.lessons.map((lesson) => ({
      id: lesson.id,
      title: lesson.title,
      pages: s.lessonPages(lesson.from, lesson.to),
    })),
    schedule,
    problems: (place) =>
      place === "now"
        ? draft.report.problems
        : draft.report.problems.filter((problem) => !(draft.report.dayProblems ?? []).includes(problem)),
  };
}
