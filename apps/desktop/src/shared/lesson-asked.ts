export const LESSON_ASKED_CUSTOM_TYPE = "xuegen.lesson-asked";

export interface LessonAskedEntry {
  entryId: string;
  askId?: string;
  cardN: number;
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
  const cardN = data.cardN;
  if (typeof cardN !== "number" || !Number.isInteger(cardN) || cardN <= 0) return null;
  const askId = data.askId;
  return {
    entryId: data.entryId,
    ...(typeof askId === "string" && askId.trim() !== "" ? { askId } : {}),
    cardN,
  };
}
