import { useState, type ReactElement } from "react";
import { suggestAreas, type SidebarArea, type SidebarLayout } from "@shared/sidebar-layout.js";
import type { SidebarEntry } from "../../core/nav/canvas-list.js";
import { navStrings } from "../../core/nav/strings.js";

export function SidebarSuggestion({
  entries,
  layout,
  layers,
  onApply,
  onDismiss,
}: {
  entries: readonly SidebarEntry[];
  layout: SidebarLayout | null;
  layers: Readonly<Record<string, string>> | null | undefined;
  onApply(areas: SidebarArea[]): void;
  onDismiss(): void;
}): ReactElement | null {
  const [preview, setPreview] = useState(false);
  if (layout === null || layers === null || layers === undefined) return null;
  const suggested = suggestAreas(entries, layers, layout);
  if (suggested.length === 0) return null;
  const nameOf = new Map(entries.map((entry) => [entry.key, entry.name]));
  return (
    <div className="bear-side-hint" data-suggest="true">
      {preview ? (
        <>
          {suggested.map((area) => (
            <div className="bear-side-hint-area" key={area.id}>
              <b>{area.name}</b>：{area.items.map((key) => nameOf.get(key) ?? key).join("、")}
            </div>
          ))}
          <div className="bear-side-hint-actions">
            <button type="button" className="bear-side-hint-go" onClick={() => onApply(suggested)}>
              {navStrings.suggestApply}
            </button>
            <button type="button" className="bear-side-hint-skip" onClick={onDismiss}>
              {navStrings.suggestDismiss}
            </button>
          </div>
        </>
      ) : (
        <>
          <div>{navStrings.suggestHint}</div>
          <div className="bear-side-hint-actions">
            <button type="button" className="bear-side-hint-go" onClick={() => setPreview(true)}>
              {navStrings.suggestPreview}
            </button>
            <button type="button" className="bear-side-hint-skip" onClick={onDismiss}>
              {navStrings.suggestDismiss}
            </button>
          </div>
        </>
      )}
    </div>
  );
}
