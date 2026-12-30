import { createContext, type ReactElement, type ReactNode } from "react";
import type { NoticeItem } from "../contract.js";
import { strings } from "../../core/strings.js";
import { Notice } from "./slots.js";
import { useStudyRouteView, type StudyRouteView } from "./study-route.js";

export interface ComposerNotice {
  notice: NoticeItem;
  index: number;
  onDismissNotice(index: number): void;
}

export const ComposerNoticeContext = createContext<ComposerNotice | null>(null);

function shownNotice(notice: NoticeItem, studyRoute: StudyRouteView | null): NoticeItem {
  const stale = notice.staleCourse;
  if (stale === undefined) return notice;
  const text = stale.lessonDone
    ? strings.notice.staleCourseOnly(stale.day.slice(5), stale.subject)
    : strings.notice.staleCourseUnfinished(stale.day.slice(5), stale.subject);
  const run = (): void => {
    if (studyRoute?.openCanvas(stale.slug) === true) return;
    notice.action?.run();
  };
  return { ...notice, text, action: { label: strings.notice.staleCourseAction, run } };
}

export function BearNotices({
  notices,
  onDismissNotice,
  children,
}: {
  notices: NoticeItem[];
  onDismissNotice(index: number): void;
  children: ReactNode;
}): ReactElement {
  const studyRoute = useStudyRouteView();
  const shown = notices.map((notice) => shownNotice(notice, studyRoute));
  const inlineIndex = shown.findIndex((notice) => notice.aboveInput === true);
  const inlineNotice = inlineIndex === -1 ? undefined : shown[inlineIndex];
  const inline =
    inlineNotice === undefined ? null : { notice: inlineNotice, index: inlineIndex, onDismissNotice };
  const top = shown
    .map((notice, index) => ({ notice, index }))
    .filter(({ notice }) => notice.aboveInput !== true);
  return (
    <ComposerNoticeContext.Provider value={inline}>
      {top.length > 0 && (
        <div className="bear-notices">
          {top.map(({ notice, index }) => (
            <Notice key={`${index}-${notice.text}`} notice={notice} onDismiss={() => onDismissNotice(index)} />
          ))}
        </div>
      )}
      {children}
    </ComposerNoticeContext.Provider>
  );
}
