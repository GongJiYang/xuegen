export function labelNumber(label: string): string {
  const match = label.trim().match(/^§?\s*(\d+(?:\.\d+)*)/);
  return match?.[1] ?? label.trim();
}

export function extractSectionNumber(text: string): string | null {
  const match = text.match(/(?:^|[\s§])(\d+(?:\.\d+)+)(?=$|[\s:：.、])/);
  if (match?.[1] !== undefined) return match[1];
  const lead = text.trim().match(/^§?\s*(\d+(?:\.\d+)+)/);
  return lead?.[1] ?? null;
}
