function graphemes(text: string): string[] {
  if (typeof Intl.Segmenter === "function") {
    const segmenter = new Intl.Segmenter(undefined, { granularity: "grapheme" });
    return Array.from(segmenter.segment(text), (entry) => entry.segment);
  }
  return [...text];
}

export function railTileText(name: string): string {
  const compact = name.replace(/\s+/gu, "");
  const chars = graphemes(compact);
  if (chars.length === 0) return "…";
  return chars.slice(0, 2).join("");
}
