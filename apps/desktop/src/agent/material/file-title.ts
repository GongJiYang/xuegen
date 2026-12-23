import { basename } from "node:path";

export function fileNameTitle(filePath: string): string {
  const base = basename(filePath).replace(/\.[^./]+$/, "");
  const cleaned = base.replace(/_/g, " ").replace(/\s+/g, " ").trim();
  return cleaned === "" ? basename(filePath) : cleaned;
}
