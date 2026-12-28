import type { AgentSessionEvent } from "@earendil-works/pi-coding-agent";
import { LESSON_ASKED_CUSTOM_TYPE } from "../shared/lesson-asked.js";

export interface AskedCardTicket {
  readonly id: number;
  readonly askId: string;
  readonly cardN: number | undefined;
}

export interface AskedCardSession {
  readonly sessionManager: {
    getBranch(): readonly unknown[];
    appendCustomEntry(customType: string, data?: unknown): string;
  };
}

interface PendingAsked {
  askId: string;
  cardN: number | undefined;
  keepAskId: boolean;
}

function lastUserEntryId(entries: readonly unknown[]): string | null {
  for (let index = entries.length - 1; index >= 0; index -= 1) {
    const entry = entries[index] as
      | { type?: unknown; id?: unknown; message?: { role?: unknown } | null }
      | null
      | undefined;
    if (!entry || entry.type !== "message" || entry.message?.role !== "user") continue;
    if (typeof entry.id === "string" && entry.id !== "") return entry.id;
  }
  return null;
}

export class AskedCardRecorder {
  private nextTicketId = 0;
  private queue: AskedCardTicket[] = [];
  private pending: PendingAsked | null = null;
  private readonly keepAskIdByTicket = new Map<number, boolean>();

  enqueue(cardN: number | undefined, askId: string, keepAskId = false): AskedCardTicket {
    const ticket: AskedCardTicket = { id: (this.nextTicketId += 1), askId, cardN };
    this.queue.push(ticket);
    this.keepAskIdByTicket.set(ticket.id, keepAskId);
    return ticket;
  }

  drop(ticket: AskedCardTicket): void {
    this.keepAskIdByTicket.delete(ticket.id);
    const index = this.queue.findIndex((item) => item.id === ticket.id);
    if (index !== -1) this.queue.splice(index, 1);
  }

  removeLast(count: number): void {
    if (count <= 0) return;
    const removed = this.queue.splice(Math.max(0, this.queue.length - count), count);
    for (const ticket of removed) this.keepAskIdByTicket.delete(ticket.id);
  }

  queuedAsks(): Array<{ askId: string; cardN: number | undefined }> {
    return this.queue.map((item) => ({ askId: item.askId, cardN: item.cardN }));
  }

  handleEvent(session: AskedCardSession, event: AgentSessionEvent): void {
    this.writePending(session);
    if (event.type !== "message_end" || event.message.role !== "user") return;
    const ticket = this.queue.shift();
    const keepAskId = ticket === undefined ? false : (this.keepAskIdByTicket.get(ticket.id) ?? false);
    if (ticket !== undefined) this.keepAskIdByTicket.delete(ticket.id);
    this.pending =
      ticket === undefined ? null : { askId: ticket.askId, cardN: ticket.cardN, keepAskId };
  }

  private writePending(session: AskedCardSession): void {
    const pending = this.pending;
    if (pending === null) return;
    this.pending = null;
    if (pending.cardN === undefined && !pending.keepAskId) return;
    try {
      const entryId = lastUserEntryId(session.sessionManager.getBranch());
      if (entryId === null) return;
      session.sessionManager.appendCustomEntry(LESSON_ASKED_CUSTOM_TYPE, {
        entryId,
        askId: pending.askId,
        ...(pending.cardN !== undefined ? { cardN: pending.cardN } : {}),
      });
    } catch (error) {
      console.error(
        `[lesson-asked] 提问位置写入失败：${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }
}

export function createAskedCardRecorder(): AskedCardRecorder {
  return new AskedCardRecorder();
}
