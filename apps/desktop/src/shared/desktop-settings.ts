import { normalizeLearning, type LearningSettings } from "./learning-flow/settings.js";
import {
  normalizeBackgroundColor,
  normalizeBookShorts,
  normalizeCourseLessonSessions,
  normalizeCourseSessions,
  normalizeCourseStartedOn,
  normalizeDisabledSkills,
  normalizeSkinOptions,
} from "./settings-normalize.js";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * The font used for message body text.
 *
 * The chrome (menus, titles, buttons) and code/diagram blocks always keep the
 * skin's pixel fonts; only the reading column can switch to a system font.
 */
export type BodyFont = "pixel" | "hei" | "kai" | "song";

/** The body-font ids, in menu order. */
export const BODY_FONTS: BodyFont[] = ["pixel", "hei", "kai", "song"];

/** Runtime guard for a persisted `bodyFont` value. */
export function isBodyFont(value: unknown): value is BodyFont {
  return value === "pixel" || value === "hei" || value === "kai" || value === "song";
}

export interface CourseLessonSessions {
  day: string;
  lessons: Record<string, string>;
}

/**
 * User-visible desktop settings, persisted by the main process to
 * `~/.xuegen/desktop.json`. The renderer reads and writes them through the
 * preload bridge; it never touches the file.
 */
export interface DesktopSettings {
  /** Active skin id; an unknown id falls back to `bare` at load time. */
  skin: string;
  /** Message body font; the chrome and code stay pixel regardless. */
  bodyFont: BodyFont;
  /** Body text scale multiplier, kept within [`BODY_SCALE_MIN`, `BODY_SCALE_MAX`]. */
  bodyScale: number;
  /**
   * Per-skin appearance options, keyed by skin id then option key.
   *
   * A skin declares the keys it understands (Chicago uses `palette`); values are
   * plain strings so the settings file stays schema-light. Skins validate their
   * own keys, and a skin that has no options (e.g. `bare`) simply ignores the
   * field — the contract test still requires it to round-trip.
   */
  skinOptions: Record<string, Record<string, string>>;
  /**
   * Window background colour, mirrored from the active skin's paper colour.
   *
   * The main process uses it as the `BrowserWindow.backgroundColor` so a window
   * opens in the right colour and never flashes a default white before the
   * renderer paints. The renderer updates it (via IPC) whenever the palette
   * changes. Empty string means "no preference, use the built-in default".
   */
  windowBackground: string;
  /** Skills the user turned off; the agent excludes them from its command list. */
  disabledSkills: string[];
  /** The session file each course studies in, keyed by course slug. */
  courseSessions: Record<string, string>;
  /** 每本书一直用的会话文件，按书页 slug（shelf-1206 ②；不按天换）。 */
  bookSessions: Record<string, string>;
  /** 书页 slug → 书短名（会话列表、侧栏标题用；打开书的会话时记下）。 */
  bookShorts: Record<string, string>;
  /**
   * The local day (`YYYY-MM-DD`) each course was last opened, keyed by slug.
   *
   * Course sessions persist across days, so this is what tells 「回到这门课」 apart
   * from 「开始学习」: a course opened today switches back without sending an
   * opening message; one not yet opened today starts the day's lesson.
   */
  courseStartedOn: Record<string, string>;
  courseLessonSessions: Record<string, CourseLessonSessions>;
  /**
   * The day each course last had its 周核实 started (slug → YYYY-MM-DD).
   *
   * Legacy: 写完周核实时不再写这个值（做完以 Learning Record 的「完成：周核实Wn」为准，
   * 进行中看今天的会话），保留字段只为读入老 `desktop.json` 时不报错；normalize 会丢掉它。
   */
  verifiedOn?: Record<string, string>;
  /** The 总控 session file of each study cycle, keyed by cycle id (`C1`). */
  controlSessions: Record<string, string>;
  /** The local day (`YYYY-MM-DD`) the 总控 brief was last asked for, keyed by cycle id. */
  controlBriefOn: Record<string, string>;
  /** 总控「今天」下面是否显示「今天学过」一行（默认显示）。 */
  showStudied: boolean;
  learning: LearningSettings;
  /**
   * The `XUEGEN_TODAY` override (`YYYY-MM-DD`), injected by the main process on
   * `get` so the renderer can pin "today" before its first render.
   *
   * Runtime-only: it is never read from or written to the settings file, and
   * `set` drops it like any unknown key. Null (or absent) means the real clock.
   */
  todayOverride?: string | null;
}

/** The value range `bodyScale` is clamped to on write. */
export const BODY_SCALE_MIN = 0.75;
export const BODY_SCALE_MAX = 2;

/** The settings returned when the file is missing or invalid. */
export const DEFAULT_DESKTOP_SETTINGS: DesktopSettings = {
  // A fresh install opens Chicago: it is the designed, everyday skin. `bare` is
  // a reference/no-style fallback, still selectable but not the default.
  skin: "chicago",
  bodyFont: "pixel",
  // 24px is the default for a new install: 12px pixel body text was judged too
  // small for sustained reading (see docs/desktop/batch-reading-typography.md).
  bodyScale: 2,
  skinOptions: {},
  windowBackground: "",
  disabledSkills: [],
  courseSessions: {},
  // 每本书一直用的会话文件，以及它的书短名（会话列表、侧栏标题用）。
  bookSessions: {},
  bookShorts: {},
  courseStartedOn: {},
  courseLessonSessions: {},
  controlSessions: {},
  controlBriefOn: {},
  showStudied: true,
  learning: {},
};

/**
 * Runtime guard for a persisted settings object.
 *
 * The file can be hand-edited or left over from an older version, so the main
 * process validates it before use and the renderer validates what it receives.
 * Unknown keys are dropped; an out-of-range `bodyScale` is clamped, and the
 * nested `skinOptions` map is normalized key by key.
 */
export function isDesktopSettings(value: unknown): value is DesktopSettings {
  return isRecord(value) && typeof value.skin === "string" && typeof value.bodyScale === "number";
}

/** Coerce arbitrary parsed JSON into valid settings, falling back to defaults. */
export function normalizeDesktopSettings(value: unknown): DesktopSettings {
  if (!isDesktopSettings(value)) return { ...DEFAULT_DESKTOP_SETTINGS };
  const record = value as unknown as Record<string, unknown>;
  const skin = value.skin.trim() || DEFAULT_DESKTOP_SETTINGS.skin;
  const bodyFont = isBodyFont(record.bodyFont) ? record.bodyFont : DEFAULT_DESKTOP_SETTINGS.bodyFont;
  const bodyScale = Math.min(BODY_SCALE_MAX, Math.max(BODY_SCALE_MIN, value.bodyScale));
  return {
    skin,
    bodyFont,
    bodyScale,
    skinOptions: normalizeSkinOptions(record.skinOptions),
    windowBackground: normalizeBackgroundColor(record.windowBackground),
    disabledSkills: normalizeDisabledSkills(record.disabledSkills),
    courseSessions: normalizeCourseSessions(record.courseSessions),
    bookSessions: normalizeCourseSessions(record.bookSessions),
    bookShorts: normalizeBookShorts(record.bookShorts),
    courseStartedOn: normalizeCourseStartedOn(record.courseStartedOn),
    courseLessonSessions: normalizeCourseLessonSessions(record.courseLessonSessions),
    controlSessions: normalizeCourseSessions(record.controlSessions),
    controlBriefOn: normalizeCourseStartedOn(record.controlBriefOn),
    showStudied: record.showStudied !== false,
    learning: normalizeLearning(record.learning),
  };
}
