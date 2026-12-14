export interface ReadingItem {
  title: string;
  url: string;
  site: string;
  length: string;
  why: string;
  kind: "web" | "arxiv";
}

export type ReadingNode =
  | { kind: "reading"; topic: string; searched: string; items: ReadingItem[] }
  | { kind: "reading"; error: string };

function textOf(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed === "" ? null : trimmed;
}

function itemOf(value: unknown): ReadingItem | null {
  if (typeof value !== "object" || value === null) return null;
  const raw = value as Record<string, unknown>;
  const title = textOf(raw.title);
  const url = textOf(raw.url);
  const site = textOf(raw.site);
  const length = textOf(raw.length);
  const why = textOf(raw.why);
  const kind = raw.kind;
  if (title === null || url === null || site === null || length === null || why === null) return null;
  if (!url.startsWith("https://")) return null;
  if (kind !== "web" && kind !== "arxiv") return null;
  return { title, url, site, length, why, kind };
}

export function parseReading(code: string): ReadingNode {
  let raw: unknown;
  try {
    raw = JSON.parse(code);
  } catch {
    return { kind: "reading", error: code };
  }
  if (typeof raw !== "object" || raw === null) return { kind: "reading", error: code };
  const record = raw as Record<string, unknown>;
  const topic = textOf(record.topic);
  const searched = textOf(record.searched);
  if (topic === null || searched === null || !Array.isArray(record.items)) {
    return { kind: "reading", error: code };
  }
  const items = record.items.map(itemOf).filter((item): item is ReadingItem => item !== null);
  return { kind: "reading", topic, searched, items };
}
