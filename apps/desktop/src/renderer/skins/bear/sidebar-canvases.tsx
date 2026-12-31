import { useRef, useState, type ReactElement } from "react";
import type { CanvasListItem } from "@shared/canvas-doc.js";
import type { CanvasType } from "@shared/canvas-types.js";
import { pickSubjectHomeCanvas } from "@shared/canvas-home.js";
import { compareText } from "@shared/text-order.js";
import { canvasStrings, canvasTypeName } from "../../core/canvas/strings.js";
import { IconBookOpen, IconCanvas, IconPlus } from "./side-icons.js";

const VISIBLE_COUNT = 8;

function titleOf(item: CanvasListItem): string {
  return item.title === "" ? canvasStrings.untitled : item.title;
}

function timeOf(value: string): number {
  const time = Date.parse(value);
  return Number.isNaN(time) ? 0 : time;
}

export function sidebarCanvasItems(
  items: readonly CanvasListItem[],
  subjectIds: readonly string[] | null,
): CanvasListItem[] {
  const selected = new Set<string>();
  for (const item of items) {
    if (item.broken === true || item.home !== true || item.subject === null) continue;
    const best = pickSubjectHomeCanvas(items, item.subject);
    if (best !== null) selected.add(best.id);
  }
  return items.filter((item) => {
    if (!selected.has(item.id)) return true;
    if (subjectIds === null) return false;
    return item.subject === null || !subjectIds.includes(item.subject);
  });
}

export function filterCanvases(items: readonly CanvasListItem[], query: string): CanvasListItem[] {
  const needle = query.trim().toLowerCase();
  if (needle === "") return [...items];
  return items.filter((item) => titleOf(item).toLowerCase().includes(needle));
}

function sortedCanvases(items: readonly CanvasListItem[]): CanvasListItem[] {
  return [...items].sort((left, right) => {
    const diff = timeOf(right.updated) - timeOf(left.updated);
    if (diff !== 0) return diff;
    return compareText(left.id, right.id);
  });
}

export function SidebarCanvases({
  canvases,
  canvasId,
  active,
  onOpen,
  onCreate,
  onRename,
  onTrash,
  onChangeType,
}: {
  canvases: readonly CanvasListItem[];
  canvasId: string | null;
  active: boolean;
  onOpen: (id: string) => void;
  onCreate: () => void;
  onRename: (id: string, title: string) => void;
  onTrash: (id: string) => void;
  onChangeType: (id: string, type: CanvasType) => void;
}): ReactElement {
  const [expanded, setExpanded] = useState(false);
  const [menuId, setMenuId] = useState<string | null>(null);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const doneRef = useRef(false);
  const moreRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const sorted = sortedCanvases(canvases);
  const shown = expanded ? sorted : sorted.slice(0, VISIBLE_COUNT);
  const rest = sorted.length - VISIBLE_COUNT;

  const startRename = (item: CanvasListItem): void => {
    doneRef.current = false;
    setDraft(item.title);
    setRenamingId(item.id);
    setMenuId(null);
  };

  const commitRename = (id: string): void => {
    if (doneRef.current) return;
    doneRef.current = true;
    setRenamingId(null);
    onRename(id, draft.trim());
  };

  const cancelRename = (): void => {
    doneRef.current = true;
    setRenamingId(null);
  };

  const closeMenuToRow = (id: string): void => {
    setMenuId(null);
    moreRefs.current[id]?.focus();
  };

  return (
    <div className="bear-side-canvases">
      <div className="bear-side-group">
        <span className="bear-side-canvas-label">{canvasStrings.groupTitle}</span>
        <button
          type="button"
          className="bear-side-newfolder"
          aria-label={canvasStrings.newCanvas}
          title={canvasStrings.newCanvas}
          onClick={onCreate}
        >
          <IconPlus size={14} />
        </button>
      </div>
      {shown.map((item) => {
        const shownTitle = titleOf(item);
        const isOn = active && canvasId === item.id;
        const iconType: CanvasType = item.broken === true ? "note" : item.type;
        const targetType: CanvasType = item.type === "book" ? "note" : "book";
        const shownType = item.broken === true ? shownTitle : `${shownTitle} · ${canvasTypeName(item.type)}`;
        return (
          <div className="bear-side-canvas" data-key={item.id} data-type={iconType} key={item.id}>
            {renamingId === item.id ? (
              <input
                className="bear-input bear-input--sm bear-side-folder-input bear-side-canvas-input"
                value={draft}
                autoFocus
                onChange={(event) => setDraft(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter") {
                    event.preventDefault();
                    commitRename(item.id);
                    return;
                  }
                  if (event.key === "Escape") {
                    event.preventDefault();
                    cancelRename();
                  }
                }}
                onBlur={() => {
                  if (!doneRef.current) commitRename(item.id);
                }}
              />
            ) : (
              <div className="bear-side-canvas-row">
                <button
                  type="button"
                  className={
                    "bear-side-item bear-side-sub bear-side-canvas-open" + (isOn ? " is-on" : "")
                  }
                  title={shownType}
                  onClick={() => {
                    setMenuId(null);
                    onOpen(item.id);
                  }}
                >
                  <span className="bear-side-canvas-icon" aria-hidden="true">
                    {iconType === "book" ? <IconBookOpen size={16} /> : <IconCanvas size={16} />}
                  </span>
                  <span className="bear-side-text">{shownTitle}</span>
                  {item.broken === true && <span className="bear-side-date">{canvasStrings.broken}</span>}
                </button>
                <button
                  type="button"
                  className="bear-side-folder-more"
                  aria-label={canvasStrings.moreActions(shownTitle)}
                  aria-expanded={menuId === item.id}
                  ref={(node) => {
                    moreRefs.current[item.id] = node;
                  }}
                  onClick={() => setMenuId((current) => (current === item.id ? null : item.id))}
                >
                  ⋯
                </button>
              </div>
            )}
            {menuId === item.id && (
              <div className="bear-side-folder-menu">
                <button
                  type="button"
                  className="bear-menu-item bear-menu-item--sm"
                  onClick={() => startRename(item)}
                >
                  {canvasStrings.rename}
                </button>
                {item.broken !== true && (
                  <button
                    type="button"
                    className="bear-menu-item bear-menu-item--sm"
                    onClick={() => {
                      closeMenuToRow(item.id);
                      onChangeType(item.id, targetType);
                    }}
                  >
                    {canvasStrings.switchType(targetType)}
                  </button>
                )}
                <button
                  type="button"
                  className="bear-menu-item bear-menu-item--sm"
                  onClick={() => {
                    setMenuId(null);
                    onTrash(item.id);
                  }}
                >
                  {canvasStrings.moveToTrash}
                </button>
              </div>
            )}
          </div>
        );
      })}
      {rest > 0 && !expanded && (
        <button
          type="button"
          className="bear-link bear-link--soft bear-side-more"
          onClick={() => setExpanded(true)}
        >
          {canvasStrings.more(rest)}
        </button>
      )}
    </div>
  );
}
