import type { JSX } from "react";
import {
  Content as PopoverContent,
  Portal as PopoverPortal,
  Root as Popover,
  Trigger as PopoverTrigger,
} from "@animate-ui/react/primitives/radix-ui/popover";
import {
  courseLineStrings,
  type CourseLine,
  type CourseLineLesson,
} from "../../core/canvas/course-line.js";
import { useCourseMenuFocus } from "./canvas-course-menu-keyboard.js";
import { InlineText } from "./inline-text.js";

function MenuLesson({
  lesson,
  current,
  onPick,
}: {
  lesson: CourseLineLesson;
  current: boolean;
  onPick: (lessonId: string) => void;
}): JSX.Element {
  return (
    <button
      type="button"
      className="bear-course-menu-item"
      aria-current={current ? "true" : undefined}
      onClick={() => onPick(lesson.id)}
    >
      <span className="bear-course-menu-mark" data-mark={lesson.mark}>
        {lesson.symbol}
      </span>
      <span className="bear-course-menu-id">{lesson.id}</span>
      <span className="bear-course-menu-topic">
        <InlineText text={lesson.topic} />
      </span>
      <span className="bear-course-menu-date">{lesson.dateLabel}</span>
    </button>
  );
}

export function CourseSwitchMenu({
  line,
  onSelectCourse,
  onSelectLesson,
}: {
  line: CourseLine;
  onSelectCourse: (courseSlug: string) => void;
  onSelectLesson: (courseSlug: string, lessonId: string) => void;
}): JSX.Element {
  const { open, setOpen, triggerRef, contentRef, close, moveFocus } = useCourseMenuFocus();
  const course = line.menu.find((item) => item.slug === line.course.slug) ?? line.menu[0];
  const currentLessonId = line.lesson?.id ?? null;
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        ref={triggerRef}
        className="bear-btn bear-btn-ghost bear-course-line-switch"
        aria-haspopup="menu"
        aria-expanded={open}
      >
        {courseLineStrings.switchLesson}
      </PopoverTrigger>
      <PopoverPortal>
        <PopoverContent
          ref={contentRef}
          className="bear-pop bear-course-menu"
          align="end"
          sideOffset={6}
          exitTransition={{ duration: 0 }}
          aria-label={courseLineStrings.switchLesson}
          onKeyDown={moveFocus}
        >
          {line.menu.length > 1 && (
            <div className="bear-course-menu-courses">
              {line.menu.map((item) => (
                <button
                  key={item.slug}
                  type="button"
                  className="bear-course-menu-course"
                  aria-pressed={item.slug === line.course.slug}
                  onClick={() => onSelectCourse(item.slug)}
                >
                  {item.title}
                </button>
              ))}
            </div>
          )}
          {course !== undefined && (
            <>
              <div
                className="bear-course-menu-group"
                role="group"
                aria-label={courseLineStrings.unlearnedGroup}
              >
                <small>{courseLineStrings.unlearnedGroup}</small>
                {course.unlearned.map((lesson) => (
                  <MenuLesson
                    key={lesson.id}
                    lesson={lesson}
                    current={line.course.slug === course.slug && currentLessonId === lesson.id}
                    onPick={(lessonId) => {
                      close();
                      onSelectLesson(course.slug, lessonId);
                    }}
                  />
                ))}
              </div>
              <div
                className="bear-course-menu-group"
                role="group"
                aria-label={courseLineStrings.learnedGroup}
              >
                <small>{courseLineStrings.learnedGroup}</small>
                {course.learned.map((lesson) => (
                  <MenuLesson
                    key={lesson.id}
                    lesson={lesson}
                    current={line.course.slug === course.slug && currentLessonId === lesson.id}
                    onPick={(lessonId) => {
                      close();
                      onSelectLesson(course.slug, lessonId);
                    }}
                  />
                ))}
              </div>
            </>
          )}
        </PopoverContent>
      </PopoverPortal>
    </Popover>
  );
}
