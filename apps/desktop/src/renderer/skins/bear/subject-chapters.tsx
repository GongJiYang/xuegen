/** 科目页「章节」页签：一章一行，点开是节、课次、知识点与课后读。 */

import { Fragment, useState, type ReactElement } from "react";
import { chapterSkip } from "../../core/subject/chapter-skip.js";
import { pageLabel } from "../../core/subject/page-ranges.js";
import { subjectStrings } from "../../core/subject/strings.js";
import type {
  CourseOutline,
  LessonMark,
  OutlineChapter,
  OutlineSection,
} from "../../core/subject/outline-view.js";
import { useStudyRouteView } from "./study-route.js";

function chapterKey(course: CourseOutline, chapter: OutlineChapter): string {
  return `${course.slug}|${chapter.label}`;
}

function defaultOpen(courses: CourseOutline[]): string | null {
  for (const course of courses) {
    const partial = course.chapters.find((chapter) => chapter.state === "partial");
    if (partial !== undefined) return chapterKey(course, partial);
  }
  for (const course of courses) {
    const planned = course.chapters.find((chapter) => chapter.state === "planned");
    if (planned !== undefined) return chapterKey(course, planned);
  }
  return null;
}

function markText(mark: LessonMark): string {
  if (mark.state === "done") return subjectStrings.lessonDone(mark.id, mark.dateLabel);
  if (mark.state === "partial") return `◐ ${subjectStrings.lessonPartial(mark.id)}`;
  return subjectStrings.lessonPlanned(mark.id, mark.dateLabel);
}

function Bar({ chapter }: { chapter: OutlineChapter }): ReactElement {
  const total = chapter.to - chapter.from + 1;
  const done = total > 0 ? Math.min(1, chapter.donePages / total) : 0;
  const warn = chapter.state === "partial" ? (1 - done) * 0.25 : 0;
  return (
    <span className="bear-sp-bar" aria-hidden="true">
      <span className="bear-sp-bar-done" style={{ width: `${done * 100}%` }} />
      {warn > 0 && <span className="bear-sp-bar-warn" style={{ width: `${warn * 100}%` }} />}
    </span>
  );
}

function LessonMarkView(props: {
  mark: LessonMark;
  course: CourseOutline;
  agentReady: boolean;
  onStudyLesson?: ((slug: string, lessonId: string) => void) | undefined;
}): ReactElement {
  const { mark, course, agentReady, onStudyLesson } = props;
  const studyRoute = useStudyRouteView();
  if (mark.state === "done" || course.archived === true) {
    return <span className={`bear-sp-mark is-${mark.state}`}>{markText(mark)}</span>;
  }
  const label = studyRoute?.labelOf(course.slug, mark.id, subjectStrings.studyLesson) ?? subjectStrings.studyLesson;
  return (
    <button
      type="button"
      className={`bear-sp-lesson is-${mark.state}`}
      disabled={!agentReady || onStudyLesson === undefined}
      onClick={() => {
        if (studyRoute?.study(course.slug, mark.id) === true) return;
        onStudyLesson?.(course.slug, mark.id);
      }}
    >
      <span className={`bear-sp-mark is-${mark.state}`}>{markText(mark)}</span>
      <span className="bear-sp-go">{label}</span>
    </button>
  );
}

function SectionRow(props: {
  section: OutlineSection;
  course: CourseOutline;
  agentReady: boolean;
  onStudyLesson?: ((slug: string, lessonId: string) => void) | undefined;
  onOpenConcept(path: string): void;
}): ReactElement {
  const { section, course, agentReady, onStudyLesson, onOpenConcept } = props;
  return (
    <div className="bear-sp-sec">
      <span
        className="bear-sp-sec-title"
        title={`${section.label} ${section.title}`.trim()}
      >
        <span className="bear-sp-sec-label">{section.label}</span>
        <span className="bear-sp-sec-name">{section.title}</span>
      </span>
      <span className="bear-sp-sec-pp">
        {section.from > 0 ? pageLabel(section.from, section.to) : ""}
      </span>
      <span className="bear-sp-sec-lessons">
        {section.lessons.map((mark) => (
          <Fragment key={mark.id}>
            <LessonMarkView
              mark={mark}
              course={course}
              agentReady={agentReady}
              onStudyLesson={onStudyLesson}
            />
          </Fragment>
        ))}
      </span>
      <div className="bear-sp-sec-right">
        {section.concepts.map((chip) => (
          <button
            key={chip.path}
            type="button"
            className="bear-chip bear-sp-kp"
            onClick={() => onOpenConcept(chip.path)}
          >
            <span>{chip.title}</span>
            <em>{chip.pages}</em>
          </button>
        ))}
        {section.afterReads.map((afterRead) => (
          <p key={afterRead.index} className="bear-sp-read">
            <span aria-hidden="true">{afterRead.done ? "☑" : "☐"}</span>{" "}
            {subjectStrings.afterRead(afterRead.pages, afterRead.date.slice(5))}
          </p>
        ))}
      </div>
    </div>
  );
}

function ChapterCard(props: {
  course: CourseOutline;
  chapter: OutlineChapter;
  open: boolean;
  onToggle(): void;
  agentReady: boolean;
  onStudyLesson?: ((slug: string, lessonId: string) => void) | undefined;
  onOpenConcept(path: string): void;
}): ReactElement {
  const { course, chapter, open, onToggle, agentReady, onStudyLesson, onOpenConcept } = props;
  const mark = chapterSkip(course, chapter);
  const head = (
    <>
      <span className="bear-sp-ch-label">{chapter.label}</span>
      <span className="bear-sp-ch-title">{chapter.title}</span>
      <span className="bear-sp-ch-pp">
        {chapter.from > 0 ? pageLabel(chapter.from, chapter.to) : ""}
      </span>
      <Bar chapter={chapter} />
      <span
        className={`bear-sp-status is-${chapter.state}${mark?.kind === "unplanned" ? " is-unplanned" : ""}`}
      >
        {mark !== null ? mark.text : chapter.status}
      </span>
    </>
  );
  if (mark?.kind === "skip") {
    return (
      <div className="bear-sp-ch bear-card bear-card--flush is-skip" data-chapter={chapter.label}>
        <div className="bear-sp-ch-head">{head}</div>
      </div>
    );
  }
  return (
    <div
      className={`bear-sp-ch bear-card bear-card--flush${mark?.kind === "unplanned" ? " is-unplanned" : ""}`}
      data-chapter={chapter.label}
      data-open={open ? "true" : undefined}
    >
      <button type="button" className="bear-sp-ch-head" aria-expanded={open} onClick={onToggle}>
        {head}
      </button>
      {open && (
        <div className="bear-sp-secs">
          {chapter.sections.map((section) => (
            <SectionRow
              key={section.label}
              section={section}
              course={course}
              agentReady={agentReady}
              onStudyLesson={onStudyLesson}
              onOpenConcept={onOpenConcept}
            />
          ))}
        </div>
      )}
    </div>
  );
}

export function SubjectChapters(props: {
  courses: CourseOutline[];
  agentReady?: boolean | undefined;
  onStudyLesson?: ((slug: string, lessonId: string) => void) | undefined;
  onOpenConcept(path: string): void;
}): ReactElement {
  const { courses, agentReady = true, onStudyLesson, onOpenConcept } = props;
  const [picked, setPicked] = useState<string | null | undefined>(undefined);
  const byDefault = defaultOpen(courses);
  const openKey = picked === undefined ? byDefault : picked;
  return (
    <div className="bear-sp-chapters">
      {courses.map((course) => (
        <section key={course.slug} className="bear-sp-course">
          {courses.length > 1 && <h4 className="bear-sp-ch-course">{course.title}</h4>}
          <p className="bear-sp-summary">{course.summary}</p>
          {course.chapters.map((chapter) => {
            const key = chapterKey(course, chapter);
            return (
              <ChapterCard
                key={key}
                course={course}
                chapter={chapter}
                open={openKey === key}
                onToggle={() => setPicked(openKey === key ? "" : key)}
                agentReady={agentReady}
                onStudyLesson={onStudyLesson}
                onOpenConcept={onOpenConcept}
              />
            );
          })}
        </section>
      ))}
    </div>
  );
}
