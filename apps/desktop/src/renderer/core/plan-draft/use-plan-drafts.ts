/**
 * 「课程草稿」那几张卡的状态：草稿列表 → 卡的视图，加上接受 / 丢掉的进行中与失败。
 *
 * 数据走 `plan.drafts`（要 `today`），学根写完草稿、回答一结束就重读。按路线且
 * 草稿本来就是路线时直接 `plan.draftAccept` 写库；其余去处交给学根接着做。
 * 没有草稿就不出卡（返回 `undefined`，皮肤不画那一块）。
 */

import { useRef, useState } from "react";
import type { PlanDraftPlace } from "@shared/plan-draft.js";
import * as client from "../client.js";
import { todayKey } from "../today.js";
import { useBoardResource } from "../board/use-resource.js";
import { useReloadOnAnswer } from "../board/use-reload-on-answer.js";
import { withActionMarker } from "../chat/action-marker.js";
import { planDraftStrings } from "./strings.js";
import { planDraftCardView } from "./view.js";
import type { PlanDraftsPanel } from "./panel.js";

export interface PlanDraftsInput {
  enabled: boolean;
  streaming: boolean;
  send: (text: string) => void;
}

export function usePlanDrafts(input: PlanDraftsInput): PlanDraftsPanel | undefined {
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<PlanDraftsPanel["error"]>(null);
  // Slugs whose accept / drop is in flight; a second click sends nothing.
  const inFlight = useRef<Set<string>>(new Set());
  const resource = useBoardResource(() => client.data({ kind: "plan.drafts", today: todayKey() }), []);
  useReloadOnAnswer(input.streaming, resource.reload);

  const drafts = resource.state;
  if (!input.enabled || drafts.status !== "ready" || drafts.value.length === 0) return undefined;

  const run = async (slug: string, write: () => Promise<string | null>): Promise<void> => {
    if (inFlight.current.has(slug)) return;
    inFlight.current.add(slug);
    setBusy(slug);
    try {
      const message = await write();
      setError(message === null ? null : { slug, message: planDraftStrings.failed(message) });
    } finally {
      inFlight.current.delete(slug);
      setBusy(null);
    }
  };

  const acceptDirect = (slug: string): void => {
    void run(slug, async () => {
      const result = await client.data({ kind: "plan.draftAccept", slug, today: todayKey() });
      if (!result.ok) return result.error;
      resource.reload();
      return null;
    });
  };

  return {
    cards: drafts.value.map(planDraftCardView),
    busy,
    error,
    onAccept: (slug: string, place: PlanDraftPlace) => {
      const draft = drafts.value.find((item) => item.slug === slug);
      if (draft === undefined || "error" in draft) return;
      if (place === "route" && draft.place === "route") {
        acceptDirect(slug);
        return;
      }
      const choice = planDraftCardView(draft).choices.find((item) => item.place === place);
      input.send(
        withActionMarker(
          planDraftStrings.acceptPrompt(slug, choice?.title ?? place),
          "plan-accept",
          { slug, title: draft.title },
        ),
      );
    },
    onDrop: (slug: string) => {
      void run(slug, async () => {
        const result = await client.data({ kind: "plan.draftDrop", slug });
        if (!result.ok) return result.error;
        resource.reload();
        return null;
      });
    },
  };
}
