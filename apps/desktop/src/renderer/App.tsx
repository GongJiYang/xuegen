/**
 * Application shell.
 *
 * Reads settings, resolves the active skin, sets `data-skin` on the root element
 * (so the skin's scoped CSS applies), and hands the core view models to the skin's
 * Shell slot. It owns everything that must survive a skin switch: the chat
 * controller, the settings store, the board resources, the open tool window, the
 * focus mode, the session style, and the day editor.
 *
 * Development-only: ⌘⇧K cycles through the registered skins.
 */

import { useCallback, useMemo, useState } from "react";
import { useChat } from "./core/chat/useChat.js";
import { MessageRenderer } from "./core/chat/message-renderer.js";
import { useSettings } from "./core/settings/use-settings.js";
import { LearningProvider } from "./core/settings/learning-context.js";
import { useBodyScaleShortcuts } from "./core/settings/use-body-scale-shortcuts.js";
import { useDocumentAppearance } from "./core/settings/use-document-appearance.js";
import { useCourses } from "./core/board/use-courses.js";
import { useActiveCourse, useCourseSessions } from "./core/board/use-course-sessions.js";
import { useVaultReloadTriggers } from "./core/board/use-vault-reload.js";
import { useSessionFreshness } from "./core/board/use-session-freshness.js";
import { useReading } from "./core/board/use-reading.js";
import { useCards, useAnki } from "./core/board/use-cards.js";
import { useRoutine } from "./core/board/use-routine.js";
import { useCalendar } from "./core/board/use-calendar.js";
import { useCycle } from "./core/board/use-cycle.js";
import { useCourseToday } from "./core/board/use-course-today.js";
import { lessonDoneOf } from "./core/board/course-today.js";
import { useSubjects } from "./core/board/use-subjects.js";
import { isControlSession, useControlSession } from "./core/board/use-control-session.js";
import { useControlPlanbook } from "./core/board/use-control-planbook.js";
import { useHandoff } from "./core/board/use-handoff.js";
import { useChatColumn } from "./core/board/use-chat-column.js";
import { useSessionList } from "./core/board/use-session-list.js";
import { currentSessionLessonId } from "./core/board/session-lesson.js";
import { useActiveTool } from "./core/board/use-active-tool.js";
import { useSessionTabs } from "./core/board/use-session-tabs.js";
import { useDomainSession, domainTabTitle } from "./core/board/use-domain-session.js";
import { useDomain } from "./core/board/use-domain.js";
import { DomainSlot } from "./core/board/domain-slot.js";
import { AskSlot } from "./core/board/ask-slot.js";
import { controlView } from "./core/board/bot-state.js";
import { useShellPanels } from "./core/board/use-shell-panels.js";
import { contextUsageView } from "./core/chat/context-usage.js";
import { useTurnActivity } from "./core/chat/use-turn-activity.js";
import { useLessonActions } from "./core/chat/use-lesson-actions.js";
import { closeCount } from "./core/chat/lesson-actions.js";
import { useCompactPreview } from "./core/course-compact/use-compact-preview.js";
import { useNextLesson } from "./core/course-compact/use-next-lesson.js";
import { useAnswerPanel } from "./core/exercise/use-answer-panel.js";
import { answerPanelView } from "./core/exercise/view.js";
import { useControlFold } from "./core/board/use-control-fold.js";
import { pinBoard } from "./core/chat/pin-board.js";
import { routeDismiss } from "./core/chat/view-models.js";
import { useSkills } from "./core/board/use-skills.js";
import { useSkillsPanel, withCheckAsk } from "./core/board/use-skills-panel.js";
import { useSlash } from "./core/commands/use-slash.js";
import { type ToolFocus } from "./core/commands/run-command.js";
import { useRunCommand } from "./core/commands/use-run-command.js";
import { dayTitle } from "./core/format.js";
import { resumePoint, todayKey, todayPlanItems, now } from "./core/today.js";
import { addDays } from "./core/board/planbook.js";
import { useUpdate } from "./core/update/use-update.js";
import { useSkinAppearance, useSkinCycleShortcut } from "./skins/use-appearance.js";
import { useSkin } from "./skins/use-skin.js";
import type { ShellProps } from "./skins/contract.js";
import { toolDescriptors } from "./skins/chicago/icons.js";
import { strings } from "./core/strings.js";
import { useBookSession } from "./core/shelf-book/use-book-session.js";
import { readingCourse, sessionKind } from "./core/board/session-kind.js";
import { canTrashAfterArticle } from "./core/content/article-saved.js";
import { useTermWiring, TermScope } from "./core/terms/use-term-wiring.js";

/** The current month as `YYYY-MM`, for the calendar's initial view. */
function currentMonth(): string {
  const current = now();
  return `${current.getFullYear()}-${String(current.getMonth() + 1).padStart(2, "0")}`;
}

/** Read `?skin=` from the current URL. */
function readQuery(): { skin: string | null } {
  if (typeof window === "undefined") return { skin: null };
  const params = new URLSearchParams(window.location.search);
  return { skin: params.get("skin") };
}

export function App() {
  const { skin: querySkin } = readQuery();
  const { settings, update, apply } = useSettings();

  const courses = useCourses();
  const reading = useReading();
  const cards = useCards(), anki = useAnki(), routine = useRoutine();
  const calendar = useCalendar(currentMonth());
  const cycle = useCycle(calendar.month);
  const courseToday = useCourseToday(todayKey());
  const courseTodayMap = courseToday.bySlug;
  const subjects = useSubjects();
  const skills = useSkills();
  const skillsPanel = useSkillsPanel(skills, apply, {
    on: settings.showStudied,
    onToggle: (on) => update({ showStudied: on }),
  });

  const resume = useMemo(() => (courses.state.status === "ready" ? resumePoint(courses.state.value) : null), [courses.state]);

  // Today's concrete plan/record list, for the 今天窗口 (B14). Derived from the
  // calendar resource (already loaded) and the course titles.
  const courseTitles = useMemo<Record<string, string>>(
    () => (courses.state.status === "ready" ? Object.fromEntries(courses.state.value.map((course) => [course.slug, course.title])) : {}),
    [courses.state],
  );
  // 今天 / 明天 from the calendar month already loaded. On a month's last day the
  // next day is outside it, so 明天 reads empty until the calendar moves on.
  const [todayPlan, tomorrowPlan] = useMemo(() => {
    const days = calendar.resource.state.status === "ready" ? calendar.resource.state.value.days : {};
    return [todayPlanItems(days[todayKey()], courseTitles), todayPlanItems(days[addDays(todayKey(), 1)], courseTitles)];
  }, [calendar.resource.state, courseTitles]);
  // The course whose session is *running*, if any. The open file is reported by
  // the agent and lets a relaunch that resumes a course's session know which
  // course it is.
  const [focusRequest, setFocusRequest] = useState(0);
  const { activeCourse, openSessionFile, setActiveCourse, setOpenSessionFile } =
    useActiveCourse(settings);
  // Destructured so runCommand can name it in its dependency array.
  const controller = useChat(settings.disabledSkills);
  if (controller.sessionFile !== openSessionFile) setOpenSessionFile(controller.sessionFile);
  const {
    startedToday,
    intro,
    handleStudy,
    handleResume,
    openCourseTab,
    handleStartSession,
    handleContinueFresh,
    handleNewCourse,
    handleNewSession,
  } = useCourseSessions(controller, settings, update, courses, resume, activeCourse, setActiveCourse, () => setFocusRequest((value) => value + 1), courseTodayMap);
  const cycleId = cycle.today.state.status === "ready" ? cycle.today.state.value.cycle : null;
  // The 总控 session has no course page: it is refreshed on release/skill edits instead.
  const openIsControl = isControlSession(settings, cycleId, openSessionFile);
  const agentReady = controller.agentStatus === "ready" && !controller.disabled;
  const handoff = useHandoff();
  const control = useControlSession(controller, settings, update, cycleId, setActiveCourse,
    () => setFocusRequest((value) => value + 1), controller.agentStatus === "ready", cycle.today.state.status === "loading", handoff.handoff);
  const studyCourse = (slug: string, lesson?: string): void => { const course = courses.state.status === "ready" ? courses.state.value.find((item) => item.slug === slug) : undefined; if (course) handleStudy(course, lesson); };
  const [focusMode, setFocusMode] = useState(false);
  const stopFocus = useCallback(() => setFocusMode(false), []);
  // Every open request bumps `toolRequest`: Bear reopens a dialog just closed.
  const { activeTool, toolRequest, setActiveTool, openTool } = useActiveTool("progress", stopFocus);
  const sessionList = useSessionList(controller, settings, setActiveCourse, cycle, courses, handleNewSession, studyCourse, courseTodayMap);
  const sessionsView = useMemo(() => ({ ...sessionList.view, onCourseRequest: handleContinueFresh }), [sessionList.view, handleContinueFresh]);
  // `enabled` is `true`: `domainSession.current` does not exist yet here, and
  // `domain.subjects` is one read-only request (see the report).
  const domainSession = useDomainSession({ controller, sessionGroups: sessionList.view.groups, setActiveCourse, enabled: true });
  const bookSession = useBookSession({ controller, settings, update, setActiveCourse });
  const kind = sessionKind({
    book: bookSession.current,
    domain: domainSession.current,
    courseTitle: activeCourse ? (courseTitles[activeCourse] ?? activeCourse) : null,
  });
  // 术语悬停：课程 / 书 / 问答只认本科目，总控认所有科目（线路在 core/terms/use-term-wiring）。
  const terms = useTermWiring(domainSession.current?.subject ?? null, domainSession.subjects, courseTitles, bookSession.current?.slug ?? null, readingCourse(activeCourse, controller.sessionRole), control.isControl, reading.shelf.list.state, domainSession.open);
  const domain = useDomain(domainSession.current?.subject ?? null, { citations: true });
  const fold = useControlFold(control.isControl, controller.messages, controller.systemNotes);
  const planbook = useControlPlanbook({
    cycle,
    reading,
    routine,
    controller,
    control,
    fold,
    courseToday: courseTodayMap,
    courses,
    calendar,
    cards,
    subjects,
    studyCourse,
    startSession: handleStartSession,
    openTool,
    setActiveCourse,
    showStudied: settings.showStudied,
    learning: settings.learning,
    domainSession,
    bookSession,
  });
  handoff.setCard(planbook.card?.view ?? null);
  const tabs = useSessionTabs({
    controller,
    settings,
    control,
    cycle,
    cycleId,
    sessionList,
    courseTitles,
    courseToday: courseTodayMap,
    currentTitle: domainTabTitle(domainSession.current, activeCourse ? (courseTitles[activeCourse] ?? activeCourse) : null),
    setActiveCourse,
    openCourseTab,
  });
  const chat = useChatColumn();
  const activity = useTurnActivity(controller.messages, controller.streaming, controller.thinking);
  const compact = useCompactPreview(() => { courses.reload(); cycle.reload(); });
  const sessionCourse = readingCourse(activeCourse, controller.sessionRole);
  const nextLesson = useNextLesson(sessionCourse, closeCount(controller.messages, controller.streaming));
  const onWrapUp = useCallback(() => { if (sessionCourse) compact.open([{ slug: sessionCourse, title: courseTitles[sessionCourse] ?? sessionCourse }]); }, [sessionCourse, courseTitles, compact]);
  const sessionLesson = sessionCourse === null ? null : currentSessionLessonId(controller.messages, controller.preface, sessionList.view.groups.flatMap((group) => group.rows).find((row) => row.file === controller.sessionFile)?.title ?? tabs?.items.find((item) => item.active)?.label ?? null, courseTitles[sessionCourse] ?? sessionCourse);
  const lessonDone = sessionCourse !== null && sessionLesson !== null && lessonDoneOf(courseTodayMap, sessionCourse, sessionLesson) === true;
  const slash = useSlash(controller.commands, settings.disabledSkills, sessionCourse !== null, controller.sessionRole?.kind === "domain", controller.messages, lessonDone);
  const freshness = useSessionFreshness(controller, courses, activeCourse, openSessionFile, settings,
    handleStudy, handleContinueFresh, openIsControl, courseTodayMap, domainSession.subjects, sessionLesson);
  const { actions: lessonButtons, error: lessonError } = useLessonActions(sessionCourse, controller, { next: nextLesson?.id ?? null, onWrapUp, title: sessionCourse === null ? null : (courseTitles[sessionCourse] ?? sessionCourse), lesson: sessionLesson, lessonDone });

  const [editingDay, setEditingDay] = useState<{ date: string; text: string } | null>(null);
  // A field inside a tool window to focus once that window is open (e.g. the
  // reading field after /阅读). Cleared after the panel consumes it.
  const [pendingFocus, setPendingFocus] = useState<ToolFocus | null>(null);
  const updateBar = useUpdate();

  const requestedSkin = querySkin ?? settings.skin;
  const { module: skin, loadedId, notice } = useSkin(requestedSkin);
  const appearance = useSkinAppearance(settings, update, loadedId);

  useDocumentAppearance({
    windowBackground: settings.windowBackground,
    skinLoaded: Boolean(skin),
    skinId: loadedId,
    bodyFont: settings.bodyFont,
    bodyScale: settings.bodyScale,
  });

  useVaultReloadTriggers(controller.streaming);

  useSkinCycleShortcut(loadedId, update);

  useBodyScaleShortcuts(skin, settings.bodyFont, settings.bodyScale, update);


  // 「检查理解」 answer panel state, owned here so it survives a skin switch.
  const answers = useAnswerPanel({ messages: controller.messages, sessionFile: controller.sessionFile, send: domainSession.send });
  const panelView = answerPanelView(answers);
  const answerPanel = panelView === null ? null : { ...panelView, onClose: () => { panelView.onClose(); setFocusRequest((value) => value + 1); } };

  // Execute a `/` command by routing its pure effect to the right action.
  const runCommand = useRunCommand({ slash, controller });

  const panels = useShellPanels({
    courses,
    reading,
    cards,
    anki,
    calendar,
    cycle,
    subjects,
    courseToday: courseTodayMap,
    skillsPanel: withCheckAsk(skillsPanel, skillsPanel.checkResult, control.isControl ? controller.send : null),
    todayPlan,
    tomorrowPlan,
    courseTitles,
    startedToday,
    resume,
    agentReady,
    pendingFocus,
    onFocusHandled: () => setPendingFocus(null),
    controller,
    control,
    cycleId,
    sessionList,
    handleResume,
    handleStudy,
    handleNewCourse,
    handleStartSession,
    studyCourse,
    setEditingDay,
    handleReadingAdd: async () => null, handleReadingClip: () => {},
    onViewDigest: (slug: string, short: string, index: number) => { setActiveTool(null); planbook.viewDigest(slug, short, index); },
  });

  if (!skin) {
    return null;
  }

  const { Shell, Thread, Composer, DayEditor, UpdateBar, ControlCard, ControlPanel } = skin.slots;

  const notices = [...(notice ? [notice] : []), ...controller.notices, ...(freshness.notice ? [freshness.notice] : [])];

  const shellProps: ShellProps = {
    tabs,
    sessionTitle:
      control.cycle
        ? // The planbook owns this session's left side, so the title says so:
          // 「总控 · C1 · 计划本」 (design `plan2.jsx`).
          strings.control.title(control.cycle) + strings.planbook.titleSuffix
        : kind.title,
    sessionLesson,
    control: controlView(control.isControl, controller.streaming, controller.messages, cycle.today.state),
    contextUsage: contextUsageView(controller.contextUsage, controller.compacting, controller.compact),
    children: (
      <TermScope value={terms} ask={{ messages: controller.messages, answer: controller.answerAsk, send: controller.send, sessionId: controller.sessionId, streaming: controller.streaming }} nextLesson={nextLesson}>
        <UpdateBar {...updateBar} />
        {domainSession.current && domain && <AskSlot skin={skin} domainSession={domainSession} domain={domain} messages={controller.messages} />}
        <Thread
          header={null}
          older={planbook.older}
          messages={fold.messages}
          thinking={controller.thinking}
          noModels={controller.disabled}
          modelsReason={controller.modelsReason}
          intro={intro}
          systemNotes={fold.systemNotes}
          activity={activity}
          pin={pinBoard(controller.messages)} feed={planbook.feed} answerPanel={answerPanel} onOpenAnswers={answers.open} book={bookSession.panel.view} onBookAsk={bookSession.panel.ask} onBookDigest={bookSession.panel.digest} termReader={terms.termReader}
          renderMessage={(message, thinking) => (
            <MessageRenderer slots={skin.slots} content={skin.content} message={message} thinking={thinking} onRetry={controller.retry} onRetract={message.id === controller.lastAnswerId ? controller.retract : undefined} onPrompt={controller.send} readOnly={controller.sessionRole?.kind === "domain"} sessionFile={controller.sessionFile} lastAnswer={message.id === controller.lastAnswerId} onTrashed={canTrashAfterArticle(controller.sessionRole) ? control.openControl : undefined}
              exerciseStatus={(i) => answers.statusOf(message.id, i)} onExerciseOpen={(i) => answers.open(message.id, i)} />
          )}
        />
        <Composer
          streaming={controller.streaming} disabled={controller.disabled}
          onSend={bookSession.current ? bookSession.send : domainSession.send} onStop={controller.stop} onRetract={controller.retract} onRetry={controller.retry}
          restoreDraft={bookSession.panel.draft ?? controller.retractedDraft}
          onRestoreDraftTaken={bookSession.takeDraft}
          commandsOpen={slash.open}
          commandGroups={slash.groups}
          commands={slash.commands}
          selectedCommand={slash.selected}
          onSelectCommand={slash.select}
          onRunCommand={runCommand}
          onCloseCommands={slash.close}
          onInput={slash.update}
          focusRequest={focusRequest}
          lessonActions={lessonButtons} lessonError={lessonError}
          compactDialog={compact.dialog}
          placeholder={kind.placeholder}
        />
      </TermScope>
    ),
    skins: appearance.skinChoices,
    activeSkin: loadedId,
    onSelectSkin: appearance.onSelectSkin,
    bodyFont: settings.bodyFont,
    onBodyFont: appearance.onBodyFont,
    bodyScale: settings.bodyScale,
    onBodyScale: appearance.onBodyScale,
    skinOptions: appearance.skinOptions,
    onSkinOption: appearance.onSkinOption,
    onWindowBackground: appearance.onWindowBackground,
    models: controller.models,
    currentModel: controller.currentModel,
    onSelectModel: controller.setModel,
    thinkingLevel: controller.thinkingLevel,
    thinkingLevels: controller.thinkingLevels,
    onSelectThinking: controller.setThinkingLevel,
    onNewSession: handleNewSession, onOpenBook: bookSession.open,
    onOpenSessions: sessionList.requestOpen,
    sessions: sessionsView, history: planbook.history,
    agentStatus: controller.agentStatus,
    notices,
    onDismissNotice: (index) => {
      const target = routeDismiss(index, notice ? 1 : 0, controller.notices.length, freshness.notice !== null);
      if (target.kind === "chat") controller.dismissNotice();
      else if (target.kind === "freshness") freshness.dismiss();
    },
    tools: toolDescriptors(),
    activeTool,
    toolRequest,
    onOpenTool: openTool,
    focusMode,
    onToggleFocus: () => setFocusMode((value) => !value),
    onPrompt: controller.send,
    panels,
    planbook: control.isControl ? (
      <ControlPanel
        {...planbook.panelProps}
        todayCard={
          planbook.panelShowCard && planbook.card ? <ControlCard {...planbook.card} older={null} /> : null
 }
      />
    ) : domainSession.current && domain && domain.page !== null ? (
      <DomainSlot
        skin={skin}
        domainSession={domainSession}
        domain={domain}
        controller={controller}
        answers={answers}
      />
    ) : null,
    chatOpen: chat.open,
    onToggleChat: chat.toggle,
  };

  return (
    <LearningProvider settings={settings.learning} update={update}>
      <Shell {...shellProps} />
      {editingDay && (
        <DayEditor
          date={editingDay.date}
          title={dayTitle(editingDay.date)}
          initialText={editingDay.text}
          savePath={editingDay.date}
          onSave={(text) => {
            void calendar.writeNote(editingDay.date, text);
            // After saving, the detail box should show the day just written.
            calendar.select(editingDay.date);
            setEditingDay(null);
          }}
          onCancel={() => setEditingDay(null)}
        />
      )}
    </LearningProvider>
  );
}
