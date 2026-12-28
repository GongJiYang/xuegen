import { canvasStateFromEntries } from "../shared/lesson-calls.js";
import { LESSON_CANVAS_CUSTOM_TYPE, type CanvasState } from "../shared/lesson-canvas.js";
import { textFromContent } from "./event-mapper.js";

export const REWIND_RECORD_TYPES: readonly string[] = ["xuegen.lesson-ask", "xuegen.lesson-review"];

export interface RewindSession {
  readonly sessionManager: {
    getBranch(): readonly unknown[];
    appendCustomEntry(customType: string, data?: unknown): string;
  };
  navigateTree(targetId: string): Promise<{ editorText?: string; cancelled: boolean }>;
}

export type RewindResult =
  | { status: "empty" }
  | { status: "cancelled" }
  | { status: "ok"; text: string };

interface LastQuestion {
  index: number;
  id: string;
  text: string;
}

interface PreservedRecord {
  customType: string;
  data: unknown;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function findLastQuestion(entries: readonly unknown[]): LastQuestion | null {
  for (let index = entries.length - 1; index >= 0; index -= 1) {
    const entry = entries[index];
    if (!isRecord(entry) || entry.type !== "message") continue;
    const message = entry.message;
    if (!isRecord(message) || message.role !== "user") continue;
    if (typeof entry.id !== "string" || entry.id === "") continue;
    return { index, id: entry.id, text: textFromContent(message.content) };
  }
  return null;
}

function preservedRecordsAfter(entries: readonly unknown[], questionIndex: number): PreservedRecord[] {
  const records: PreservedRecord[] = [];
  for (const entry of entries.slice(questionIndex + 1)) {
    if (!isRecord(entry) || entry.type !== "custom") continue;
    if (typeof entry.customType !== "string" || !REWIND_RECORD_TYPES.includes(entry.customType)) continue;
    records.push({ customType: entry.customType, data: entry.data });
  }
  return records;
}

function restoreCanvasOnNewBranch(session: RewindSession, before: CanvasState): void {
  const after = canvasStateFromEntries(session.sessionManager.getBranch());
  if (JSON.stringify(before) === JSON.stringify(after)) return;
  try {
    session.sessionManager.appendCustomEntry(LESSON_CANVAS_CUSTOM_TYPE, { state: before });
  } catch (error) {
    console.error(
      `[lesson-canvas] 画布摆放补写失败：${error instanceof Error ? error.message : String(error)}`,
    );
  }
}

function restoreRecord(session: RewindSession, record: PreservedRecord): void {
  try {
    session.sessionManager.appendCustomEntry(record.customType, record.data);
  } catch (error) {
    console.error(
      `[lesson-rewind] ${record.customType} 补写失败：${error instanceof Error ? error.message : String(error)}`,
    );
  }
}

export async function rewindLastAsk(session: RewindSession): Promise<RewindResult> {
  const branch = session.sessionManager.getBranch();
  const question = findLastQuestion(branch);
  if (question === null) return { status: "empty" };
  const canvasBefore = canvasStateFromEntries(branch);
  const preserved = preservedRecordsAfter(branch, question.index);
  const result = await session.navigateTree(question.id);
  if (result.cancelled) return { status: "cancelled" };
  restoreCanvasOnNewBranch(session, canvasBefore);
  for (const record of preserved) restoreRecord(session, record);
  return { status: "ok", text: result.editorText ?? question.text };
}
