/**
 * 论文待读清单（读书重设计 12-03）：`papers.list` 给出待读 / 读完两组，
 * 写操作是改优先级、做卡开关与「不读了」；`papers.show` 回读单篇连同要点。
 * 写成功只重读列表；本批不接进 App / shell-panels，界面批次再用。
 */

import { useRef } from "react";
import type { Paper, PaperList, PaperPriority, ShelfCards } from "@shared/shelf-reading.js";
import * as client from "../client.js";
import { useBoardResource, type BoardResource } from "./use-resource.js";

export interface PapersResource {
  /** `papers.list`：待读（inbox）与读完（done）两组。 */
  list: BoardResource<PaperList>;
  /** 改优先级；成功后重读列表。 */
  setPriority(slug: string, priority: PaperPriority): Promise<boolean>;
  /** 做卡开关；成功后重读列表。 */
  setCards(slug: string, cards: ShelfCards): Promise<boolean>;
  /** 「不读了」（status → dropped）；成功后重读列表。 */
  drop(slug: string): Promise<boolean>;
  /** 回读单篇连同 `## 要点` 正文（只读、不重载）。 */
  show(slug: string): Promise<(Paper & { digest: string }) | null>;
  reload(): void;
}

export function usePapers(): PapersResource {
  // Keys of the writes in flight (`priority:<slug>` / `cards:<slug>` / `drop:<slug>`).
  const inFlight = useRef<Set<string>>(new Set());
  const list = useBoardResource(() => client.data({ kind: "papers.list" }), []);

  // A write holds a synchronous lock on its key until the request settles, so a
  // second click while the first is still in flight sends nothing.
  const write = async (key: string, run: () => Promise<{ ok: boolean }>): Promise<boolean> => {
    if (inFlight.current.has(key)) return false;
    inFlight.current.add(key);
    try {
      const result = await run();
      if (result.ok) list.reload();
      return result.ok;
    } finally {
      inFlight.current.delete(key);
    }
  };

  return {
    list,
    reload: list.reload,
    setPriority: (slug, priority) =>
      write(`priority:${slug}`, () => client.data({ kind: "papers.priority", slug, priority })),
    setCards: (slug, cards) =>
      write(`cards:${slug}`, () => client.data({ kind: "papers.cards", slug, cards })),
    drop: (slug) => write(`drop:${slug}`, () => client.data({ kind: "papers.drop", slug })),
    show: async (slug) => {
      const result = await client.data({ kind: "papers.show", slug });
      return result.ok ? result.data : null;
    },
  };
}
