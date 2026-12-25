import type {
  AnkiStatus,
  CardsStats,
  CourseSummary,
  CycleDay,
  ReadingStats,
} from "@shared/data-protocol.js";
import type { AsyncState } from "../core/board/state.js";
import type { CourseTodayMap } from "../core/board/course-today.js";
import type { ResumePoint, TodayPlanItem } from "../core/today.js";

export interface TodayPanelProps {
  todayPlan: TodayPlanItem[];
  tomorrowPlan: TodayPlanItem[];
  readingDue: AsyncState<ReadingStats>;
  cards: AsyncState<CardsStats>;
  resume: ResumePoint | null;
  startedToday: Record<string, boolean>;
  cycleToday: AsyncState<CycleDay>;
  cycleTomorrow: AsyncState<CycleDay>;
  courses: AsyncState<CourseSummary[]>;
  anki: AsyncState<AnkiStatus>;
  courseToday?: CourseTodayMap | null;
  onStudyCourse(slug: string, lesson?: string): void;
  onVerifyCourse(slug: string): void;
  onOpenControl: (() => void) | null;
  onResume(): void;
  agentReady: boolean;
}
