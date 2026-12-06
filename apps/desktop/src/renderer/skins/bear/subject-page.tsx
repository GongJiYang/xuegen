/**
 * 科目页 (subject-page-1206 ②③): the subject's chapters, concepts, its 领域
 * questions, and the materials of each course. The sidebar opens it by folder
 * name; this page owns its four tabs and reads one subject at a time.
 */

import { useState, type ReactElement, type ReactNode } from "react";
import { useDomain } from "../../core/board/use-domain.js";
import { subjectStrings } from "../../core/subject/strings.js";
import { useSubjectOutline } from "../../core/subject/use-subject-outline.js";
import type { SubjectOutlineView } from "../../core/subject/outline-view.js";
import { todayKey } from "../../core/today.js";
import { SubjectChapters } from "./subject-chapters.js";
import { SubjectConcepts } from "./subject-concepts.js";

type Tab = "chapters" | "concepts" | "ask" | "materials";

export interface SubjectPageProps {
  subjectId: string;
  title: string;
  onAsk(): void;
  askSessions: { file: string; title: string; time: string }[];
  onPickSession(file: string): void;
  onContinue(slug: string): void;
  onStudyAhead?(slug: string, lessonId: string): void;
  onOpenShelf(): void;
  renderMarkdown(markdown: string): ReactNode;
}

function loadingLine(state: "loading" | "error"): ReactElement {
  return (
    <p className="bear-muted">
      {state === "loading" ? subjectStrings.loading : subjectStrings.failed}
    </p>
  );
}

function AskTab(props: {
  onAsk(): void;
  askSessions: SubjectPageProps["askSessions"];
  onPickSession(file: string): void;
}): ReactElement {
  return (
    <div className="bear-sp-ask">
      <p className="bear-sp-ask-intro">{subjectStrings.askIntro}</p>
      <button type="button" className="bear-btn-primary" onClick={props.onAsk}>
        {subjectStrings.askButton}
      </button>
      {props.askSessions.length === 0 ? (
        <p className="bear-muted">{subjectStrings.askEmpty}</p>
      ) : (
        <ul className="bear-sp-sessions">
          {props.askSessions.map((session) => (
            <li key={session.file}>
              <button type="button" className="bear-sp-session" onClick={() => props.onPickSession(session.file)}>
                <span className="bear-sp-session-time">{session.time}</span>
                <span className="bear-sp-session-title">{session.title}</span>
              </button>
            </li>
          ))}
        </ul>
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
          <button type="button" className="bear-sp-shelf" onClick={props.onOpenShelf}>
            {subjectStrings.shelf}
          </button>
        </li>
      ))}
    </ul>
  );
}

export function SubjectPage(props: SubjectPageProps): ReactElement {
  const resource = useSubjectOutline(props.subjectId, todayKey());
  const domain = useDomain(props.subjectId);
  const [tab, setTab] = useState<Tab>("chapters");
  const view = resource.state.status === "ready" ? resource.state.value : null;
  const course = view?.courses[0];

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
        onStudyAhead={props.onStudyAhead}
        today={todayKey()}
      />
    );
  } else if (tab === "concepts") {
    body =
      domain === null ? (
        <p className="bear-muted">{subjectStrings.noCourse}</p>
      ) : (
        <SubjectConcepts rows={view.concepts} domain={domain} renderMarkdown={props.renderMarkdown} />
      );
  } else if (tab === "ask") {
    body = <AskTab onAsk={props.onAsk} askSessions={props.askSessions} onPickSession={props.onPickSession} />;
  } else {
    body = <MaterialsTab view={view} onOpenShelf={props.onOpenShelf} />;
  }

  return (
    <div className="bear-sp">
      <div className="bear-sp-inner">
        <header className="bear-sp-head">
          <b>{props.title}</b>
          {course !== undefined && <span className="bear-sp-sub">{course.title}</span>}
          {course?.next != null && (
            <button type="button" className="bear-sp-continue" onClick={() => props.onContinue(course.slug)}>
              {`${subjectStrings.continue} ${course.next.id} →`}
            </button>
          )}
        </header>
        <nav className="bear-sp-tabs" aria-label={props.title}>
          {tabs.map((item) => (
            <button
              key={item.id}
              type="button"
              className={`bear-sp-tab${tab === item.id ? " is-on" : ""}`}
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
