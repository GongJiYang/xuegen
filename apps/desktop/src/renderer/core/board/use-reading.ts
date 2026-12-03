/**
 * Reading view model: the candidate原文 the new-course form offers
 * (`reading.sources`) plus the bookshelf.
 */

import type { ReadingSource } from "@shared/data-protocol.js";
import * as client from "../client.js";
import { useBoardResource, type BoardResource } from "./use-resource.js";
import { useShelf, type ShelfResource } from "./use-shelf.js";

export interface ReadingResource {
  /** 新建课程选教材的候选原文（`reading.sources`）。 */
  sources: BoardResource<ReadingSource[]>;
  /** The bookshelf (整本书通读): today's blocks and the whole shelf. */
  shelf: ShelfResource;
  /** Reload both resources (used after a write from another panel). */
  reload(): void;
}

export function useReading(): ReadingResource {
  const sources = useBoardResource(() => client.data({ kind: "reading.sources" }), []);
  const shelf = useShelf();

  const reload = (): void => {
    sources.reload();
    shelf.reload();
  };

  return { sources, shelf, reload };
}
