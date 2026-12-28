import {
  useEffect,
  useRef,
  useState,
  type JSX,
  type KeyboardEvent as ReactKeyboardEvent,
} from "react";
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
  const [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const contentRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      event.stopPropagation();
      setOpen(false);
      triggerRef.current?.focus();
    };
    document.addEventListener("keydown", onKeyDown, true);
    return () => document.removeEventListener("keydown", onKeyDown, true);
  }, [open]);
  useEffect(() => {
    if (!open) return;
    const first = contentRef.current?.querySelector<HTMLButtonElement>("button:not(:disabled)");
    first?.focus();
  }, [open]);
  const close = (): void => {
    setOpen(false);
    triggerRef.current?.focus();
  };
  const moveFocus = (event: ReactKeyboardEvent<HTMLDivElement>): void => {
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      close();
      return;
    }
    if (event.key !== "ArrowDown" && event.key !== "ArrowUp" && event.key !== "Home" && event.key !== "End") {
      return;
    }
    const buttons = Array.from(
      event.currentTarget.querySelectorAll<HTMLButtonElement>("button:not(:disabled)"),
    );
    if (buttons.length === 0) {
      event.preventDefault();
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    const current = buttons.indexOf(document.activeElement as HTMLButtonElement);
    if (event.key === "Home") {
      buttons[0]?.focus();
      return;
    }
    if (event.key === "End") {
      buttons[buttons.length - 1]?.focus();
      return;
    }
    if (event.key === "ArrowDown") {
      buttons[current < 0 ? 0 : (current + 1) % buttons.length]?.focus();
      return;
    }
    buttons[current < 0 ? buttons.length - 1 : (current - 1 + buttons.length) % buttons.length]?.focus();
  };
  const course = line.menu.find((item) => item.slug === line.course.slug) ?? line.menu[0];
  const currentLessonId = line.lesson?.id ?? null;
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        ref={triggerRef}
        className="bear-btn bear-btn-secondary bear-course-line-switch"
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
