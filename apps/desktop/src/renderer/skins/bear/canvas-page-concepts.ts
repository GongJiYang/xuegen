import { useCallback, useMemo, useState } from "react";
import type { CanvasDoc, CanvasDocNode } from "@shared/canvas-doc.js";
import type { SectionTone } from "@shared/canvas-tone.js";
import type { SessionGroup } from "../../core/board/session-list.js";
import type { CanvasDocStore } from "../../core/canvas/use-canvas-doc.js";
import type { ConceptMaterialInfo, RelatedConcept } from "../../core/canvas/concept-view.js";
import {
  conceptMaterialInfo,
  conceptMaterialMap,
  conceptOf,
  conceptSessionFile,
  conceptToneMap,
  relatedConcepts,
} from "../../core/canvas/concept-view.js";

const EMPTY_LINKS: readonly string[] = [];
const EMPTY_SESSIONS: readonly SessionGroup[] = [];

export interface CanvasPageConcepts {
  tones: ReadonlyMap<string, SectionTone>;
  sectionConcepts: ReadonlyMap<string, ReadonlyMap<string, CanvasDocNode>>;
  materials: ReadonlyMap<string, ConceptMaterialInfo>;
  sessions: ReadonlyMap<string, string>;
  related: readonly RelatedConcept[];
  onRelated: (nodeId: string, links: readonly string[]) => void;
  onSetOpen: (id: string, open: boolean) => void;
  onOpenSession: (file: string) => void;
}

export function useCanvasPageConcepts({
  doc,
  apply,
  selected,
  sessionGroups = EMPTY_SESSIONS,
  onOpenSession,
}: {
  doc: CanvasDoc;
  apply: CanvasDocStore["apply"];
  selected: string | null;
  sessionGroups?: readonly SessionGroup[] | undefined;
  onOpenSession?: ((file: string) => void) | undefined;
}): CanvasPageConcepts {
  const [relatedLinks, setRelatedLinks] = useState<ReadonlyMap<string, readonly string[]>>(
    () => new Map(),
  );
  const tones = useMemo(() => conceptToneMap(doc), [doc]);
  const sectionConcepts = useMemo(() => conceptMaterialMap(doc), [doc]);
  const materials = useMemo(() => conceptMaterialInfo(doc), [doc]);
  const sessions = useMemo(() => {
    const map = new Map<string, string>();
    for (const node of doc.nodes) {
      if (conceptOf(node) === null) continue;
      const file = conceptSessionFile(node, sessionGroups);
      if (file !== null) map.set(node.id, file);
    }
    return map;
  }, [doc, sessionGroups]);
  const onRelated = useCallback((nodeId: string, links: readonly string[]): void => {
    setRelatedLinks((current) => {
      const previous = current.get(nodeId) ?? EMPTY_LINKS;
      if (previous.length === links.length && previous.every((value, index) => value === links[index])) {
        return current;
      }
      const next = new Map(current);
      if (links.length === 0) next.delete(nodeId);
      else next.set(nodeId, links);
      return next;
    });
  }, []);
  const onSetOpen = useCallback(
    (id: string, open: boolean): void => {
      apply({ setNodes: [{ id, xuegen: { open } }] });
    },
    [apply],
  );
  const openSession = useCallback(
    (file: string): void => {
      onOpenSession?.(file);
    },
    [onOpenSession],
  );
  const links = selected === null ? EMPTY_LINKS : (relatedLinks.get(selected) ?? EMPTY_LINKS);
  const related = useMemo(() => relatedConcepts(doc, selected, links), [doc, selected, links]);
  return {
    tones,
    sectionConcepts,
    materials,
    sessions,
    related,
    onRelated,
    onSetOpen,
    onOpenSession: openSession,
  };
}
