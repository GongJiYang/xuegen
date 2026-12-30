/**
 * 科目页 (subject-page-1206 ②③): the subject's chapters, concepts, its 领域
 * questions, and the materials of each course. The sidebar opens it by folder
 * name; this page owns its four tabs and reads one subject at a time.
 */

import { useState, type ReactElement, type ReactNode } from "react";
import { useDomain } from "../../core/board/use-domain.js";
import { askSuggestions, glossaryTerms } from "../../core/domain/ask-intro.js";
import { askStrings } from "../../core/domain/ask-strings.js";
import { subjectStrings } from "../../core/subject/strings.js";
import { lectureStrings } from "../../core/lectures/strings.js";
import { structureStrings } from "../../core/structure/strings.js";
import { useSubjectOutline } from "../../core/subject/use-subject-outline.js";
import type { SubjectOutlineView } from "../../core/subject/outline-view.js";
import { todayKey } from "../../core/today.js";
import { SubjectChapters } from "./subject-chapters.js";
import { SubjectConcepts } from "./subject-concepts.js";
import { SubjectStructureTab } from "./subject-structure-tab.js";
import { LecturesTab } from "./subject-lectures.js";
import { SubjectCanvasAction } from "./subject-canvas-action.js";
import type { CanvasFromCourseResult } from "@shared/canvas-course.js";
import { studyRouteStrings } from "../../core/board/study-route.js";
import { useStudyRouteView } from "./study-route.js";

type Tab = "chapters" | "concepts" | "structure" | "lectures" | "ask" | "materials";

export interface SubjectPageProps {
  subjectId: string;
  title: string;
  /** Ask `question` in this subject's 问答 session; without one, only open it. */
  onAsk(question?: string): void;
  askSessions: { file: string; title: string; time: string; date: string }[];
  onPickSession(file: string): void;
  onContinue(slug: string): void;
  onStudyLesson?(slug: string, lessonId: string): void;
  agentReady?: boolean | undefined;
  /** 勾选原文后「整理成讲义」：把这句提示词发进这门课的会话。 */
  onLectureNotes(slug: string, text: string): void;
  onOpenShelf(): void;
  /** 打开时先停在哪个页签（问答会话「知识点表 →」用）。 */
  startTab?: "chapters" | "concepts" | "structure" | "lectures" | "ask" | "materials";
  renderMarkdown(markdown: string): ReactNode;
  onOpenCanvas?: ((id: string) => void) | undefined;
  onCanvasPlaced?: ((result: CanvasFromCourseResult) => void) | undefined;
}

function loadingLine(state: "loading" | "error"): ReactElement {
  return (
    <p className="bear-muted">
      {state === "loading" ? subjectStrings.loading : subjectStrings.failed}
    </p>
  );
}

/** 「今天 10:12」 for today's row, 「12-04 21:30」 for any other day. */
function when(session: SubjectPageProps["askSessions"][number]): string {
  return subjectStrings.askWhen(session.date === todayKey(), session.date, session.time);
}

function AskTab(props: {
  title: string;
  suggestions: string[];
  onAsk(question: string): void;
  askSessions: SubjectPageProps["askSessions"];
  onPickSession(file: string): void;
}): ReactElement {
  const [text, setText] = useState("");
  const placeholder = askStrings.placeholder(props.title);
  return (
    <div className="bear-sp-ask">
      <form
        className="bear-sp-askbox"
        onSubmit={(event) => {
          event.preventDefault();
          const question = text.trim();
          if (question === "") return;
          props.onAsk(question);
          setText("");
        }}
      >
        <input
          className="bear-input bear-sp-askinput"
          value={text}
          onChange={(event) => setText(event.target.value)}
          placeholder={placeholder}
          aria-label={placeholder}
        />
        <button type="submit" className="bear-btn bear-btn-primary bear-btn--md" disabled={text.trim() === ""}>
          {subjectStrings.askSend}
        </button>
      </form>
      <p className="bear-sp-ask-intro">{subjectStrings.askIntro}</p>
      {props.suggestions.length > 0 && (
        <div className="bear-ask-chips bear-sp-ask-chips">
          {props.suggestions.map((suggestion) => (
            <button
              key={suggestion}
              type="button"
              className="bear-chip bear-ask-chip"
              onClick={() => props.onAsk(suggestion)}
            >
              {suggestion}
            </button>
          ))}
        </div>
      )}
      {props.askSessions.length > 0 && (
        <>
          <p className="bear-sp-ask-sec">{subjectStrings.askedBefore}</p>
          <ul className="bear-sp-sessions">
            {props.askSessions.map((session) => (
              <li key={session.file}>
                <button type="button" className="bear-sp-session" onClick={() => props.onPickSession(session.file)}>
                  <span className="bear-sp-session-time">{when(session)}</span>
                  <span className="bear-sp-session-title">{session.title}</span>
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}

function MaterialsTab(props: {
  view: SubjectOutlineView;
  onOpenShelf(): void;
}): ReactElement {
  return (
    <ul className="bear-sp-materials">
      {props.view.courses.map((course) => (
        <li key={course.slug} className="bear-sp-material">
          <span className="bear-sp-material-name">{course.title}</span>
          <span className="bear-sp-material-book">
            {course.bookTitle ?? subjectStrings.noTextbook}
          </span>
          <button type="button" className="bear-link bear-sp-shelf" onClick={props.onOpenShelf}>
            {subjectStrings.shelf}
          </button>
        </li>
      ))}
    </ul>
  );
}

export function SubjectPage(props: SubjectPageProps): ReactElement {
  const resource = useSubjectOutline(props.subjectId);
  const domain = useDomain(props.subjectId);
  const studyRoute = useStudyRouteView();
  const [tab, setTab] = useState<Tab>(props.startTab ?? "chapters");
  const view = resource.state.status === "ready" ? resource.state.value : null;
  const course = view?.courses[0];
  const headerRoute = course === undefined || studyRoute === null ? null : studyRoute.routeOf(course.slug);
  const continueLesson = headerRoute?.kind === "canvas" ? headerRoute.lessonId : (course?.next?.id ?? null);
  const continueLabel =
    headerRoute?.kind === "open"
      ? studyRouteStrings.open
      : headerRoute?.kind === "canvas"
        ? headerRoute.studying
          ? studyRouteStrings.subjectContinueAgain(headerRoute.lessonId)
          : studyRouteStrings.subjectContinue(headerRoute.lessonId)
        : headerRoute?.kind === "old" && headerRoute.opened
          ? `接着上完 ${headerRoute.lessonId ?? ""} →`
          : continueLesson === null
            ? null
            : `${subjectStrings.continue} ${continueLesson} →`;
  const continueLink =
    course === undefined || continueLabel === null ? null : (
      <button type="button" className="bear-link bear-link--md bear-sp-continue" onClick={() => props.onContinue(course.slug)}>
        {continueLabel}
      </button>
    );
  const glossary = domain?.glossary ?? null;
  const suggestions =
    glossary === null || glossary === "failed" ? [] : askSuggestions(glossaryTerms(glossary));

  const openConcept = (path: string): void => {
    setTab("concepts");
    if (domain === null) return;
    for (const section of domain.sections) {
      const entry = section.entries.find(
        (candidate) => candidate.kind === "page" && candidate.path === path,
      );
      if (entry !== undefined) {
        domain.openPage(entry, section.label);
        return;
      }
    }
  };

  const tabs: { id: Tab; label: string }[] = [
    { id: "chapters", label: subjectStrings.tabs.chapters },
    {
      id: "concepts",
      label:
        view !== null && view.concepts.length > 0
          ? `${subjectStrings.tabs.concepts} ${view.concepts.length}`
          : subjectStrings.tabs.concepts,
    },
    { id: "structure", label: structureStrings.tab },
    { id: "lectures", label: lectureStrings.tab },
    { id: "ask", label: subjectStrings.tabs.ask },
    { id: "materials", label: subjectStrings.tabs.materials },
  ];

  let body: ReactNode;
  if (resource.state.status !== "ready") {
    body = loadingLine(resource.state.status);
  } else if (view === null || view.courses.length === 0) {
    body = <p className="bear-muted">{subjectStrings.noCourse}</p>;
  } else if (tab === "chapters") {
    body = (
      <SubjectChapters
        courses={view.courses}
        onOpenConcept={openConcept}
        onStudyLesson={props.onStudyLesson}
        agentReady={props.agentReady}
      />
    );
  } else if (tab === "concepts") {
    body =
      domain === null ? (
        <p className="bear-muted">{subjectStrings.noCourse}</p>
      ) : (
        <SubjectConcepts rows={view.concepts} domain={domain} onAsk={props.onAsk} renderMarkdown={props.renderMarkdown} />
      );
  } else if (tab === "structure") {
    body = (
      <SubjectStructureTab
        subject={props.subjectId}
        onOpenConcept={openConcept}
        onAsk={props.onAsk}
      />
    );
  } else if (tab === "lectures") {
    const courseTitles: Record<string, string> = {};
    for (const item of view.courses) courseTitles[item.slug] = item.title;
    body = (
      <LecturesTab
        subjectId={props.subjectId}
        courseTitles={courseTitles}
        onLectureNotes={props.onLectureNotes}
        renderMarkdown={props.renderMarkdown}
      />
    );
  } else if (tab === "ask") {
    body = (
      <AskTab
        title={props.title}
        suggestions={suggestions}
        onAsk={(question) => props.onAsk(question)}
        askSessions={props.askSessions}
        onPickSession={props.onPickSession}
      />
    );
  } else {
    body = <MaterialsTab view={view} onOpenShelf={props.onOpenShelf} />;
  }

  return (
    <div className="bear-sp">
      <div className="bear-sp-inner">
        <header className="bear-sp-head">
          <b>{props.title}</b>
          {course !== undefined && <span className="bear-sp-sub">{course.title}</span>}
          {headerRoute?.kind !== "open" && continueLink}
          <SubjectCanvasAction
            subjectId={props.subjectId}
            onOpenCanvas={props.onOpenCanvas}
            onCanvasPlaced={props.onCanvasPlaced}
            openLink={headerRoute?.kind === "open" ? continueLink : null}
          />
        </header>
        <nav className="bear-tabs bear-sp-tabs" aria-label={props.title}>
          {tabs.map((item) => (
            <button
              key={item.id}
              type="button"
              className={`bear-tab bear-sp-tab${tab === item.id ? " is-on" : ""}`}
              aria-current={tab === item.id ? "page" : undefined}
              onClick={() => setTab(item.id)}
            >
              {item.label}
            </button>
          ))}
        </nav>
        {body}
      </div>
    </div>
  );
}
