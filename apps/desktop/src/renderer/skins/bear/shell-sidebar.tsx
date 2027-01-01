import { useEffect, type ReactElement } from "react";
import type { ToolId } from "../contract.js";
import type { SidebarView } from "../../core/nav/sidebar-view.js";
import type { Folder } from "../../core/nav/folders.js";
import type { CreateSubjectApi } from "../../core/nav/use-create-subject.js";
import type { SidebarUpdateOutcome } from "../../core/nav/use-sidebar-layout.js";
import type { PanelTile } from "../../core/board/panel.js";
import type { NavPage } from "../../core/nav/use-nav-page.js";
import { BearSidebar } from "./sidebar.js";
import type { ShellCanvasSidebar } from "./shell-with-sidebar-canvas.js";
import type { SidebarLayout, SidebarLayoutOp } from "@shared/sidebar-layout.js";

export interface ShellSidebarProps {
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
  onOpenSubject(id: string): void;
  onOpenSubjectPage(id: string): void;
  onRenameSubject?: (id: string, title: string) => Promise<unknown> | void;
  onTrashSubject?: (id: string, name: string) => boolean | void;
  autoRenameKey?: string | null | undefined;
  onAutoRenameStarted?: (() => void) | undefined;
  subjectId: string | null;
  subjectsReady: boolean;
  layout: SidebarLayout | null;
  subjectLayers: Readonly<Record<string, string>> | null;
  onLayoutOp(op: SidebarLayoutOp): Promise<SidebarUpdateOutcome>;
  onToast(message: string, undo?: () => void): void;
  onClearToast(): void;
  trashCount: number;
  canvas: ShellCanvasSidebar;
}

export function ShellSidebar(props: ShellSidebarProps): ReactElement {
  const { floating, collapse } = props;
  const dismiss = (): void => {
    if (floating) collapse();
  };
  const onPage = (page: NavPage): void => {
    props.onPage(page);
    dismiss();
  };
  const onPickSession = (file: string): void => {
    props.onPickSession(file);
    dismiss();
  };
  const onOpenSubject = (id: string): void => {
    props.onOpenSubject(id);
    dismiss();
  };
  const onOpenSubjectPage = (id: string): void => {
    props.onOpenSubjectPage(id);
    dismiss();
  };
  const createSubject = {
    ...props.createSubject,
    create: async (title: string): Promise<boolean> => {
      const ok = await props.createSubject.create(title);
      if (ok) dismiss();
      return ok;
    },
    ...(props.createSubject.createIn === undefined
      ? {}
      : {
          createIn: async (title: string, onOpened?: (id: string) => void) => {
            const result = await props.createSubject.createIn!(title, onOpened);
            if (result !== null) dismiss();
            return result;
          },
        }),
  };
  const onOpenTool = (tool: ToolId): void => {
    props.onOpenTool(tool);
    dismiss();
  };
  const onOpenCanvas = (id: string): void => {
    props.canvas.onOpenCanvas(id);
    dismiss();
  };
  useEffect(() => {
    if (!floating) return;
    const onPointerDown = (event: PointerEvent): void => {
      const target = event.target;
      if (!(target instanceof Element)) return;
      if (target.closest(".bear-side, .bear-menu, .bear-pop, [data-radix-popper-content-wrapper]") !== null) return;
      collapse();
    };
    document.addEventListener("pointerdown", onPointerDown);
    return () => document.removeEventListener("pointerdown", onPointerDown);
  }, [floating, collapse]);
  return (
    <BearSidebar
      view={props.view}
      page={props.page}
      onPage={onPage}
      collapsed={props.collapsed}
      onToggle={props.onToggle}
      onOpenTool={onOpenTool}
      tiles={props.tiles}
      folders={props.folders}
      createSubject={createSubject}
      onPickSession={onPickSession}
      onOpenSubject={onOpenSubject}
      onOpenSubjectPage={onOpenSubjectPage}
      {...(props.onRenameSubject === undefined ? {} : { onRenameSubject: props.onRenameSubject })}
      {...(props.onTrashSubject === undefined ? {} : { onTrashSubject: props.onTrashSubject })}
      {...(props.autoRenameKey === undefined ? {} : { autoRenameKey: props.autoRenameKey })}
      {...(props.onAutoRenameStarted === undefined ? {} : { onAutoRenameStarted: props.onAutoRenameStarted })}
      subjectId={props.subjectId}
      subjectsReady={props.subjectsReady}
      layout={props.layout}
      subjectLayers={props.subjectLayers}
      onLayoutOp={props.onLayoutOp}
      onToast={props.onToast}
      onClearToast={props.onClearToast}
      trashCount={props.trashCount}
      {...props.canvas}
      onOpenCanvas={onOpenCanvas}
    />
  );
}
