import { useState, type ReactElement } from "react";
import type { SubjectStructure } from "@shared/subject-structure.js";
import { subjectStrings } from "../../core/subject/strings.js";
import { conceptDetail } from "../../core/structure/detail.js";
import { chapterKey, sectionKey } from "../../core/structure/mind-map-cards.js";
import { mindMapView, type MapCard } from "../../core/structure/mind-map.js";
import { structureStrings } from "../../core/structure/strings.js";
import { useStructure } from "../../core/structure/use-structure.js";
import { StructureDetail } from "./structure-detail.js";
import { StructureMap } from "./structure-map.js";

type Filter = "all" | "done" | "today";

const FILTERS: { id: Filter; label: string }[] = [
  { id: "all", label: structureStrings.filterAll },
  { id: "done", label: structureStrings.filterDone },
  { id: "today", label: structureStrings.filterToday },
];

function isEmpty(data: SubjectStructure): boolean {
  return data.chapters.every((chapter) => chapter.sections.length === 0);
}

export function SubjectStructureTab(props: {
  subject: string;
  onOpenConcept: (path: string) => void;
  onAsk: (question?: string) => void;
}): ReactElement | null {
  const resource = useStructure(props.subject);
  const [filter, setFilter] = useState<Filter>("all");
  const [showDeps, setShowDeps] = useState(true);
  const [focusChapter, setFocusChapter] = useState<string | null>(null);
  const [focusSection, setFocusSection] = useState<string | null>(null);
  const [selected, setSelected] = useState<string | null>(null);

  if (resource.state.status === "loading") return null;
  if (resource.state.status === "error") {
    return <p className="bear-muted">{subjectStrings.failed}</p>;
  }

  const data = resource.state.value;
  if (isEmpty(data)) return <p className="bear-muted">{structureStrings.empty}</p>;

  const view = mindMapView(data, {
    focusChapter,
    focusSection,
    selected,
    filter,
    showDeps,
  });
  const detail = selected === null ? null : conceptDetail(data, selected);

  const reset = (): void => {
    setFocusChapter(null);
    setFocusSection(null);
    setSelected(null);
  };

  const pick = (card: MapCard, column: number): void => {
    if (column === 0) {
      reset();
      return;
    }
    if (column === 1) {
      const chapter = data.chapters.find((item) => chapterKey(item) === card.key);
      if (chapter === undefined) return;
      setFocusChapter(chapter.label);
      setFocusSection(null);
      setSelected(null);
      return;
    }
    if (column === 2) {
      for (const chapter of data.chapters) {
        const section = chapter.sections.find((item) => sectionKey(chapter, item) === card.key);
        if (section === undefined) continue;
        setFocusChapter(chapter.label);
        setFocusSection(section.label);
        setSelected(null);
        return;
      }
      return;
    }
    if (card.path !== undefined) setSelected(card.path);
  };

  return (
    <div className="bear-mm-tab">
      <div className="bear-mm-tool">
        <span className="bear-pb-seg">
          {FILTERS.map((item) => (
            <button
              key={item.id}
              type="button"
              className={filter === item.id ? "is-on" : undefined}
              aria-pressed={filter === item.id}
              onClick={() => setFilter(item.id)}
            >
              {item.label}
            </button>
          ))}
        </span>
        <label className="bear-mm-chk">
          <input
            type="checkbox"
            checked={showDeps}
            onChange={() => setShowDeps((current) => !current)}
          />
          {structureStrings.deps}
        </label>
        <button type="button" className="bear-mm-back" onClick={reset}>
          {structureStrings.back}
        </button>
      </div>
      <div className="bear-mm-body">
        <div className="bear-mm-wrap">
          <StructureMap view={view} onPick={pick} />
        </div>
        {detail !== null && selected !== null && (
          <StructureDetail
            detail={detail}
            onOpenPage={() => props.onOpenConcept(selected)}
            onAsk={(question) => props.onAsk(question)}
            onClose={() => setSelected(null)}
          />
        )}
      </div>
    </div>
  );
}
