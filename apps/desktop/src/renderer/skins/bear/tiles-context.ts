import { createContext } from "react";
import type { PanelTile } from "../../core/board/panel.js";
import type { SubjectPageProps } from "./subject-page.js";
import type { KeysTarget } from "./use-keys-focus.js";

/** 总控面板把统计数字发给侧栏（面板只在总控会话里挂着，侧栏记住最后一次）。 */
export const TilesSinkContext = createContext<((tiles: PanelTile[]) => void) | null>(null);

/** 总控面板把科目列表和「打开这一科」发给侧栏（科目文件夹的「在 X 里问」）。 */
export interface DomainsSink {
  domains: { id: string; title: string; courses?: string[]; former?: string[] }[];
  /** `question` is asked as the first thing in the 问答 session it opens. */
  open(id: string, question?: string): void;
  /** 书页 slug → 科目 id；没有科目为 null。侧栏据此把书的会话归到科目文件夹。 */
  bookSubjects: Record<string, string | null>;
}

export const DomainsSinkContext = createContext<((value: DomainsSink) => void) | null>(null);

/** 外壳给侧栏页用的跳转：打开科目页、回到总控对话（书房页「科目页 →」「和总控说 →」）。 */
export interface ShellNav {
  /** `tab` is the 科目页 tab to open on (问答会话的「知识点表 →」). */
  openSubject(id: string, tab?: SubjectPageProps["startTab"]): void;
  openChat(): void;
  askControl?(text: string): void;
  /** 书房「打开 →」：打开这本书一直用的会话（shelf-1206 ①）。 */
  openBook?(slug: string, short: string): void;
  openLearning?(): void;
  openKeys?(target?: KeysTarget): void;
}

export const ShellNavContext = createContext<ShellNav | null>(null);

export const KeysFocusContext = createContext(0);

export const KeysFocusTargetContext = createContext<KeysTarget | null>(null);

export const KeysFocusHandledContext = createContext(false);

export const KeysFocusMarkHandledContext = createContext<(count: number) => void>(() => undefined);

export const CourseSubjectContext = createContext<{ id: string; title: string } | null>(null);

export const CourseLessonContext = createContext<string | null>(null);

export function withDomain(sink: DomainsSink | null, id: string, title: string): DomainsSink | null {
  if (sink === null || sink.domains.some((domain) => domain.id === id)) return sink;
  return { ...sink, domains: [...sink.domains, { id, title, courses: [] }] };
}
