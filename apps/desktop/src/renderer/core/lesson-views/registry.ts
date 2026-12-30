import { lessonViewStrings } from "./strings.js";

export type LessonViewId = "chat" | "canvas";
export type CanvasLayoutId = "scroll" | "board" | "mindmap";

export interface LessonLayoutInfo {
  id: CanvasLayoutId;
  name: string;
  description: string;
  ready: boolean;
}

export interface LessonViewInfo {
  id: LessonViewId;
  name: string;
  description: string;
  canDisable: boolean;
  layouts: readonly LessonLayoutInfo[];
}

export const LESSON_VIEWS: readonly LessonViewInfo[] = [
  {
    id: "chat",
    name: lessonViewStrings.views.chat.name,
    description: lessonViewStrings.views.chat.description,
    canDisable: false,
    layouts: [],
  },
  {
    id: "canvas",
    name: lessonViewStrings.views.canvas.name,
    description: lessonViewStrings.views.canvas.description,
    canDisable: true,
    layouts: [
      {
        id: "scroll",
        name: lessonViewStrings.layouts.scroll.name,
        description: lessonViewStrings.layouts.scroll.description,
        ready: true,
      },
      {
        id: "board",
        name: lessonViewStrings.layouts.board.name,
        description: lessonViewStrings.layouts.board.description,
        ready: false,
      },
      {
        id: "mindmap",
        name: lessonViewStrings.layouts.mindmap.name,
        description: lessonViewStrings.layouts.mindmap.description,
        ready: false,
      },
    ],
  },
];

export interface LessonViewPrefs {
  view: LessonViewId;
  layout: CanvasLayoutId;
  off: readonly LessonViewId[];
}

export const LESSON_VIEW_KEYS: { view: "lessonView"; layout: "lessonLayout"; off: "lessonViewsOff" } = {
  view: "lessonView",
  layout: "lessonLayout",
  off: "lessonViewsOff",
};

export function readLessonViewPrefs(options: Readonly<Record<string, string>>): LessonViewPrefs {
  const rawView = options[LESSON_VIEW_KEYS.view];
  const knownView = LESSON_VIEWS.find((entry) => entry.id === rawView);
  const off: LessonViewId[] = [];
  for (const part of (options[LESSON_VIEW_KEYS.off] ?? "").split(",")) {
    const id = part.trim();
    const known = LESSON_VIEWS.find((entry) => entry.id === id);
    if (known === undefined || !known.canDisable) continue;
    if (off.includes(known.id)) continue;
    off.push(known.id);
  }
  let view: LessonViewId = knownView?.id ?? "canvas";
  if (off.includes(view)) view = "chat";
  const rawLayout = options[LESSON_VIEW_KEYS.layout];
  const canvas = LESSON_VIEWS.find((entry) => entry.id === "canvas");
  const knownLayout = canvas?.layouts.find((entry) => entry.id === rawLayout);
  const layout: CanvasLayoutId = knownLayout?.ready === true ? knownLayout.id : "scroll";
  return { view, layout, off };
}

export const lessonCanvasEntry = { on: false };

export function activeLessonView(prefs: LessonViewPrefs, hasCards: boolean): LessonViewId {
  if (!lessonCanvasEntry.on) return "chat";
  if (!hasCards) return "chat";
  return prefs.view;
}
