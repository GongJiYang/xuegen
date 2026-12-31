import { useCallback, useEffect, useState, type JSX } from "react";
import type { CanvasListItem } from "@shared/canvas-doc.js";
import type { CanvasType } from "@shared/canvas-types.js";
import type { CourseLessonSessions } from "@shared/protocol.js";
import type { SessionGroup } from "../../core/board/session-list.js";
import { canvasStrings } from "../../core/canvas/strings.js";
import { resolveCurrentCanvasId, writeCurrentCanvasId } from "../../core/canvas/current.js";
import { useCanvasDoc } from "../../core/canvas/use-canvas-doc.js";
import { CanvasPluginsProvider } from "../../core/canvas/plugins-context.js";
import { CanvasPageCanvas } from "./canvas-page-canvas.js";
import { CanvasPageError, CanvasPageNoCanvas } from "./canvas-page-parts.js";

export interface CanvasPageProps {
  canvasId: string | null;
  items: readonly CanvasListItem[];
  create: (type?: CanvasType) => Promise<string | null>;
  rename: (id: string, title: string) => Promise<boolean>;
  onOpen: (id: string | null) => void;
  itemsLoading?: boolean;
  autoFocusTitle?: boolean;
  onAutoFocusHandled?: () => void;
  fitAllRequest?: { id: string; nonce: number } | null | undefined;
  sessionGroups?: readonly SessionGroup[] | undefined;
  onOpenSession?: ((file: string) => void) | undefined;
  courseFiles?: Readonly<Record<string, string>> | undefined;
  courseLessonSessions?: Readonly<Record<string, CourseLessonSessions>> | undefined;
  onStudyCourse?: ((courseSlug: string, lessonId: string) => void) | undefined;
  agentReady?: boolean | undefined;
  onMakeCards?: ((slug: string, text: string) => void) | undefined;
  hideTitle?: boolean | undefined;
  onCanvasChanged?: (() => void) | undefined;
}

function CanvasPageReady({
  canvasId,
  doc,
  store,
  autoFocusTitle,
  onTitleFocusHandled,
  rename,
  fitAllRequest,
  sessionGroups,
  onOpenSession,
  courseFiles,
  courseLessonSessions,
  onStudyCourse,
  agentReady,
  onMakeCards,
  hideTitle = false,
  onCanvasChanged,
}: {
  canvasId: string;
  doc: NonNullable<ReturnType<typeof useCanvasDoc>["doc"]>;
  store: ReturnType<typeof useCanvasDoc>;
  autoFocusTitle: boolean;
  onTitleFocusHandled: () => void;
  rename: (id: string, title: string) => Promise<boolean>;
  fitAllRequest?: { id: string; nonce: number } | null | undefined;
  sessionGroups?: readonly SessionGroup[] | undefined;
  onOpenSession?: ((file: string) => void) | undefined;
  courseFiles?: Readonly<Record<string, string>> | undefined;
  courseLessonSessions?: Readonly<Record<string, CourseLessonSessions>> | undefined;
  onStudyCourse?: ((courseSlug: string, lessonId: string) => void) | undefined;
  agentReady?: boolean | undefined;
  onMakeCards?: ((slug: string, text: string) => void) | undefined;
  hideTitle?: boolean | undefined;
  onCanvasChanged?: (() => void) | undefined;
}): JSX.Element {
  return (
    <CanvasPageCanvas
      canvasId={canvasId}
      doc={doc}
      store={store}
      autoFocusTitle={autoFocusTitle}
      onTitleFocusHandled={onTitleFocusHandled}
      rename={rename}
      fitAllRequest={fitAllRequest}
      sessionGroups={sessionGroups}
      onOpenSession={onOpenSession}
      courseFiles={courseFiles}
      courseLessonSessions={courseLessonSessions}
      onStudyCourse={onStudyCourse}
      agentReady={agentReady}
      onMakeCards={onMakeCards}
      hideTitle={hideTitle}
      onCanvasChanged={onCanvasChanged}
    />
  );
}

function CanvasPageBody({
  canvasId,
  autoFocusTitle,
  onTitleFocusHandled,
  rename,
  fitAllRequest,
  sessionGroups,
  onOpenSession,
  courseFiles,
  courseLessonSessions,
  onStudyCourse,
  agentReady,
  onMakeCards,
  hideTitle = false,
  onCanvasChanged,
}: {
  canvasId: string;
  autoFocusTitle: boolean;
  onTitleFocusHandled: () => void;
  rename: (id: string, title: string) => Promise<boolean>;
  fitAllRequest?: { id: string; nonce: number } | null | undefined;
  sessionGroups?: readonly SessionGroup[] | undefined;
  onOpenSession?: ((file: string) => void) | undefined;
  courseFiles?: Readonly<Record<string, string>> | undefined;
  courseLessonSessions?: Readonly<Record<string, CourseLessonSessions>> | undefined;
  onStudyCourse?: ((courseSlug: string, lessonId: string) => void) | undefined;
  agentReady?: boolean | undefined;
  onMakeCards?: ((slug: string, text: string) => void) | undefined;
  hideTitle?: boolean | undefined;
  onCanvasChanged?: (() => void) | undefined;
}): JSX.Element {
  const store = useCanvasDoc(canvasId);
  const [showLoading, setShowLoading] = useState(false);

  useEffect(() => {
    if (store.status !== "loading") return;
    const timer = setTimeout(() => setShowLoading(true), 300);
    return () => clearTimeout(timer);
  }, [store.status, canvasId]);

  if (store.status === "ready" && store.doc !== null) {
    return (
      <CanvasPluginsProvider
        plugins={store.doc.xuegen.plugins}
        home={store.doc.xuegen.home === true}
        type={store.doc.xuegen.type}
      >
        <CanvasPageReady
          canvasId={canvasId}
          doc={store.doc}
          store={store}
          autoFocusTitle={autoFocusTitle}
          onTitleFocusHandled={onTitleFocusHandled}
          rename={rename}
          fitAllRequest={fitAllRequest}
          sessionGroups={sessionGroups}
          onOpenSession={onOpenSession}
          courseFiles={courseFiles}
          courseLessonSessions={courseLessonSessions}
          onStudyCourse={onStudyCourse}
          agentReady={agentReady}
          onMakeCards={onMakeCards}
          hideTitle={hideTitle}
          onCanvasChanged={onCanvasChanged}
        />
      </CanvasPluginsProvider>
    );
  }
  if (store.status === "missing") {
    return (
      <div className="bear-canvas-page-empty">
        <CanvasPageError message={canvasStrings.missing} />
      </div>
    );
  }
  if (store.status === "error") {
    return (
      <div className="bear-canvas-page-empty">
        <CanvasPageError message={canvasStrings.openFailed(store.error ?? "")} onRetry={store.retry} />
      </div>
    );
  }
  return (
    <div className="bear-canvas-page-empty">
      {showLoading && <p className="bear-page-loading">{canvasStrings.loading}</p>}
    </div>
  );
}

export function CanvasPage({
  canvasId,
  items,
  create,
  rename,
  onOpen,
  itemsLoading = false,
  autoFocusTitle = false,
  onAutoFocusHandled,
  fitAllRequest,
  sessionGroups,
  onOpenSession,
  courseFiles,
  courseLessonSessions,
  onStudyCourse,
  agentReady,
  onMakeCards,
  hideTitle = false,
  onCanvasChanged,
}: CanvasPageProps): JSX.Element {
  const [creating, setCreating] = useState(false);
  const [focusTitleId, setFocusTitleId] = useState<string | null>(null);
  const effectiveId = canvasId ?? (items.length > 0 ? resolveCurrentCanvasId(items) : null);

  useEffect(() => {
    if (canvasId !== null) {
      writeCurrentCanvasId(canvasId);
      return;
    }
    if (effectiveId === null) return;
    writeCurrentCanvasId(effectiveId);
    onOpen(effectiveId);
  }, [canvasId, effectiveId, onOpen]);

  const createCanvas = useCallback((): void => {
    if (creating) return;
    setCreating(true);
    void create("note")
      .then((id) => {
        if (id === null) return;
        writeCurrentCanvasId(id);
        setFocusTitleId(id);
        onOpen(id);
      })
      .finally(() => setCreating(false));
  }, [creating, create, onOpen]);

  const handleTitleFocus = useCallback((): void => {
    setFocusTitleId(null);
    onAutoFocusHandled?.();
  }, [onAutoFocusHandled]);

  return (
    <div className="bear-canvas-page">
      {effectiveId === null ? (
        itemsLoading ? (
          <div className="bear-canvas-page-empty" />
        ) : (
          <CanvasPageNoCanvas creating={creating} onCreate={createCanvas} />
        )
      ) : (
        <CanvasPageBody
          key={effectiveId}
          canvasId={effectiveId}
          autoFocusTitle={focusTitleId === effectiveId || autoFocusTitle}
          onTitleFocusHandled={handleTitleFocus}
          rename={rename}
          fitAllRequest={fitAllRequest}
          sessionGroups={sessionGroups}
          onOpenSession={onOpenSession}
          courseFiles={courseFiles}
          courseLessonSessions={courseLessonSessions}
          onStudyCourse={onStudyCourse}
          agentReady={agentReady}
          onMakeCards={onMakeCards}
          hideTitle={hideTitle}
          onCanvasChanged={onCanvasChanged}
        />
      )}
    </div>
  );
}
