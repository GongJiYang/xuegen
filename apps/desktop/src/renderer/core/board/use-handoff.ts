/**
 * The 「昨天的交接」 the script builds before a new 总控 session starts.
 *
 * Pure assembly stays in `handoff-text` terms (`handoffText` / `owedItems`);
 * this hook only reads the two board lists and keeps today's card, which is
 * built after the control hook, for the moment the handoff is actually sent.
 */

import { useCallback, useRef } from "react";
import * as client from "../client.js";
import { owedItems, type ControlCardView } from "./control-card.js";
import { handoffText } from "./control-day.js";

export function useHandoff(): {
  handoff(): Promise<string | null>;
  setCard(card: ControlCardView | null): void;
} {
  const card = useRef<ControlCardView | null>(null);
  const handoff = useCallback(async () => {
    const [historyResult, prefsResult] = await Promise.all([
      client.data({ kind: "history.list", days: 2 }),
      client.data({ kind: "prefs.list" }),
    ]);
    const history = historyResult.ok ? historyResult.data : [];
    const prefs = prefsResult.ok ? prefsResult.data : [];
    return handoffText({
      changes: history
        .filter((entry) => entry.verb !== null && entry.verb !== "收课")
        .map((entry) => entry.text)
        .slice(0, 6),
      owed: owedItems(card.current),
      prefs: prefs
        .flatMap((subject) =>
          subject.lines.filter((line) => !line.style).map((line) => `${subject.title}：${line.text}`),
        )
        .slice(0, 6),
    });
  }, []);
  return {
    handoff,
    setCard: (next) => {
      card.current = next;
    },
  };
}
