import type { ToolId } from "../../skins/contract.js";
import type { SubjectsOverview } from "@shared/data-protocol.js";
import type { BoardResource } from "./use-resource.js";
import type { CardsResource } from "./use-cards.js";
import type { useChat } from "../chat/useChat.js";
import type { useRoutine } from "./use-routine.js";
import type { useReading } from "./use-reading.js";
import type { useCalendar } from "./use-calendar.js";
import type { CoursesResource } from "./use-courses.js";
import type { useControlFold } from "./use-control-fold.js";
import type { useControlSession } from "./use-control-session.js";
import type { CycleResource } from "./use-cycle.js";
import type { CourseTodayMap } from "./course-today.js";
import type { DomainSession } from "./use-domain-session.js";
import type { BookSession } from "../shelf-book/use-book-session.js";
import type { LearningSettings } from "@shared/learning-flow/settings.js";

export interface ControlPlanbookInput {
  cycle: CycleResource;
  reading: ReturnType<typeof useReading>;
  routine: ReturnType<typeof useRoutine>;
  controller: ReturnType<typeof useChat>;
  control: ReturnType<typeof useControlSession>;
  fold: ReturnType<typeof useControlFold>;
  courses: CoursesResource;
  calendar: ReturnType<typeof useCalendar>;
  cards: CardsResource;
  subjects: BoardResource<SubjectsOverview>;
  /** Start today's lesson (or the named lesson) of the named course. */
  studyCourse(slug: string, lesson?: string): void;
  /** `handleStartSession`: send `text` in the course's own session. */
  startSession(slug: string, text: string): void;
  openTool(tool: ToolId): void;
  setActiveCourse(slug: string | null): void;
  /** settings `showStudied` (whether the 总控「今天学过」row shows). */
  showStudied: boolean;
  learning?: LearningSettings;
  courseToday?: CourseTodayMap | null | undefined;
  /** The 领域 tab's subjects and opener: the 总控 panel's bottom row lists them. */
  domainSession: DomainSession;
  bookSession: Pick<BookSession, "openWith">;
}

