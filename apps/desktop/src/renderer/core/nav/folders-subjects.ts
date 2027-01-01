export function lessonOnly(label: string): string {
  const cut = label.lastIndexOf(" ");
  return cut < 0 ? label : label.slice(cut + 1);
}

export function shortName(label: string): string {
  const cut = [label.indexOf("（"), label.indexOf("(")].filter((index) => index >= 0);
  const first = cut.length === 0 ? label.length : Math.min(...cut);
  return label.slice(0, first).trim() || label.trim();
}

export function courseChatName(subjectName: string, lesson: string, topic: string): string {
  const base = `${subjectName} ${lesson}`.trim();
  return topic === "" ? base : `${base} · ${topic}`;
}

export function subjectFor(
  slug: string,
  name: string,
  domains: { readonly domains: readonly { id: string; title: string; courses?: string[] }[] } | null,
): { id: string; title: string } | null {
  if (domains === null) return null;
  const linked = domains.domains.find((domain) => domain.courses?.includes(slug) === true);
  if (linked !== undefined) return linked;
  const matches = domains.domains.filter((domain) => name === domain.title || name.startsWith(domain.title));
  matches.sort((a, b) => b.title.length - a.title.length);
  return matches[0] ?? null;
}
