import { createContext, type ReactElement, type ReactNode } from "react";
import type { NoticeItem } from "../contract.js";
import { Notice } from "./slots.js";

export interface ComposerNotice {
  notice: NoticeItem;
  index: number;
  onDismissNotice(index: number): void;
}

export const ComposerNoticeContext = createContext<ComposerNotice | null>(null);

export function BearNotices({
  notices,
  onDismissNotice,
  children,
}: {
  notices: NoticeItem[];
  onDismissNotice(index: number): void;
  children: ReactNode;
}): ReactElement {
  const inlineIndex = notices.findIndex((notice) => notice.aboveInput === true);
  const inlineNotice = inlineIndex === -1 ? undefined : notices[inlineIndex];
  const inline =
    inlineNotice === undefined ? null : { notice: inlineNotice, index: inlineIndex, onDismissNotice };
  const top = notices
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
