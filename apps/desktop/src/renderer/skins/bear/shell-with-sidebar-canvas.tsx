import { useCallback, useRef, useState, type JSX, type ReactNode } from "react";
import { pickSubjectHomeCanvas } from "@shared/canvas-home.js";
import type { CanvasLearningRef, CanvasListItem } from "@shared/canvas-doc.js";
import type { CanvasType } from "@shared/canvas-types.js";
import type { CanvasesResource } from "../../core/canvas/use-canvases.js";
import type { SessionsView } from "../contract.js";
import { useCanvasTrash, type CanvasTrashView } from "../../core/canvas/use-canvas-trash.js";
import { useSubjectCanvas, type SubjectCanvasController } from "../../core/canvas/use-subject-canvas.js";
import { recentCanvasId, resolveCurrentCanvasId, writeCurrentCanvasId } from "../../core/canvas/current.js";
import { canvasStrings } from "../../core/canvas/strings.js";
import type { NavPage } from "../../core/nav/use-nav-page.js";
import type { CanvasPageProps } from "./canvas-page.js";
import { CanvasPageToast, useCanvasPageToast } from "./canvas-page-parts.js";

export interface ShellCanvasSidebar {
  canvases: readonly CanvasListItem[];
  canvasId: string | null;
  onOpenCanvas: (id: string, fitAll?: boolean) => void;
  onCreateCanvas: (type?: CanvasType) => Promise<string | null>;
  onRenameCanvas: (id: string, title: string) => void;
  onTrashCanvas: (id: string) => void;
  onChangeCanvasType: (id: string, type: CanvasType) => void;
}

export function useSidebarDataKeeper(
  page: NavPage,
  todayActive: boolean,
  planbook: ReactNode,
  missing: boolean,
): boolean {
  const [keep, setKeep] = useState(false);
  const sidebarPage = page === "canvas" || page === "learning";
  if (sidebarPage && todayActive && planbook !== null && missing && !keep) setKeep(true);
  if (!sidebarPage && keep) setKeep(false);
  return keep && sidebarPage && todayActive && planbook !== null;
}

function reasonOf(reason: unknown): string {
  return reason instanceof Error ? reason.message : String(reason);
}

export function ShellCanvasToast({
  toast,
  onClose,
}: {
  toast: { message: string; undo?: (() => void) | undefined; undoLabel?: string | undefined } | null;
  onClose: () => void;
}): JSX.Element | null {
  if (toast === null) return null;
  return <CanvasPageToast message={toast.message} onUndo={toast.undo} undoLabel={toast.undoLabel} onClose={onClose} />;
}

export interface ShellCanvasFoldersInput {
  canvasSubjects: string[];
  canvasLearning: Record<string, CanvasLearningRef | null>;
  canvasFinished: Record<string, string[]>;
  openSubjectCanvas: (subjectId: string) => void;
}

export function useShellCanvas(
  canvases: CanvasesResource,
  page: NavPage,
  goPage: (page: NavPage) => void,
  sessions?: Pick<SessionsView, "courseFiles" | "courseLessonSessions"> | undefined,
  guardOpen?: ((subjectId: string, proceed: () => void) => void) | undefined,
  sidebarCollapsed = false,
): {
  sidebar: ShellCanvasSidebar;
  page: CanvasPageProps;
  foldersInput: ShellCanvasFoldersInput;
  subjectOpen: SubjectCanvasController;
  trash: CanvasTrashView;
  trashCount: number;
  newCanvasRenameKey: string | null;
  onNewCanvasRenameStarted: () => void;
  toast: { message: string; undo?: (() => void) | undefined; undoLabel?: string | undefined } | null;
  clearToast: () => void;
  showToast: (message: string, undo?: (() => void) | undefined, undoLabel?: string | undefined) => void;
} {
  const trash = useCanvasTrash();
  const [canvasId, setCanvasId] = useState<string | null>(null);
  const [fitRequest, setFitRequest] = useState<{ id: string; nonce: number } | null>(null);
  const [newCanvasRenameKey, setNewCanvasRenameKey] = useState<string | null>(null);
  const fitNonceRef = useRef(0);
  const creatingRef = useRef(false);
  const { toast, showToast, clearToast } = useCanvasPageToast();
  const { create, trash: trashCanvas, restore, rename, changeType, items, status } = canvases;
  const changingTypeRef = useRef<Set<string>>(new Set());
  const activeId = canvasId ?? (page === "canvas" ? resolveCurrentCanvasId(items) : null);

  const openCanvas = useCallback(
    (id: string, fitAll = false): void => {
      writeCurrentCanvasId(id);
      setCanvasId(id);
      if (fitAll) {
        fitNonceRef.current += 1;
        setFitRequest({ id, nonce: fitNonceRef.current });
      } else {
        setFitRequest(null);
      }
      goPage("canvas");
    },
    [goPage],
  );

  const subjectOpen = useSubjectCanvas({
    canvases,
    page,
    openCanvas,
    showToast,
    ...(guardOpen === undefined ? {} : { guardOpen }),
  });

  const createCanvas = useCallback((type: CanvasType = "note"): Promise<string | null> => {
    if (creatingRef.current) return Promise.resolve(null);
    creatingRef.current = true;
    return create("", null, type)
      .then((id) => {
        creatingRef.current = false;
        if (id === null) return null;
        writeCurrentCanvasId(id);
        setCanvasId(id);
        if (type === "note" && !sidebarCollapsed) setNewCanvasRenameKey(`canvas:${id}`);
        goPage("canvas");
        return id;
      })
      .catch(() => {
        creatingRef.current = false;
        return null;
      });
  }, [create, goPage, sidebarCollapsed]);

  const renameCanvas = useCallback(
    (id: string, title: string): void => {
      void rename(id, title);
    },
    [rename],
  );

  const trashFromSidebar = useCallback(
    (id: string): void => {
      void trashCanvas(id).then((entryId) => {
        if (entryId === null) return;
        showToast(canvasStrings.trashedCanvas, () => {
          void restore(entryId).then((restoredId) => {
            if (restoredId === null) return;
            clearToast();
            openCanvas(restoredId);
          });
        });
        if (page === "canvas" && id === activeId) {
          const next = recentCanvasId(items.filter((item) => item.id !== id));
          writeCurrentCanvasId(next);
          setCanvasId(next);
        }
      });
    },
    [trashCanvas, restore, showToast, clearToast, openCanvas, page, activeId, items],
  );

  const changeCanvasType = useCallback(
    (id: string, type: CanvasType): void => {
      if (changingTypeRef.current.has(id)) return;
      changingTypeRef.current.add(id);
      void changeType(id, type)
        .then((result) => {
          if (!result.ok) {
            showToast(canvasStrings.changeTypeFailed(result.error));
            return;
          }
          showToast(canvasStrings.typeChanged(type), () => {
            void result.undo().then((ok) => {
              if (ok) clearToast();
            });
          });
        })
        .catch((reason: unknown) => {
          showToast(canvasStrings.changeTypeFailed(reasonOf(reason)));
        })
        .finally(() => {
          changingTypeRef.current.delete(id);
        });
    },
    [changeType, showToast, clearToast],
  );

  const onOpen = useCallback((id: string | null): void => {
    setCanvasId(id);
  }, []);

  const canvasSubjects = [...new Set(items.flatMap((item) => item.broken !== true && item.home === true && item.subject !== null ? [item.subject] : []))];
  const canvasLearning: Record<string, CanvasLearningRef | null> = {};
  const canvasFinished: Record<string, string[]> = {};
  for (const subject of canvasSubjects) {
    const home = pickSubjectHomeCanvas(items, subject);
    canvasLearning[subject] = home?.learning ?? null;
    if (home?.finished !== undefined) canvasFinished[subject] = home.finished;
  }
  const foldersInput: ShellCanvasFoldersInput = {
    canvasSubjects,
    canvasLearning,
    canvasFinished,
    openSubjectCanvas: subjectOpen.open,
  };

  return {
    sidebar: {
      canvases: items,
      canvasId: activeId,
      onOpenCanvas: openCanvas,
      onCreateCanvas: createCanvas,
      onRenameCanvas: renameCanvas,
      onTrashCanvas: trashFromSidebar,
      onChangeCanvasType: changeCanvasType,
    },
    foldersInput,
    subjectOpen,
    page: {
      canvasId,
      items,
      create: (type: CanvasType = "note") => create("", null, type),
      rename,
      onOpen,
      courseFiles: sessions?.courseFiles,
      courseLessonSessions: sessions?.courseLessonSessions,
      itemsLoading: status === "loading",
      fitAllRequest: fitRequest,
    },
    trash,
    trashCount: trash.entries.length,
    newCanvasRenameKey,
    onNewCanvasRenameStarted: () => setNewCanvasRenameKey(null),
    toast,
    clearToast,
    showToast,
  };
}
