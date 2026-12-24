export function isMissingCanvasError(message: string): boolean {
  return message.includes("找不到画布");
}

export function reasonOf(reason: unknown): string {
  return reason instanceof Error ? reason.message : String(reason);
}
