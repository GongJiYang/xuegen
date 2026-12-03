/**
 * Reading view model: the candidate原文 the new-course form offers
 * (`reading.sources`) plus the bookshelf and its papers.
 */

import type { ReadingSource } from "@shared/data-protocol.js";
import * as client from "../client.js";
import { useBoardResource, type BoardResource } from "./use-resource.js";
import { useShelf, type ShelfResource } from "./use-shelf.js";
import { usePapers, type PapersResource } from "./use-papers.js";

export interface ReadingResource {
  /** 新建课程选教材的候选原文（`reading.sources`）。 */
  sources: BoardResource<ReadingSource[]>;
  /** The bookshelf (整本书通读): today's blocks and the whole shelf. */
  shelf: ShelfResource;
  /** 书房·论文（papers.mjs）。 */
  papers: PapersResource;
  /** Reload every resource (used after a write from another panel). */
  reload(): void;
}

export function useReading(): ReadingResource {
  const sources = useBoardResource(() => client.data({ kind: "reading.sources" }), []);
  const shelf = useShelf();
  const papers = usePapers();

  const reload = (): void => {
    sources.reload();
    shelf.reload();
    papers.reload();
  };

  return { sources, shelf, papers, reload };
}
