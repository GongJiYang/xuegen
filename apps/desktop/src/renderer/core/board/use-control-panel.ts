/**
 * The 总控 面板's data hook (design `?d=dash`, PANEL-PLAN).
 *
 * Assembles what the pure builders in `panel.ts` need from the resources the
 * control session already loads: the planbook's day and week (`usePlanbook`),
 * the overview (总进度 and the 周期 tile), the whole shelf, the cards and Anki
 * status, and the subjects (已登记没排). It adds no request of its own beyond
 * the shelf and overview the planbook does not load for every view.
 *
 * Every field is `null` until its source loads, which the skin renders as a
 * loading state. `today` comes from the caller so this hook never reads the
 * clock itself.
 */

import type { CardsStats, CycleOverview, ShelfListItem, StudiedSpan, SubjectsOverview } from "@shared/data-protocol.js";
import type { RoutineState } from "@shared/routine.js";
import { todayKey } from "../today.js";
import {
  courseShelfRows,
  panelTiles,
  shelfRows,
  unplannedMaterials,
  type CourseShelfRow,
  type PanelTile,
  type ShelfRow,
  type UnplannedMaterial,
} from "./panel.js";
import type { PlanDay, PlanWeek } from "./planbook.js";
import type { AsyncState } from "./state.js";
import { usePlanbook } from "./use-planbook.js";
import type { ShelfResource } from "./use-shelf.js";
import { shelfColorOrder, shelfWeekView, type ShelfWeekView } from "../shelf-week/view.js";
import type { CardsResource } from "./use-cards.js";
import type { BoardResource } from "./use-resource.js";
import type { RoutineController } from "./use-routine.js";

export interface ControlPanelData {
  tiles: PanelTile[];
  shelf: ShelfRow[] | null;
  /** 主课教材（跟课读）小节；加载中为 null。 */
  shelfCourse: CourseShelfRow[] | null;
  /** 书房块顶上「这周每天读多少页」；加载中 / 出错为 null（不画）。 */
  shelfWeek: ShelfWeekView | null;
  unplanned: UnplannedMaterial[] | null;
  overview: CycleOverview | null;
  cards: CardsStats | null;
  /** 每日必做: items, today's ticks and the last seven days (null while loading). */
  routine: RoutineState | null;
  /** Write one 每日必做 op (add / rename / days / move / remove / check). */
  onRoutineEdit: RoutineController["edit"];
  /** The day the 今天 block shows (the planbook's day view anchored on today). */
  day: PlanDay | null;
  week: PlanWeek | null;
}

export interface ControlPanelInput {
  shelf: ShelfResource;
  cards: CardsResource;
  routine: RoutineController;
  overview: BoardResource<CycleOverview>;
  subjects: BoardResource<SubjectsOverview>;
  /** Whether the open session is the 总控 one (no requests otherwise). */
  enabled: boolean;
  /** The date the 今天 block shows (a clicked cell), or null for today. */
  shownDay: string | null;
  /** Today's `sessions.studied` spans (the 周核实 cells' 进行中). */
  studied: StudiedSpan[];
  weekly?: boolean;
}

function readyValue<T>(state: AsyncState<T>): T | null {
  return state.status === "ready" ? state.value : null;
}

export function useControlPanel(input: ControlPanelInput): ControlPanelData {
  const today = todayKey();
  const weekly = input.weekly ?? true;
  const day = usePlanbook("day", today, input.enabled, input.studied, weekly);
  // A clicked cell's day loads on its own; today's day keeps feeding the tiles.
  const other = usePlanbook(
    "day",
    input.shownDay ?? today,
    input.enabled && input.shownDay !== null,
    input.studied,
    weekly,
  );
  const week = usePlanbook("week", today, input.enabled, input.studied, weekly);
  const shelfItems: ShelfListItem[] | null = readyValue(input.shelf.list.state);
  const overview = readyValue(input.overview.state);
  const routine: RoutineState | null = input.routine.state;
  const cards = readyValue(input.cards.stats.state);
  const subjects = readyValue(input.subjects.state);
  const dayValue =
    day.state.status === "ready" && day.state.value.view === "day" ? day.state.value.day : null;
  const weekValue =
    week.state.status === "ready" && week.state.value.view === "week" ? week.state.value.week : null;

  const tiles = panelTiles({
    today,
    overview,
    day: dayValue,
    week: weekValue,
    shelf: shelfItems,
    routine,
    cards,
    weekly,
  });
  const shelf =
    shelfItems !== null && overview !== null
      ? shelfRows({ today, shelf: shelfItems, overview, week: weekValue })
      : null;
  const shelfCourse =
    shelfItems !== null && overview !== null ? courseShelfRows(shelfItems) : null;
  const weekLoad = readyValue(input.shelf.week.state);
  const shelfWeek =
    weekLoad === null ? null : shelfWeekView(weekLoad, today, shelfColorOrder(shelfItems ?? []));
  const unplanned = subjects !== null ? unplannedMaterials(subjects) : null;
  const otherValue =
    other.state.status === "ready" &&
    other.state.value.view === "day" &&
    other.state.value.day.date === input.shownDay
      ? other.state.value.day
      : null;
  const shown = input.shownDay === null ? dayValue : otherValue;
  return {
    tiles,
    shelf,
    shelfCourse,
    shelfWeek,
    unplanned,
    overview,
    cards,
    routine,
    onRoutineEdit: input.routine.edit,
    day: shown,
    week: weekValue,
  };
}
