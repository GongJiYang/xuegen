import type { ReactElement } from "react";
import type { ActivityCard } from "../../core/board/activity-feed.js";
import { navStrings } from "../../core/nav/strings.js";
import { strings } from "../../core/strings.js";

/**
 * 今天页里原来右栏「动态」的折叠行：改了计划的卡折成一行「改了计划：… 撤销」，
 * 跟在该卡最后一条消息后面（总控改版 3/7 ①）。
 */
export function ChangeRow({ card, onUndo }: { card: ActivityCard; onUndo(cardId: string): void }): ReactElement {
  const changes = card.changes ?? [];
  return (
    <details className="bear-change-row">
      <summary>{navStrings.changesFold(changes.length)}</summary>
      <ul>
        {changes.map((change) => (
          <li key={change}>{change}</li>
        ))}
      </ul>
      {card.undo !== null && card.undo.status !== "undone" && (
        <button
          type="button"
          className="bear-link bear-change-undo"
          disabled={card.undo.status === "undoing"}
          onClick={() => onUndo(card.id)}
        >
          {card.undo.status === "undoing" ? strings.planChanges.undoing : strings.planChanges.undo}
        </button>
      )}
    </details>
  );
}

/** 消息 id → 那张改了计划的卡：按每张卡最后一条消息的 id 建表。 */
export function changeRowsByMessage(cards: readonly ActivityCard[]): Map<string, ActivityCard> {
  const rows = new Map<string, ActivityCard>();
  for (const card of cards) {
    if (card.changes === null || card.changes.length === 0) continue;
    const last = card.messages[card.messages.length - 1];
    if (last !== undefined) rows.set(last.id, card);
  }
  return rows;
}
