export function decodeEntities(text: string): string {
  return text
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#x([0-9a-fA-F]+);/g, (_match, hex: string) =>
      String.fromCodePoint(Number.parseInt(hex, 16)),
    )
    .replace(/&#(\d+);/g, (_match, dec: string) => String.fromCodePoint(Number.parseInt(dec, 10)))
    .replace(/&amp;/g, "&");
}

export function stripTags(text: string): string {
  return text.replace(/<[^>]*>/g, "");
}

export function cleanMarkupText(raw: string): string {
  return stripTags(decodeEntities(raw)).replace(/\s+/g, " ").trim();
}

export function parseAttributes(tag: string): Record<string, string> {
  const attrs: Record<string, string> = {};
  const re = /([A-Za-z_:][\w:.-]*)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
  for (const match of tag.matchAll(re)) {
    const key = match[1];
    if (key === undefined) continue;
    attrs[key] = decodeEntities(match[2] ?? match[3] ?? "");
  }
  return attrs;
}
