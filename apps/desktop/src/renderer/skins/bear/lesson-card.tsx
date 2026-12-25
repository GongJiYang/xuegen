import { useContext, type ReactElement } from "react";
import { lessonView } from "../../core/structure/lesson.js";
import { structureStrings } from "../../core/structure/strings.js";
import { useStructure } from "../../core/structure/use-structure.js";
import { StudyTabSwitchContext } from "./study-slot.js";
import { CourseLessonContext, CourseSubjectContext } from "./tiles-context.js";

export function LessonCard({
  subject,
}: {
  subject: { id: string; title: string };
}): ReactElement | null {
  const lesson = useContext(CourseLessonContext);
  const resource = useStructure(subject.id, lesson);
  const study = useContext(StudyTabSwitchContext);
  if (resource.state.status !== "ready") return null;
  const view = lessonView(resource.state.value);
  if (view === null) return null;
  return (
    <section className="bear-lesson-card bear-card bear-card--sm" aria-label={structureStrings.lessonTab}>
      <span>{view.summary}</span>
      {study !== null && (
        <button type="button" className="bear-btn bear-btn-ghost" onClick={() => study.open("lesson")}>
          {structureStrings.expand}
        </button>
      )}
    </section>
  );
}

export function LessonSlot(): ReactElement | null {
  const subject = useContext(CourseSubjectContext);
  if (subject === null) return null;
  return <LessonCard subject={subject} />;
}
