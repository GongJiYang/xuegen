export const LESSON_ASKED_CUSTOM_TYPE = "xuegen.lesson-asked";

export interface LessonAskedEntry {
  entryId: string;
  askId?: string;
  cardN?: number;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function lessonAskedFrom(value: unknown): LessonAskedEntry | null {
  if (!isRecord(value)) return null;
  if (value.type !== "custom" || value.customType !== LESSON_ASKED_CUSTOM_TYPE) return null;
  const data = value.data;
  if (!isRecord(data)) return null;
  if (typeof data.entryId !== "string" || data.entryId.trim() === "") return null;
  const askId = typeof data.askId === "string" && data.askId.trim() !== "" ? data.askId : undefined;
  const cardN = data.cardN;
  if (cardN === undefined) {
    if (askId === undefined) return null;
    return { entryId: data.entryId, askId };
  }
  if (typeof cardN !== "number" || !Number.isInteger(cardN) || cardN <= 0) return null;
  return {
    entryId: data.entryId,
    ...(askId !== undefined ? { askId } : {}),
    cardN,
  };
}
