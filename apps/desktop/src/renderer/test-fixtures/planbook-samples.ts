/**
 * Planbook fixtures for the skin contract test (design `?d=plan2`, week of
 * 11-06…11-12).
 *
 * Hand-built `PlanDay`/`PlanWeek` values mirroring the approved mock: C1 W1,
 * 离散 as the main course, C 语言 / 数据结构 as 带读, Epp as 自读, and a rest
 * Sunday. `todayCard` stays null here — the test slots in the skin's own
 * `ControlCard` where a sample needs one.
 */

import type { PlanbookProps } from "../skins/contract.js";
import type { PlanDay, PlanItem, PlanWeek } from "../core/board/planbook.js";
import { weekdayOf } from "../core/board/planbook.js";
import { strings } from "../core/strings.js";

const noop = (): void => undefined;
const TODAY = "2026-11-11";

function item(lane: PlanItem["lane"], text: string, mark: PlanItem["mark"], short = ""): PlanItem {
  return { lane, text, short, mark, slug: null, id: null };
}

function day(
  date: string,
  type: PlanDay["type"],
  items: PlanItem[] = [],
  ankiDue: number | null = null,
): PlanDay {
  return { date, weekday: weekdayOf(date), type, isToday: date === TODAY, items, ankiDue };
}

const SAMPLE_PLAN_WEEK: PlanWeek = {
  cycle: "C1",
  week: 1,
  start: "2026-11-06",
  end: "2026-11-12",
  days: [
    day("2026-11-06", "整合", [item("main", "C1 开始", "done")]),
    day("2026-11-07", "低强度", [item("main", "离散 D1 · Ch1 记号", "done", "离散 D1")]),
    day("2026-11-08", "休息"),
    day("2026-11-09", "深度", [
      item("main", "离散 D2 · Ch2 真值表", "done", "离散 D2"),
      item("self", "Epp §1.1–1.4 没读，顺到明天", "warn"),
    ]),
    day("2026-11-10", "深度", [
      item("main", "CTM D1 · Ch1 没学", "missed", "CTM D1 没学"),
      item("self", "Epp §1.1–1.4 没读，顺到明天", "warn"),
    ]),
    day(
      "2026-11-11",
      "深度",
      [
        item("main", "离散 D3 · Ch2 有效论证", "now", "离散 D3"),
        item("guide", "C 语言 D1 · Ch1 起步", "plan", "C 语言 D1"),
        item("self", "Epp §1.1–1.4 pp.1–9", "plan"),
      ],
      42,
    ),
    day("2026-11-12", "深度", [
      item("main", "CTM D1 · 概念阶梯", "plan", "CTM D1"),
      item("after", "Epp pp.…（D3 课上定）", "plan"),
      item("guide", "数据结构 D1 · §1.1–2", "plan", "数据结构 D1"),
      item("self", "Epp 下一段", "plan"),
    ]),
  ],
  goals: [
    {
      course: "ctm",
      name: "CTM",
      label: "周核实 W1 · 11-13（周五整合日）：能独立画出声明式模型的图",
      done: false,
    },
    { course: "epp", name: "离散", label: "本周不做周核实（你 11-06 定的）", done: true },
  ],
  overdue: [{ course: "ctm", name: "CTM", count: 2 }],
  reviewDate: "2026-11-13",
};

const BASE = {
  onView: noop,
  onPrev: noop,
  onNext: noop,
  onToday: noop,
  onPrint: noop,
  onOpenDay: noop,
  onOpenAnki: noop,
  error: null,
  day: null,
  week: null,
  month: null,
  todayCard: null,
  tomorrow: null,
  dayNote: strings.planbook.otherDayNote,
  todayDisabled: false,
};

export const SAMPLE_PLANBOOK_WEEK: PlanbookProps = {
  ...BASE,
  view: "week",
  label: "C1 W1 · 11-06 – 11-12",
  state: "ready",
  week: SAMPLE_PLAN_WEEK,
};
