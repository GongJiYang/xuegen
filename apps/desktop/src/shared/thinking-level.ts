export type ThinkingLevel = "low" | "medium" | "high";

export const THINKING_LEVEL_LABELS: { id: ThinkingLevel; label: string }[] = [
  { id: "low", label: "低" },
  { id: "medium", label: "中" },
  { id: "high", label: "高" },
];

export function isThinkingLevel(value: unknown): value is ThinkingLevel {
  return value === "low" || value === "medium" || value === "high";
}
