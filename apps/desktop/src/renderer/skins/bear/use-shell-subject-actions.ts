import { useCallback, useEffect, type Dispatch, type MutableRefObject, type SetStateAction } from "react";
import type { CanvasListItem } from "@shared/canvas-doc.js";
import type { Folder } from "../../core/nav/folders.js";
import type { SidebarLayoutState } from "../../core/nav/use-sidebar-layout.js";
import type { SubjectTrashView } from "../../core/nav/subject-trash.js";
import { navStrings } from "../../core/nav/strings.js";
import { isSubjectWriting } from "../../core/canvas/writing-busy.js";
import type { DomainsSink } from "./tiles-context.js";
import { useSubjectOpenGuard, type SubjectOpenGuard } from "./use-subject-open-guard.js";
import { useSubjectRename } from "./use-subject-rename.js";
import { useSubjectTrash } from "./use-subject-trash.js";

export function useShellSubjectActions(input: {
  domains: DomainsSink | null;
  setDomains: Dispatch<SetStateAction<DomainsSink | null>>;
  folders: readonly Folder[];
  layoutState: SidebarLayoutState;
  canvases: readonly CanvasListItem[];
  showToast: (message: string, undo?: () => void) => void;
  clearToast: () => void;
  reloadLibrary: () => void;
  cancelStudy: () => void;
  viewingSubjectId: string | null;
  leaveSubject: () => void;
  guardRef: MutableRefObject<SubjectOpenGuard | null>;
}): {
  onRenameSubject: (id: string, title: string) => Promise<boolean>;
  onTrashSubject: (id: string, name: string) => boolean;
  subjectTrash: SubjectTrashView;
  guard: SubjectOpenGuard;
} {
  const {
    domains,
    setDomains,
    folders,
    layoutState,
    canvases,
    showToast,
    clearToast,
    reloadLibrary,
    cancelStudy,
    viewingSubjectId,
    leaveSubject,
    guardRef,
  } = input;
  const titleOf = useCallback(
    (id: string): string | null =>
      domains?.domains.find((domain) => domain.id === id)?.title ??
      folders.find((folder) => folder.key === `subject:${id}`)?.name ??
      null,
    [domains, folders],
  );
  const setTitle = useCallback(
    (id: string, title: string): void => {
      setDomains((current) => {
        if (current === null) return current;
        const exists = current.domains.some((domain) => domain.id === id);
        return {
          ...current,
          domains: exists
            ? current.domains.map((domain) => (domain.id === id ? { ...domain, title } : domain))
            : [...current.domains, { id, title, courses: [] }],
        };
      });
    },
    [setDomains],
  );
  const rename = useSubjectRename({
    titleOf,
    setTitle,
    onToast: showToast,
    onClearToast: clearToast,
    onLibraryReload: reloadLibrary,
  });
  const subjectTrash = useSubjectTrash({
    layout: layoutState.layout,
    loaded: layoutState.loaded,
    subjects: domains?.domains ?? [],
    update: layoutState.update,
    onToast: showToast,
  });
  const guard = useSubjectOpenGuard({
    layout: layoutState.layout,
    loaded: layoutState.loaded,
    titleOf: (id) => titleOf(id) ?? id,
    update: layoutState.update,
    onRestoreFailed: (reason) => showToast(navStrings.sidebarUpdateFailed(reason)),
    onCancelled: cancelStudy,
  });
  useEffect(() => {
    guardRef.current = guard;
  }, [guard, guardRef]);
  const onTrashSubject = (id: string, name: string): boolean => {
    if (isSubjectWriting(canvases, id)) {
      showToast(navStrings.subjectBusy(name));
      return false;
    }
    if (viewingSubjectId === id) leaveSubject();
    return true;
  };
  return {
    onRenameSubject: rename.onRenameSubject,
    onTrashSubject,
    subjectTrash,
    guard,
  };
}
