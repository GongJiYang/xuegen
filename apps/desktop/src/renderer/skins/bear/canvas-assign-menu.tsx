import { useEffect, useState, type JSX } from "react";
import {
  Content as PopoverContent,
  Portal as PopoverPortal,
  Root as Popover,
  Trigger as PopoverTrigger,
} from "@animate-ui/react/primitives/radix-ui/popover";
import type { CanvasFreeSection, CanvasLessonEntry } from "@shared/canvas-doc.js";
import type {
  CanvasSectionLessonOption,
  CanvasSectionLessonsResult,
} from "@shared/canvas-course.js";
import { extractSectionNumber } from "@shared/section-number.js";
import * as client from "../../core/client.js";
import { courseLineStrings } from "../../core/canvas/course-line.js";
import { courseLineMarks } from "../../core/canvas/course-line-rows.js";
import { todayKey } from "../../core/today.js";
import { useCourseMenuFocus } from "./canvas-course-menu-keyboard.js";
import { InlineText } from "./inline-text.js";

type AssignLoad =
  | { status: "loading" }
  | { status: "ready"; result: CanvasSectionLessonsResult }
  | { status: "error"; error: string };

interface OptionGroup {
  course: string;
  courseTitle: string;
  options: CanvasSectionLessonOption[];
}

export function assignTitleOf(label: string): string {
  const trimmed = label.trim();
  const number = extractSectionNumber(trimmed);
  const head = number === null ? trimmed : `§${number}`;
  return `${head} ${courseLineStrings.assignWhich}`;
}

function groupsOf(options: readonly CanvasSectionLessonOption[]): OptionGroup[] {
  const groups: OptionGroup[] = [];
  for (const option of options) {
    let group = groups.find((item) => item.course === option.course);
    if (group === undefined) {
      group = { course: option.course, courseTitle: option.courseTitle, options: [] };
      groups.push(group);
    }
    group.options.push(option);
  }
  return groups;
}

function dateLabelOf(date: string, today: string): string {
  if (date === "") return "";
  return date === today ? courseLineStrings.today : date.slice(5);
}

function OptionRow({
  option,
  partial,
  today,
  onPick,
}: {
  option: CanvasSectionLessonOption;
  partial: boolean;
  today: string;
  onPick: () => void;
}): JSX.Element {
  const mark = partial ? "partial" : "todo";
  const symbol = partial ? courseLineMarks.partial : courseLineMarks.todo;
  return (
    <button type="button" className="bear-course-menu-item" onClick={onPick}>
      <span className="bear-course-menu-mark" data-mark={mark}>
        {symbol}
      </span>
      <span className="bear-course-menu-id">{option.lesson}</span>
      <span className="bear-course-menu-topic">
        <InlineText text={option.topic} />
      </span>
      <span className="bear-course-menu-date">{dateLabelOf(option.date, today)}</span>
    </button>
  );
}

export function CourseAssignMenu({
  canvasId,
  free,
  primary,
  learningKey,
  lessons,
  onAssign,
  onSkip,
  disabled = false,
}: {
  canvasId: string;
  free: CanvasFreeSection;
  primary: boolean;
  learningKey: string | null;
  lessons?: Readonly<Record<string, CanvasLessonEntry>> | null | undefined;
  onAssign: (course: string, lesson: string) => void;
  onSkip: () => void;
  disabled?: boolean;
}): JSX.Element {
  const { open, setOpen, triggerRef, contentRef, close, moveFocus } = useCourseMenuFocus();
  const [load, setLoad] = useState<AssignLoad>({ status: "loading" });
  const [attempt, setAttempt] = useState(0);
  const title = assignTitleOf(free.label);
  const startLoad = (): void => {
    setLoad({ status: "loading" });
    setAttempt((value) => value + 1);
  };
  useEffect(() => {
    if (!open || attempt === 0) return;
    let cancelled = false;
    void client
      .data({
        kind: "canvas.sectionLessons",
        id: canvasId,
        material: free.material,
        section: free.section,
        today: todayKey(),
      })
      .then((reply) => {
        if (cancelled) return;
        if (reply.ok) setLoad({ status: "ready", result: reply.data });
        else setLoad({ status: "error", error: reply.error });
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        setLoad({ status: "error", error: error instanceof Error ? error.message : String(error) });
      });
    return () => {
      cancelled = true;
    };
  }, [open, attempt, canvasId, free.material, free.section]);
  const today = todayKey();
  const options = load.status === "ready" ? load.result.options : [];
  const groups = groupsOf(options);
  const multiCourse = groups.length > 1;
  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (next) startLoad();
      }}
    >
      <PopoverTrigger
        ref={triggerRef}
        className={`bear-btn ${primary ? "bear-btn-primary" : "bear-btn-secondary"}`}
        aria-haspopup="menu"
        aria-expanded={open}
        disabled={disabled}
      >
        {courseLineStrings.finish}
      </PopoverTrigger>
      <PopoverPortal>
        <PopoverContent
          ref={contentRef}
          className="bear-pop bear-course-menu"
          align="end"
          sideOffset={6}
          exitTransition={{ duration: 0 }}
          aria-label={title}
          onKeyDown={moveFocus}
        >
          <div className="bear-course-menu-group">
            <small>{title}</small>
            {load.status === "loading" && (
              <p className="bear-course-menu-status">{courseLineStrings.findingLesson}</p>
            )}
            {load.status === "error" && (
              <>
                <p className="bear-course-menu-status">{load.error}</p>
                <button type="button" className="bear-course-menu-item" onClick={startLoad}>
                  <span />
                  <span />
                  <span className="bear-course-menu-topic">{courseLineStrings.retry}</span>
                  <span />
                </button>
              </>
            )}
          </div>
          {load.status === "ready" &&
            groups.map((group) => (
              <div
                key={group.course}
                className="bear-course-menu-group"
                role="group"
                aria-label={multiCourse ? group.courseTitle : courseLineStrings.assignWhich}
              >
                {multiCourse && <small>{group.courseTitle}</small>}
                {group.options.map((option) => {
                  const key = `${option.course}/${option.lesson}`;
                  return (
                    <OptionRow
                      key={key}
                      option={option}
                      partial={learningKey === key || lessons?.[key] !== undefined}
                      today={today}
                      onPick={() => {
                        close();
                        onAssign(option.course, option.lesson);
                      }}
                    />
                  );
                })}
              </div>
            ))}
          <button
            type="button"
            className="bear-course-menu-item"
            onClick={() => {
              close();
              onSkip();
            }}
          >
            <span />
            <span />
            <span className="bear-course-menu-topic">{courseLineStrings.assignNone}</span>
            <span className="bear-course-menu-date">{courseLineStrings.progressUnchanged}</span>
          </button>
        </PopoverContent>
      </PopoverPortal>
    </Popover>
  );
}
