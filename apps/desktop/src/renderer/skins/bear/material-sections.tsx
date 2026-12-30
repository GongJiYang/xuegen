import { Fragment, useEffect, useRef, useState, type JSX } from "react";
import type { MaterialSection } from "@shared/material.js";
import type { CanvasDocNode } from "@shared/canvas-doc.js";
import { isBodySection } from "@shared/section-body.js";
import type { SectionTone } from "@shared/canvas-tone.js";
import { conceptStrings } from "../../core/canvas/concept-strings.js";
import { canvasStrings } from "../../core/canvas/strings.js";
import { useCanvasPlugin } from "../../core/canvas/plugins-context.js";
import { sectionGroups, sectionRange } from "../../core/canvas/material-view.js";
import { getTeachRequest, teachKey } from "../../core/canvas/teach-store.js";
import type { SectionProgress } from "../../core/canvas/teach-view.js";

export interface MaterialListUiState {
  expanded: ReadonlySet<string>;
  scrollTop: number;
}

export interface MaterialListStore {
  get(materialId: string): MaterialListUiState | undefined;
  set(materialId: string, state: MaterialListUiState): void;
}

function SectionRow({
  section,
  hasChildren,
  open,
  onToggle,
  format,
  canvasId,
  materialId,
  progress,
  tone,
  onTeach,
  onShow,
  concept,
  onShowConcept,
  pageOffset,
}: {
  section: MaterialSection;
  hasChildren: boolean;
  open: boolean;
  onToggle: () => void;
  format: "pdf" | "epub" | "md";
  canvasId: string;
  materialId: string;
  progress: SectionProgress | undefined;
  tone: SectionTone | undefined;
  onTeach: ((sectionId: string) => void) | undefined;
  onShow: ((sectionId: string) => void) | undefined;
  concept?: CanvasDocNode | undefined;
  onShowConcept?: ((nodeId: string) => void) | undefined;
  pageOffset?: number | undefined;
}): JSX.Element {
  const teachOn = useCanvasPlugin("teach");
  const range = sectionRange(section, format, pageOffset);
  const state = progress ?? { status: "none" as const, lastCardId: null, done: false, total: 0 };
  const request = canvasId === "" ? undefined : getTeachRequest(teachKey(canvasId, materialId, section.id));
  const pending = request !== undefined && (request.pendingNext || request.skeleton);
  const status = pending && state.status === "none" ? "teaching" : state.status;
  const canTeach = !hasChildren;
  const body = isBodySection(section.title);
  return (
    <div className="bear-mat-sec" data-level={String(section.level)}>
      {hasChildren ? (
        <button
          type="button"
          className="bear-mat-tri"
          aria-expanded={open}
          aria-label={
            open
              ? canvasStrings.collapseSection(section.title)
              : canvasStrings.expandSection(section.title)
          }
          onClick={onToggle}
        >
          {open ? "▾" : "▸"}
        </button>
      ) : (
        <span className="bear-mat-tri-gap" aria-hidden="true" />
      )}
      <span className="bear-mat-sec-title">{section.title}</span>
      {canTeach && status !== "none" ? (
        <span className="bear-mat-end">
          <button
            type="button"
            className="bear-mat-act bear-mat-act--status"
            data-status={status}
            aria-label={canvasStrings.teachGo}
            title={range ?? undefined}
            onClick={() => onShow?.(section.id)}
          >
            <span className="bear-mat-act-idle">
              <span className="bear-mat-sec-dot" data-tone={tone} aria-hidden="true" />
              {status === "teaching" ? canvasStrings.teachTeaching : canvasStrings.teachDone}
            </span>
            <span className="bear-mat-act-hover">{canvasStrings.teachGo}</span>
          </button>
        </span>
      ) : canTeach && body && concept !== undefined ? (
        <span className="bear-mat-end bear-mat-end--multi" data-teach-off={teachOn ? undefined : ""}>
          {range !== null && <span className="bear-mat-range">{range}</span>}
          <button
            type="button"
            className="bear-mat-act bear-mat-act--status"
            data-status="done"
            title={range ?? undefined}
            onClick={() => onShowConcept?.(concept.id)}
          >
            <span className="bear-mat-sec-dot" data-tone={tone} aria-hidden="true" />
            {conceptStrings.learned}
          </button>
          {teachOn && (
            <button
              type="button"
              className="bear-mat-act bear-mat-act--hover"
              onClick={() => onTeach?.(section.id)}
            >
              {canvasStrings.teachSection}
            </button>
          )}
        </span>
      ) : canTeach && body && status === "none" ? (
        <span className="bear-mat-end" data-teach-off={teachOn ? undefined : ""}>
          {range !== null && <span className="bear-mat-range">{range}</span>}
          {teachOn && (
            <button
              type="button"
              className="bear-mat-act bear-mat-act--hover"
              onClick={() => onTeach?.(section.id)}
            >
              {canvasStrings.teachSection}
            </button>
          )}
        </span>
      ) : (
        range !== null && <span className="bear-mat-range">{range}</span>
      )}
    </div>
  );
}

export function MaterialSections({
  sections,
  format,
  canvasId,
  materialId,
  progress,
  onTeach,
  onShow,
  listStore,
  tones,
  concepts,
  onShowConcept,
  pageOffset,
}: {
  sections: readonly MaterialSection[];
  format: "pdf" | "epub" | "md";
  pageOffset?: number | undefined;
  canvasId: string;
  materialId: string;
  progress: Readonly<Record<string, SectionProgress>>;
  onTeach: ((sectionId: string) => void) | undefined;
  onShow: ((sectionId: string) => void) | undefined;
  listStore?: MaterialListStore | undefined;
  tones?: ReadonlyMap<string, SectionTone> | undefined;
  concepts?: ReadonlyMap<string, CanvasDocNode> | undefined;
  onShowConcept?: ((nodeId: string) => void) | undefined;
}): JSX.Element {
  const [expanded, setExpanded] = useState<ReadonlySet<string>>(
    () => new Set(listStore?.get(materialId)?.expanded ?? []),
  );
  const expandedRef = useRef(expanded);
  const listRef = useRef<HTMLDivElement | null>(null);
  const groups = sectionGroups(sections);

  useEffect(() => {
    expandedRef.current = expanded;
  }, [expanded]);

  useEffect(() => {
    const element = listRef.current;
    if (element === null) return;
    const saved = listStore?.get(materialId);
    if (saved !== undefined) element.scrollTop = saved.scrollTop;
    const save = (): void => {
      listStore?.set(materialId, { expanded: expandedRef.current, scrollTop: element.scrollTop });
    };
    element.addEventListener("scroll", save, { passive: true });
    return () => {
      element.removeEventListener("scroll", save);
      save();
    };
  }, [listStore, materialId]);

  const toggle = (id: string): void => {
    setExpanded((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      if (listStore !== undefined) {
        const scrollTop = listRef.current?.scrollTop ?? listStore.get(materialId)?.scrollTop ?? 0;
        listStore.set(materialId, { expanded: next, scrollTop });
      }
      return next;
    });
  };

  return (
    <div className="bear-mat-list" ref={listRef}>
      {groups.map((group) => {
        const open = expanded.has(group.top.id);
        const topChildren = group.subchildren[group.top.id] ?? [];
        const hasChildren = group.children.length > 0 || topChildren.length > 0;
        return (
          <div key={group.top.id} className="bear-mat-group">
            <SectionRow
              section={group.top}
              hasChildren={hasChildren}
              open={open}
              onToggle={() => toggle(group.top.id)}
              format={format}
              canvasId={canvasId}
              materialId={materialId}
              progress={progress[group.top.id]}
              tone={tones?.get(group.top.id) ?? 1}
              onTeach={onTeach}
              onShow={onShow}
              concept={concepts?.get(group.top.id)}
              onShowConcept={onShowConcept}
              pageOffset={pageOffset}
            />
            {open && (
              <>
                {group.children.map((child) => {
                  const sub = group.subchildren[child.id] ?? [];
                  const childOpen = expanded.has(child.id);
                  return (
                    <Fragment key={child.id}>
                      <SectionRow
                        section={child}
                        hasChildren={sub.length > 0}
                        open={childOpen}
                        onToggle={() => toggle(child.id)}
                        format={format}
                        canvasId={canvasId}
                        materialId={materialId}
                        progress={progress[child.id]}
                        tone={tones?.get(child.id) ?? 1}
                        onTeach={onTeach}
                        onShow={onShow}
                        concept={concepts?.get(child.id)}
                        onShowConcept={onShowConcept}
                        pageOffset={pageOffset}
                      />
                      {childOpen &&
                        sub.map((grand) => (
                          <SectionRow
                            key={grand.id}
                            section={grand}
                            hasChildren={false}
                            open={false}
                            onToggle={() => undefined}
                            format={format}
                            canvasId={canvasId}
                            materialId={materialId}
                            progress={progress[grand.id]}
                            tone={tones?.get(grand.id) ?? 1}
                            onTeach={onTeach}
                            onShow={onShow}
                            concept={concepts?.get(grand.id)}
                            onShowConcept={onShowConcept}
                            pageOffset={pageOffset}
                          />
                        ))}
                    </Fragment>
                  );
                })}
                {topChildren.map((grand) => (
                  <SectionRow
                    key={grand.id}
                    section={grand}
                    hasChildren={false}
                    open={false}
                    onToggle={() => undefined}
                    format={format}
                    canvasId={canvasId}
                    materialId={materialId}
                    progress={progress[grand.id]}
                    tone={tones?.get(grand.id) ?? 1}
                    onTeach={onTeach}
                    onShow={onShow}
                    concept={concepts?.get(grand.id)}
                    onShowConcept={onShowConcept}
                    pageOffset={pageOffset}
                  />
                ))}
              </>
            )}
          </div>
        );
      })}
    </div>
  );
}
