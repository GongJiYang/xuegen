/**
 * 「加书草稿」那几张卡的状态：草稿列表 → 卡的视图，加上接受 / 丢掉的进行中与失败。
 *
 * 数据在书房的 `shelf.drafts`（`useShelf`），这里只管把它翻成卡、记住哪张在忙、
 * 哪张刚失败。没有草稿就不出卡（返回 `undefined`，皮肤不画那一块）。
 */

import { useState } from "react";
import type { ShelfDraftOptionKind } from "@shared/shelf-draft.js";
import type { ShelfResource } from "../board/use-shelf.js";
import { shelfDraftStrings } from "./strings.js";
import { draftCardView } from "./view.js";
import type { DraftsPanel } from "./panel.js";

export function useDraftsPanel(shelf: ShelfResource): DraftsPanel | undefined {
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<DraftsPanel["error"]>(null);
  const drafts = shelf.drafts.state;
  if (drafts.status !== "ready" || drafts.value.length === 0) return undefined;

  const run = async (slug: string, write: () => Promise<string | null>): Promise<void> => {
    setBusy(slug);
    try {
      const message = await write();
      setError(message === null ? null : { slug, message: shelfDraftStrings.failed(message) });
    } finally {
      setBusy(null);
    }
  };

  return {
    cards: drafts.value.map(draftCardView),
    busy,
    error,
    onAccept: (slug: string, option: ShelfDraftOptionKind) => {
      void run(slug, () => shelf.acceptDraft(slug, option));
    },
    onDrop: (slug: string) => {
      void run(slug, () => shelf.dropDraft(slug));
    },
  };
}
