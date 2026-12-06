/** 科目页「章节」页签：一章一行，点开是节、课次、知识点与课后读。 */

import { Fragment, useState, type ReactElement } from "react";
import { compactStrings } from "../../core/course-compact/strings.js";
import { aheadLesson } from "../../core/subject/outline-view.js";
import { pageLabel } from "../../core/subject/page-ranges.js";
import { subjectStrings } from "../../core/subject/strings.js";
import type {
  CourseOutline,
  LessonMark,
  OutlineChapter,
  OutlineSection,
} from "../../core/subject/outline-view.js";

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

function skipOf(course: CourseOutline, chapter: OutlineChapter): string | null {
  if (chapter.state !== "none") return null;
  return (
    course.skips.find(
      (skip) => skip.title === chapter.label || skip.title.startsWith(`${chapter.label} `),
    )?.dest ?? null
  );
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

function SectionRow(props: {
  section: OutlineSection;
  course: CourseOutline;
  ahead: string | null;
  onStudyAhead?: ((slug: string, lessonId: string) => void) | undefined;
  onOpenConcept(path: string): void;
}): ReactElement {
  const { section, course, ahead, onStudyAhead, onOpenConcept } = props;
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
            <span className={`bear-sp-mark is-${mark.state}`}>{markText(mark)}</span>
            {mark.id === ahead && onStudyAhead !== undefined && (
              <button
                type="button"
                className="bear-sp-ahead"
                onClick={() => onStudyAhead(course.slug, mark.id)}
              >
                {compactStrings.studyAhead}
              </button>
            )}
          </Fragment>
        ))}
      </span>
      <div className="bear-sp-sec-right">
        {section.concepts.map((chip) => (
          <button
            key={chip.path}
            type="button"
            className="bear-sp-kp"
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
  ahead: string | null;
  open: boolean;
  onToggle(): void;
  onStudyAhead?: ((slug: string, lessonId: string) => void) | undefined;
  onOpenConcept(path: string): void;
}): ReactElement {
  const { course, chapter, ahead, open, onToggle, onStudyAhead, onOpenConcept } = props;
  const skipped = skipOf(course, chapter);
  const head = (
    <>
      <span className="bear-sp-ch-label">{chapter.label}</span>
      <span className="bear-sp-ch-title">{chapter.title}</span>
      <span className="bear-sp-ch-pp">
        {chapter.from > 0 ? pageLabel(chapter.from, chapter.to) : ""}
      </span>
      <Bar chapter={chapter} />
      <span className={`bear-sp-status is-${chapter.state}`}>
        {skipped !== null ? subjectStrings.skip(skipped) : chapter.status}
      </span>
    </>
  );
  if (skipped !== null) {
    return (
      <div className="bear-sp-ch is-skip" data-chapter={chapter.label}>
        <div className="bear-sp-ch-head">{head}</div>
      </div>
    );
  }
  return (
    <div className="bear-sp-ch" data-chapter={chapter.label} data-open={open ? "true" : undefined}>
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
              ahead={ahead}
              onStudyAhead={onStudyAhead}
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
  today: string;
  onStudyAhead?: ((slug: string, lessonId: string) => void) | undefined;
  onOpenConcept(path: string): void;
}): ReactElement {
  const { courses, today, onStudyAhead, onOpenConcept } = props;
  const [picked, setPicked] = useState<string | null | undefined>(undefined);
  const byDefault = defaultOpen(courses);
  const openKey = picked === undefined ? byDefault : picked;
  return (
    <div className="bear-sp-chapters">
      {courses.map((course) => (
        <section key={course.slug} className="bear-sp-course">
          {courses.length > 1 && <h4 className="bear-sp-ch-course">{course.title}</h4>}
          <p className="bear-sp-summary">{course.summary}</p>
          {(() => {
            const ahead = aheadLesson(course, today);
            return course.chapters.map((chapter) => {
              const key = chapterKey(course, chapter);
              return (
                <ChapterCard
                  key={key}
                  course={course}
                  chapter={chapter}
                  ahead={ahead}
                  open={openKey === key}
                  onToggle={() => setPicked(openKey === key ? "" : key)}
                  onStudyAhead={onStudyAhead}
                  onOpenConcept={onOpenConcept}
                />
              );
            });
          })()}
        </section>
      ))}
    </div>
  );
}
