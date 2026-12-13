import { useCallback, useMemo, useState, type ReactElement } from "react";
import type { ShellProps } from "../contract.js";
import { sidebarView } from "../../core/nav/sidebar-view.js";
import { buildFolders } from "../../core/nav/folders.js";
import { usePendingAsks } from "../../core/chat/pending-asks.js";
import { useBusySessions } from "../../core/chat/use-busy-sessions.js";
import { useCustomFolders } from "../../core/nav/use-custom-folders.js";
import { navStrings } from "../../core/nav/strings.js";
import { todayKey } from "../../core/today.js";
import { useSidebarCollapsed } from "../../core/nav/use-sidebar-collapsed.js";
import { useNavPage, type NavPage } from "../../core/nav/use-nav-page.js";
import { useFollowSession } from "../../core/nav/use-follow-session.js";
import { strings } from "../../core/strings.js";
import { subjectStrings } from "../../core/subject/strings.js";
import { BearSidebar } from "./sidebar.js";
import { Shell } from "./shell.js";
import { NavSectionContext } from "./nav-section.js";
import type { PanelTile } from "../../core/board/panel.js";
import { TodayCardContext } from "./today-context.js";
import { DomainsSinkContext, ShellNavContext, TilesSinkContext, type DomainsSink, type ShellNav } from "./tiles-context.js";
import { ComposerModelContext } from "./composer-model.js";
import { SubjectPage, type SubjectPageProps } from "./subject-page.js";
import { MapPage } from "./map-page.js";
import { Markdown } from "./content.js";
import { StudySlotContext } from "./study-slot.js";

/** 页面化后侧栏这些页在标题栏上的名字（session 不算一页标题）。 */
const PAGE_TITLES: Record<Exclude<NavPage, "session">, string> = {
  planbook: navStrings.planbook,
  map: navStrings.map,
  shelf: navStrings.shelf,
  routine: navStrings.routine,
  subject: "",
};

/** 总控改版的 Bear 外壳：在现有 Shell 外多一条可收起的侧栏，并把侧栏页铺满中间。 */
export function ShellWithSidebar(props: ShellProps): ReactElement {
  const [collapsed, toggle] = useSidebarCollapsed();
  const [page, setPage] = useNavPage();
  const [subjectId, setSubjectId] = useState<string | null>(null);
  // The tab 科目页 opens on, and a counter that remounts it when 「知识点表 →」
  // asks for the same tab again.
  const [subjectTab, setSubjectTab] = useState<SubjectPageProps["startTab"]>(undefined);
  const [subjectNonce, setSubjectNonce] = useState(0);
  const [tiles, setTiles] = useState<PanelTile[]>([]);
  const [domains, setDomains] = useState<DomainsSink | null>(null);
  const [studySlot, setStudySlot] = useState<HTMLDivElement | null>(null);
  const customApi = useCustomFolders();
  const pending = usePendingAsks();
  const busyFiles = useBusySessions();
  const view = sidebarView(props.tabs, props.sessions, pending);
  useFollowSession(view.todayActive, page, setPage);
  const folders = buildFolders({
    groups: props.sessions.groups,
    courses: view.courses,
    courseRows: props.sessions.courses ?? [],
    domains,
    custom: customApi.folders,
    today: todayKey(),
    pending,
    busyFiles,
    ...(domains?.bookSubjects === undefined ? {} : { bookSubjects: domains.bookSubjects }),
  });
  const subjectTitle =
    subjectId === null
      ? ""
      : (domains?.domains.find((domain) => domain.id === subjectId)?.title ?? "");
  // The subject shown as a page (not just the one the sidebar last named).
  const onSubject = page === "subject" ? subjectId : null;
  const askSessions =
    subjectId === null
      ? []
      : props.sessions.groups.flatMap((group) =>
          group.rows
            .filter((row) => row.kind === "domain" && row.slug === subjectId)
            .map((row) => ({
              file: row.file,
              title: row.question ?? row.title,
              time: row.time,
              date: group.date,
            })),
        );
  const model = useMemo(
    () => ({ models: props.models, current: props.currentModel, onSelect: props.onSelectModel }),
    [props.models, props.currentModel, props.onSelectModel],
  );
  const goPage = useCallback(
    (next: NavPage): void => {
      if (next !== "session" && !view.todayActive) view.onToday?.();
      setPage(next);
    },
    [view, setPage],
  );
  const nav = useMemo<ShellNav>(
    () => ({
      openSubject: (id, tab) => {
        setSubjectId(id);
        setSubjectTab(tab);
        setSubjectNonce((count) => count + 1);
        goPage("subject");
      },
      openChat: () => goPage("session"),
      askControl: (text: string) => {
        goPage("session");
        props.onPrompt(text);
      },
      ...(props.onOpenBook === undefined
        ? {}
        : {
            openBook: (slug: string, short: string) => {
              props.onOpenBook!(slug, short);
              goPage("session");
            },
          }),
    }),
    [goPage, props.onOpenBook, props.onPrompt],
  );
  const wrap = (node: ReactElement): ReactElement => (
    <ComposerModelContext.Provider value={model}>
      <StudySlotContext.Provider value={studySlot}>{node}</StudySlotContext.Provider>
    </ComposerModelContext.Provider>
  );
  if (props.focusMode) {
    return wrap(
      <DomainsSinkContext.Provider value={setDomains}>
        <Shell {...props} />
      </DomainsSinkContext.Provider>,
    );
  }
  if (page === "session") {
    const todayCard = view.todayActive ? (
      <NavSectionContext.Provider value="today">{props.planbook}</NavSectionContext.Provider>
    ) : null;
    return wrap(
      <DomainsSinkContext.Provider value={setDomains}>
      <div className="bear-app" data-side={collapsed ? "collapsed" : "open"} data-today={todayCard !== null ? "" : undefined}>
        <BearSidebar view={view} page={page} onPage={goPage} collapsed={collapsed} onToggle={toggle} onOpenTool={props.onOpenTool} tiles={tiles} folders={folders} customApi={customApi} onPickSession={props.sessions.onPick} onOpenSubject={(id) => { setSubjectId(id); setSubjectTab(undefined); goPage("subject"); }} subjectId={subjectId} />
        <TilesSinkContext.Provider value={setTiles}>
          <TodayCardContext.Provider value={todayCard}>
            <NavSectionContext.Provider value={view.todayActive ? "today" : "all"}>
              <ShellNavContext.Provider value={nav}>
                <Shell
                  {...props}
                  tabs={null}
                  control={null}
                  sessionTitle={view.todayActive ? navStrings.today : props.sessionTitle}
                  {...(view.todayActive ? { chatOpen: true } : {})}
                />
              </ShellNavContext.Provider>
            </NavSectionContext.Provider>
          </TodayCardContext.Provider>
        </TilesSinkContext.Provider>
        <div className="bear-study-slot" ref={setStudySlot} />
      </div>
      </DomainsSinkContext.Provider>,
    );
  }
  return wrap(
    <DomainsSinkContext.Provider value={setDomains}>
    <div className="bear-app" data-side={collapsed ? "collapsed" : "open"} data-page={page}>
      <BearSidebar view={view} page={page} onPage={goPage} collapsed={collapsed} onToggle={toggle} onOpenTool={props.onOpenTool} tiles={tiles} folders={folders} customApi={customApi} onPickSession={props.sessions.onPick} onOpenSubject={(id) => { setSubjectId(id); setSubjectTab(undefined); goPage("subject"); }} subjectId={subjectId} />
      <TilesSinkContext.Provider value={setTiles}>
        <NavSectionContext.Provider value={page}>
          <Shell
            {...props}
            tabs={null}
            control={null}
            sessionTitle={page === "subject" ? subjectTitle : PAGE_TITLES[page]}
            chatOpen={false}
            {...(onSubject === null
              ? { onToggleChat: () => goPage("session") }
              : {
                  chatLabel: subjectStrings.askTop,
                  onToggleChat: () => {
                    domains?.open(onSubject);
                    setPage("session");
                  },
                })}
            planbook={
              <ShellNavContext.Provider value={nav}>
                {page === "map" ? (
                  <MapPage
                    onOpenSubject={(id) => {
                      setSubjectId(id);
                      setSubjectTab(undefined);
                      goPage("subject");
                    }}
                  />
                ) : page === "subject" && subjectId !== null ? (
                  <SubjectPage
                    key={`${subjectId}-${subjectTab ?? ""}-${subjectNonce}`}
                    subjectId={subjectId}
                    title={subjectTitle}
                    {...(subjectTab === undefined ? {} : { startTab: subjectTab })}
                    onAsk={(question) => {
                      if (subjectId !== null) {
                        domains?.open(subjectId, question);
                        setPage("session");
                      }
                    }}
                    askSessions={askSessions}
                    onPickSession={(file) => {
                      goPage("session");
                      props.sessions.onPick(file);
                    }}
                    onContinue={(slug) => {
                      if (props.sessions.onOpenCourse === undefined) return;
                      props.sessions.onOpenCourse(slug);
                      setPage("session");
                    }}
                    onStudyAhead={(slug, id) => {
                      if (props.sessions.onStudyAhead === undefined) return;
                      props.sessions.onStudyAhead(slug, id);
                      setPage("session");
                    }}
                    onLectureNotes={(slug, text) => {
                      props.sessions.onCourseRequest?.(slug, text);
                      setPage("session");
                    }}
                    onOpenShelf={() => goPage("shelf")}
                    renderMarkdown={(markdown) => <Markdown markdown={markdown} />}
                  />
                ) : view.todayActive ? (
                  props.planbook
                ) : (
                  <p className="bear-page-loading">{strings.panel.blockLoading}</p>
                )}
              </ShellNavContext.Provider>
            }
          />
        </NavSectionContext.Provider>
      </TilesSinkContext.Provider>
      <div className="bear-study-slot" ref={setStudySlot} />
    </div>
    </DomainsSinkContext.Provider>,
  );
}
