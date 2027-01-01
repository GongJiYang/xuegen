import { useCallback, useEffect, useMemo, useRef, useState, type ReactElement } from "react";
import type { ShellProps } from "../contract.js";
import { sidebarView } from "../../core/nav/sidebar-view.js";
import { subjectFor } from "../../core/nav/folders.js";
import { usePendingAsks } from "../../core/chat/pending-asks.js";
import { useBusySessions } from "../../core/chat/use-busy-sessions.js";
import { navStrings } from "../../core/nav/strings.js";
import { useSidebarCollapsed } from "../../core/nav/use-sidebar-collapsed.js";
import { useNavPage, type NavPage } from "../../core/nav/use-nav-page.js";
import { useTrash } from "../../core/nav/use-trash.js";
import { useFollowSession } from "../../core/nav/use-follow-session.js";
import { useShellSidebarFolders } from "./use-shell-sidebar-folders.js";
import { strings } from "../../core/strings.js";
import { subjectStrings } from "../../core/subject/strings.js";
import { learningStrings } from "../../core/learning/strings.js";
import { Shell } from "./shell.js";
import { NavSectionContext } from "./nav-section.js";
import type { PanelTile } from "../../core/board/panel.js";
import { TodayCardContext } from "./today-context.js";
import { CourseLessonContext, CourseSubjectContext, DomainsSinkContext, ShellNavContext, TilesSinkContext, type DomainsSink, type ShellNav } from "./tiles-context.js";
import { useKeysFocus } from "./use-keys-focus.js";
import { ShellProviders } from "./shell-providers.js";
import { SubjectPage, type SubjectPageProps } from "./subject-page.js";
import { MapPage } from "./map-page.js";
import { Markdown } from "./content.js";
import { TrashPage } from "./trash-page.js";
import { LearningPage } from "./learning-page.js";
import { CanvasPage } from "./canvas-page.js";
import { conceptStrings } from "../../core/canvas/concept-strings.js";
import { useCanvases } from "../../core/canvas/use-canvases.js";
import { ShellCanvasToast, useShellCanvas, useSidebarDataKeeper } from "./shell-with-sidebar-canvas.js";
import { ShellSidebar } from "./shell-sidebar.js";
import { subjectAskSessions, subjectTitleOf, useShellSidebarWiring, useShellCreateSubject } from "./shell-sidebar-wiring.js";
import type { StudyTabRequest, StudyTabSwitch } from "./study-slot.js";
import { courseSlugOf, PAGE_TITLES } from "./shell-page-titles.js";
import { useComposerMenuRequest } from "./use-composer-menu-request.js";
import { useVaultReloadAll } from "../../core/board/reload-registry.js";
import type { SubjectOpenGuard } from "./use-subject-open-guard.js";
import { useShellSubjectActions } from "./use-shell-subject-actions.js";
import { StudyRouteContext, useShellStudyRoute, withStudyCancel, withStudyCancelSessions } from "./study-route.js";
import { shellNavOf } from "./shell-nav.js";
import { CreateSubjectContext } from "../../core/nav/use-create-subject.js";

/** 总控改版的 Bear 外壳：在现有 Shell 外多一条可收起的侧栏，并把侧栏页铺满中间。 */
export function ShellWithSidebar(props: ShellProps): ReactElement {
  const [collapsed, toggle, floating, collapse] = useSidebarCollapsed();
  const [page, setPage] = useNavPage();
  const [subjectId, setSubjectId] = useState<string | null>(null);
  // The tab 科目页 opens on, and a counter that remounts it when 「知识点表 →」
  // asks for the same tab again.
  const [subjectTab, setSubjectTab] = useState<SubjectPageProps["startTab"]>(undefined);
  const [subjectNonce, setSubjectNonce] = useState(0);
  const [tiles, setTiles] = useState<PanelTile[]>([]);
  const [domains, setDomains] = useState<DomainsSink | null>(null);
  const [studySlot, setStudySlot] = useState<HTMLDivElement | null>(null);
  const { menuRequest, requestMenu, handledMenuRequest, onMenuRequestHandled } = useComposerMenuRequest();
  const { keysFocus, keysFocusTarget, keysFocusHandled, openKeys, markKeysFocusHandled } = useKeysFocus(props.onOpenTool);
  const [studyRequest, setStudyRequest] = useState<StudyTabRequest | null>(null);
  const guardRef = useRef<SubjectOpenGuard | null>(null);
  const studyCancelRef = useRef<() => void>(() => undefined);
  const gateSubjectOpen = useCallback((subjectId: string, proceed: () => void): void => {
    const guard = guardRef.current;
    if (guard === null) proceed();
    else guard.gate(subjectId, proceed);
  }, []);
  const reloadAll = useVaultReloadAll();
  const latestRef = useRef({ onCourseRequest: props.sessions.onCourseRequest, setPage });
  useEffect(() => {
    latestRef.current = { onCourseRequest: props.sessions.onCourseRequest, setPage };
  }, [props.sessions.onCourseRequest, setPage]);
  const hasCourseRequest = props.sessions.onCourseRequest !== undefined;
  const onMakeCards = useCallback((slug: string, text: string): void => {
    latestRef.current.onCourseRequest?.(slug, text);
    latestRef.current.setPage("session");
  }, []);
  const trash = useTrash(props.sessions.current ?? null);
  const pending = usePendingAsks();
  const busyFiles = useBusySessions();
  const todayActive = props.tabs?.items.find((tab) => tab.key === "control")?.active ?? false;
  const canvases = useCanvases();
  const subjectTitle = subjectTitleOf(domains, subjectId);
  // The subject shown as a page (not just the one the sidebar last named).
  const onSubject = page === "subject" ? subjectId : null;
  const askSessions = subjectAskSessions(props.sessions.groups, subjectId);
  const openTool = props.onOpenTool;
  const model = useMemo(() => ({ models: props.models, current: props.currentModel, onSelect: props.onSelectModel, onManage: () => openTool("skills"), menuRequest, requestMenu, handledMenuRequest, onMenuRequestHandled }), [props.models, props.currentModel, props.onSelectModel, openTool, menuRequest, requestMenu, handledMenuRequest, onMenuRequestHandled]);
  const pickSession = props.sessions.onPick;
  const tabsOnPick = props.tabs?.onPick;
  const goPage = useCallback((next: NavPage): void => {
    if (next !== "session" && next !== "learning" && next !== "canvas" && !todayActive) tabsOnPick?.("control");
    setPage(next);
  }, [todayActive, tabsOnPick, setPage]);
  const openSession = useCallback((file: string): void => { goPage("session"); pickSession(file); }, [goPage, pickSession]);
  const canvas = useShellCanvas(canvases, page, goPage, props.sessions, gateSubjectOpen, collapsed);
  const study = useShellStudyRoute({ props, page, domains, canvas, onPage: goPage });
  useEffect(() => { studyCancelRef.current = study.cancel; }, [study.cancel]);
  const canvasView = withStudyCancel(canvas, study.cancel);
  const createSubject = useShellCreateSubject(setDomains, canvasView.subjectOpen.open);
  const shellProps = withStudyCancelSessions(props, canvasView.subjectOpen.cancel);
  const view = sidebarView(props.tabs, shellProps.sessions, pending);
  useFollowSession(view.todayActive, page, setPage);
  const showSidebarKeeper = useSidebarDataKeeper(page, view.todayActive, props.planbook, tiles.length === 0 || domains === null);
  const { folders, layoutState } = useShellSidebarFolders({
    foldersInput: canvasView.foldersInput,
    sessions: props.sessions,
    courses: view.courses,
    domains,
    pending,
    busyFiles,
    courseToday: props.panels.today.courseToday,
    canvases: canvasView.sidebar.canvases,
    canvasesLoading: canvases.status === "loading",
    onNotice: canvasView.showToast,
  });
  const activeCanvas = page === "canvas" ? canvasView.sidebar.canvases.find((item) => item.id === canvasView.sidebar.canvasId) : undefined;
  const viewingSubject = page === "subject" ? subjectId : page === "canvas" ? (activeCanvas?.subject ?? canvasView.subjectOpen.opened?.subject ?? null) : null;
  const subjectActions = useShellSubjectActions({
    domains, setDomains, folders, layoutState, canvases: canvasView.sidebar.canvases,
    showToast: canvasView.showToast, clearToast: canvasView.clearToast, reloadLibrary: reloadAll,
    cancelStudy: () => studyCancelRef.current(), viewingSubjectId: viewingSubject,
    leaveSubject: () => { goPage("session"); view.onToday?.(); }, guardRef,
  });
  const onStudyLesson = (slug: string, id: string): void => {
    if (study.study(slug, id)) return;
    props.panels.today.onStudyCourse(slug, id);
    setPage("session");
  };
  const nav = useMemo<ShellNav>(
    () => shellNavOf({ goPage, setSubjectId, setSubjectTab, setSubjectNonce, openKeys, onOpenBook: props.onOpenBook, onPrompt: props.onPrompt, guardOpenSubject: (id, proceed) => subjectActions.guard.gate(id, proceed) }),
    [goPage, openKeys, props.onOpenBook, props.onPrompt, subjectActions.guard],
  );
  const sidebar = useShellSidebarWiring({ view, page, collapsed, floating, onToggle: toggle, collapse, onPage: goPage, onOpenTool: props.onOpenTool, tiles, folders, createSubject, onPickSession: props.sessions.onPick, onOpenSubjectPage: (id) => nav.openSubject(id), onRenameSubject: subjectActions.onRenameSubject, onTrashSubject: subjectActions.onTrashSubject, subjectId, trashCount: trash.entries.length + canvasView.trashCount + subjectActions.subjectTrash.entries.length, autoRenameKey: canvasView.newCanvasRenameKey, onAutoRenameStarted: canvasView.onNewCanvasRenameStarted, canvas: canvasView, domains, subjectsReady: domains !== null, layoutState, subjectLayers: props.subjectLayers ?? null });
  const canvasSubjectId = sidebar.subjectCanvasId;
  const studySwitch = useMemo<StudyTabSwitch>(() => ({ request: studyRequest, open: (tab) => setStudyRequest((current) => ({ tab, nonce: (current?.nonce ?? 0) + 1 })) }), [studyRequest]);
  const wrap = (node: ReactElement): ReactElement => (
    <ShellProviders model={model} studySlot={studySlot} studySwitch={studySwitch} keysFocus={keysFocus} keysFocusTarget={keysFocusTarget} keysFocusHandled={keysFocusHandled} markKeysFocusHandled={markKeysFocusHandled}>
      <CreateSubjectContext.Provider value={createSubject}><StudyRouteContext.Provider value={study.view}>{node}{subjectActions.guard.dialog}</StudyRouteContext.Provider></CreateSubjectContext.Provider>
    </ShellProviders>
  );
  if (props.focusMode) {
    return wrap(
      <DomainsSinkContext.Provider value={setDomains}>
        <Shell {...shellProps} />
      </DomainsSinkContext.Provider>,
    );
  }
  if (page === "session") {
    const todayCard = view.todayActive ? (
      <NavSectionContext.Provider value="today">{props.planbook}</NavSectionContext.Provider>
    ) : null;
    const activeCourse = view.courses.find((course) => course.active) ?? null;
    const courseSlug = activeCourse === null ? null : courseSlugOf(activeCourse.key);
    const subject =
      activeCourse === null || courseSlug === null ? null : subjectFor(courseSlug, activeCourse.label, domains);
    return wrap(
      <DomainsSinkContext.Provider value={setDomains}>
      <CourseSubjectContext.Provider value={subject}><CourseLessonContext.Provider value={props.sessionLesson ?? null}>
      <div className="bear-app" data-side={collapsed ? "collapsed" : "open"} data-today={todayCard !== null ? "" : undefined}>
        <ShellSidebar {...sidebar.props} />
        <TilesSinkContext.Provider value={setTiles}>
          <TodayCardContext.Provider value={todayCard}>
            <NavSectionContext.Provider value={view.todayActive ? "today" : "all"}>
              <ShellNavContext.Provider value={nav}>
                <Shell
                  {...shellProps}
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
        <ShellCanvasToast key={page} toast={canvas.toast} onClose={canvas.clearToast} />
      </div>
      </CourseLessonContext.Provider>
      </CourseSubjectContext.Provider>
      </DomainsSinkContext.Provider>,
    );
  }
  return wrap(
    <DomainsSinkContext.Provider value={setDomains}>
    <div className="bear-app" data-side={collapsed ? "collapsed" : "open"} data-page={page}>
      <ShellSidebar {...sidebar.props} />
      <TilesSinkContext.Provider value={setTiles}>
        <NavSectionContext.Provider value={page}>
          <ShellNavContext.Provider value={nav}>
            <Shell
            {...shellProps}
            tabs={null}
            control={null}
            sessionTitle={page === "subject" ? subjectStrings.materialsTitle(subjectTitle) : page === "canvas" && canvasSubjectId !== null ? sidebar.subjectCanvasTitle : PAGE_TITLES[page]}
            hideContext={page === "canvas" || page === "subject"}
            chatOpen={false}
            {...(page === "learning"
              ? { chatLabel: learningStrings.returnChat, onToggleChat: () => goPage("session") }
              : page === "canvas"
              ? canvasSubjectId !== null
                ? { chatLabel: subjectStrings.materialsTop, onToggleChat: () => nav.openSubject(canvasSubjectId) }
                : { chatLabel: learningStrings.returnChat, onToggleChat: () => goPage("session") }
              : onSubject === null
              ? { onToggleChat: () => goPage("session") }
              : {
                  chatLabel: subjectStrings.backToCanvas,
                  onToggleChat: () => {
                    sidebar.props.onOpenSubject(onSubject);
                    collapse();
                  },
                })}
            planbook={
              <>
                {page === "map" ? (
                  <MapPage onOpenSubject={(id) => nav.openSubject(id)} />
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
                    onPickSession={openSession}
                    onContinue={(slug) => {
                      if (study.study(slug)) return;
                      if (props.sessions.onOpenCourse === undefined) return;
                      props.sessions.onOpenCourse(slug);
                      setPage("session");
                    }}
                    onStudyLesson={onStudyLesson}
                    agentReady={props.panels.today.agentReady}
                    onLectureNotes={(slug, text) => {
                      props.sessions.onCourseRequest?.(slug, text);
                      setPage("session");
                    }}
                    onOpenShelf={() => goPage("shelf")}
                    renderMarkdown={(markdown) => <Markdown markdown={markdown} />}
                    onOpenCanvas={(id) => canvas.sidebar.onOpenCanvas(id)}
                    onCanvasPlaced={(result) => {
                      canvases.reload();
                      canvas.sidebar.onOpenCanvas(result.canvasId, true);
                      canvas.showToast(
                        result.created
                          ? conceptStrings.placedToast(result.added)
                          : conceptStrings.supplementedToast(result.added),
                      );
                    }}
                  />
                ) : page === "trash" ? (
                  <TrashPage
                    trash={trash}
                    canvases={canvas.trash}
                    subjects={subjectActions.subjectTrash}
                    onRestored={() => {
                      props.sessions.onReload?.();
                      canvases.reload();
                    }}
                    onOpenCanvas={canvas.sidebar.onOpenCanvas}
                  />
                ) : page === "learning" ? (
                  <LearningPage />
                ) : page === "canvas" ? (
                  <CanvasPage {...canvas.page}
                    sessionGroups={props.sessions.groups} onOpenSession={openSession}
                    onStudyCourse={onStudyLesson} agentReady={props.panels.today.agentReady}
                    onMakeCards={hasCourseRequest ? onMakeCards : undefined}
                    onCanvasChanged={canvases.reload}
                    hideTitle={canvasSubjectId !== null} />
                ) : view.todayActive ? (
                  props.planbook
                ) : (
                  <p className="bear-page-loading">{strings.panel.blockLoading}</p>
                )}
              </>
            }
          />
          </ShellNavContext.Provider>
          {showSidebarKeeper && (
            <div className="bear-sidebar-data-keeper" hidden aria-hidden="true">
              {props.planbook}
            </div>
          )}
        </NavSectionContext.Provider>
      </TilesSinkContext.Provider>
      <div className="bear-study-slot" ref={setStudySlot} hidden={page === "learning"} />
      <ShellCanvasToast key={page} toast={canvas.toast} onClose={canvas.clearToast} />
    </div>
    </DomainsSinkContext.Provider>,
  );
}
