import type { Dispatch, SetStateAction } from "react";
import { pickSubjectHomeCanvas } from "@shared/canvas-home.js";
import type { Folder } from "../../core/nav/folders.js";
import type { SidebarView } from "../../core/nav/sidebar-view.js";
import type { NavPage } from "../../core/nav/use-nav-page.js";
import { useCreateSubject, type CreateSubjectApi } from "../../core/nav/use-create-subject.js";
import type { SidebarLayoutState } from "../../core/nav/use-sidebar-layout.js";
import type { PanelTile } from "../../core/board/panel.js";
import type { CanvasType } from "@shared/canvas-types.js";
import type { ToolId } from "../contract.js";
import type { ShellSidebarProps } from "./shell-sidebar.js";
import type { useShellCanvas } from "./shell-with-sidebar-canvas.js";
import type { SubjectPageProps } from "./subject-page.js";
import { withDomain, type DomainsSink } from "./tiles-context.js";
import type { SessionsView } from "../contract.js";

export interface ShellSidebarWiringInput {
  view: SidebarView;
  page: NavPage;
  collapsed: boolean;
  floating: boolean;
  onToggle(): void;
  collapse(): void;
  onPage(page: NavPage): void;
  onOpenTool(tool: ToolId): void;
  tiles: PanelTile[];
  folders: Folder[];
  createSubject: CreateSubjectApi;
  onPickSession(file: string): void;
  onOpenSubjectPage(id: string): void;
  onRenameSubject?: (id: string, title: string) => Promise<unknown> | void;
  onTrashSubject?: (id: string, name: string) => boolean | void;
  autoRenameKey?: string | null | undefined;
  onAutoRenameStarted?: (() => void) | undefined;
  subjectId: string | null;
  trashCount: number;
  canvas: ReturnType<typeof useShellCanvas>;
  domains: DomainsSink | null;
  subjectsReady: boolean;
  layoutState: SidebarLayoutState;
  subjectLayers?: Readonly<Record<string, string>> | null;
}

export interface ShellSidebarWiringResult {
  props: ShellSidebarProps;
  subjectCanvasId: string | null;
  subjectCanvasTitle: string;
}

export function useShellSidebarWiring(input: ShellSidebarWiringInput): ShellSidebarWiringResult {
  const { canvas, domains, page } = input;
  const subjectOpen = canvas.subjectOpen;
  const activeCanvas =
    page === "canvas"
      ? canvas.sidebar.canvases.find((item) => item.id === canvas.sidebar.canvasId)
      : undefined;
  const listedSubject =
    activeCanvas !== undefined &&
    activeCanvas.broken !== true &&
    activeCanvas.home === true &&
    activeCanvas.subject !== null &&
    pickSubjectHomeCanvas(canvas.sidebar.canvases, activeCanvas.subject)?.id === activeCanvas.id
      ? activeCanvas.subject
      : null;
  const subjectCanvasId =
    activeCanvas !== undefined
      ? listedSubject
      : subjectOpen.opened?.canvasId === canvas.sidebar.canvasId
        ? subjectOpen.opened.subject
        : null;
  const subjectCanvasTitle =
    subjectCanvasId === null
      ? ""
      : (domains?.domains.find((domain) => domain.id === subjectCanvasId)?.title ??
        activeCanvas?.title ??
        subjectCanvasId);
  const highlight =
    page === "subject" ? input.subjectId : page === "canvas" ? subjectCanvasId : null;
  const props: ShellSidebarProps = {
    view: input.view,
    page,
    collapsed: input.collapsed,
    floating: input.floating,
    onToggle: input.onToggle,
    collapse: input.collapse,
    onPage: (next) => {
      subjectOpen.cancel();
      input.onPage(next);
    },
    onOpenTool: input.onOpenTool,
    tiles: input.tiles,
    folders: input.folders,
    createSubject: input.createSubject,
    onPickSession: (file) => {
      subjectOpen.cancel();
      input.onPickSession(file);
    },
    onOpenSubject: subjectOpen.open,
    onOpenSubjectPage: (id) => {
      subjectOpen.cancel();
      input.onOpenSubjectPage(id);
    },
    ...(input.onRenameSubject === undefined ? {} : { onRenameSubject: input.onRenameSubject }),
    ...(input.onTrashSubject === undefined ? {} : { onTrashSubject: input.onTrashSubject }),
    ...(input.autoRenameKey === undefined ? {} : { autoRenameKey: input.autoRenameKey }),
    ...(input.onAutoRenameStarted === undefined ? {} : { onAutoRenameStarted: input.onAutoRenameStarted }),
    subjectId: highlight,
    subjectsReady: input.subjectsReady,
    layout: input.layoutState.layout,
    subjectLayers: input.subjectLayers ?? null,
    onLayoutOp: input.layoutState.update,
    onToast: canvas.showToast,
    onClearToast: canvas.clearToast,
    trashCount: input.trashCount,
    canvas: {
      ...canvas.sidebar,
      onOpenCanvas: (id, fitAll) => {
        subjectOpen.cancel();
        canvas.sidebar.onOpenCanvas(id, fitAll);
      },
      onCreateCanvas: (type?: CanvasType) => {
        subjectOpen.cancel();
        return canvas.sidebar.onCreateCanvas(type);
      },
    },
  };
  return { props, subjectCanvasId, subjectCanvasTitle };
}

export function subjectTitleOf(domains: DomainsSink | null, subjectId: string | null): string {
  if (subjectId === null) return "";
  return domains?.domains.find((domain) => domain.id === subjectId)?.title ?? "";
}

export function subjectAskSessions(
  groups: SessionsView["groups"],
  subjectId: string | null,
): SubjectPageProps["askSessions"] {
  if (subjectId === null) return [];
  return groups.flatMap((group) =>
    group.rows
      .filter((row) => row.kind === "domain" && row.slug === subjectId)
      .map((row) => ({
        file: row.file,
        title: row.question ?? row.title,
        time: row.time,
        date: group.date,
      })),
  );
}

export function useShellCreateSubject(
  setDomains: Dispatch<SetStateAction<DomainsSink | null>>,
  openSubject: (id: string) => void,
): CreateSubjectApi {
  return useCreateSubject({
    open: (id, title) => {
      setDomains((current) => withDomain(current, id, title));
      openSubject(id);
    },
  });
}
