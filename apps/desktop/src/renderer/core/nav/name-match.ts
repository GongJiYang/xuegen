export interface NamedSubjectRow {
  id?: string;
  slug?: string;
  title: string;
  courses?: readonly string[];
  former?: readonly string[];
  short?: string;
}

export interface NamedCourseRow {
  slug: string;
  label?: string;
}

export interface NamedRow {
  kind: string;
  slug: string | null;
  tag: string;
}

export interface NameMatchInput {
  courseNames?: Readonly<Record<string, string>> | undefined;
  courseRows?: readonly NamedCourseRow[] | undefined;
  subjectNames?: Readonly<Record<string, string | readonly string[]>> | undefined;
  subjects?: readonly NamedSubjectRow[] | null | undefined;
  groups?: readonly { rows: readonly NamedRow[] }[] | undefined;
}

export function shortName(label: string): string {
  const cut = [label.indexOf("（"), label.indexOf("(")].filter((index) => index >= 0);
  const first = cut.length === 0 ? label.length : Math.min(...cut);
  return label.slice(0, first).trim() || label.trim();
}

export function subjectIdOf(row: NamedSubjectRow): string {
  return row.id ?? row.slug ?? "";
}

function subjectNamesOf(row: NamedSubjectRow, input: NameMatchInput): string[] {
  const id = subjectIdOf(row);
  const fromCycle = input.subjectNames?.[id];
  const list = typeof fromCycle === "string" ? [fromCycle] : Array.isArray(fromCycle) ? [...fromCycle] : [];
  if (row.short !== undefined && row.short.trim() !== "") list.push(row.short);
  return list.map((name) => name.trim()).filter((name) => name !== "");
}

function courseNamesMap(input: NameMatchInput): Map<string, Set<string>> {
  const names = new Map<string, Set<string>>();
  const add = (slug: string, raw: string | undefined): void => {
    const name = (raw ?? "").trim();
    if (slug === "" || name === "") return;
    const set = names.get(name) ?? new Set<string>();
    set.add(slug);
    names.set(name, set);
  };
  for (const [slug, raw] of Object.entries(input.courseNames ?? {})) add(slug, raw);
  for (const row of input.courseRows ?? []) {
    if (row.label === undefined) continue;
    add(row.slug, row.label);
    add(row.slug, shortName(row.label));
  }
  for (const group of input.groups ?? []) {
    for (const row of group.rows) {
      if (row.kind !== "course" || row.slug === null) continue;
      add(row.slug, row.tag);
    }
  }
  return names;
}

function preferredCourseOf(subject: NamedSubjectRow, input: NameMatchInput, names: Map<string, Set<string>>): string | null {
  const courses = subject.courses ?? [];
  if (courses.length === 0) return null;
  const preferred = [subject.short, ...subjectNamesOf(subject, input), subject.title]
    .map((name) => (name ?? "").trim())
    .filter((name) => name !== "");
  for (const name of preferred) {
    const matched = courses.find((slug) => names.get(name)?.has(slug) === true);
    if (matched !== undefined) return matched;
  }
  return courses[0] ?? null;
}

function formerDistance(row: NamedSubjectRow, name: string): number | null {
  const former = row.former ?? [];
  let found = -1;
  for (let index = 0; index < former.length; index += 1) {
    if (former[index]?.trim() === name) found = index;
  }
  return found === -1 ? null : former.length - 1 - found;
}

function subjectMatchesCurrentName(subject: NamedSubjectRow, name: string, input: NameMatchInput): boolean {
  if (subject.title.trim() === name) return true;
  return subjectNamesOf(subject, input).includes(name);
}

function uniqueByRecency<T extends { subject: NamedSubjectRow; distance: number }>(matches: readonly T[]): T | null {
  if (matches.length === 0) return null;
  const min = Math.min(...matches.map((item) => item.distance));
  const best = matches.filter((item) => item.distance === min);
  return best.length === 1 ? (best[0] ?? null) : null;
}

export function courseByTextName(rawName: string, input: NameMatchInput): string | null {
  const name = rawName.trim();
  if (name === "") return null;
  const names = courseNamesMap(input);
  const direct = names.get(name);
  if (direct !== undefined) {
    return direct.size === 1 ? ([...direct][0] ?? null) : null;
  }
  const subjects = input.subjects ?? [];
  const current = subjects.filter((subject) => subjectMatchesCurrentName(subject, name, input));
  if (current.length > 0) {
    if (current.length !== 1) return null;
    return preferredCourseOf(current[0] as NamedSubjectRow, input, names);
  }
  const former = subjects
    .map((subject) => ({ subject, distance: formerDistance(subject, name) }))
    .filter((item): item is { subject: NamedSubjectRow; distance: number } => item.distance !== null);
  const winner = uniqueByRecency(former);
  if (winner === null) return null;
  return preferredCourseOf(winner.subject, input, names);
}

export function subjectForCourse(
  slug: string,
  name: string,
  domains: { readonly domains: readonly NamedSubjectRow[] } | null,
): NamedSubjectRow | null {
  if (domains === null) return null;
  const linked = domains.domains.find((domain) => domain.courses?.includes(slug) === true);
  if (linked !== undefined) return linked;
  const text = name.trim();
  if (text === "") return null;
  const current = domains.domains.filter((domain) => {
    const title = domain.title.trim();
    const short = (domain.short ?? "").trim();
    return (
      title !== "" &&
      (text === title || text.startsWith(title) || (short !== "" && (text === short || text.startsWith(short))))
    );
  });
  if (current.length > 0) {
    return [...current].sort((a, b) => b.title.length - a.title.length)[0] ?? null;
  }
  const former = domains.domains
    .map((domain) => {
      const hits = (domain.former ?? []).map((old, index) => ({ old: old.trim(), index })).filter((item) => item.old !== "");
      let best: number | null = null;
      for (const item of hits) {
        if (text !== item.old && !text.startsWith(item.old)) continue;
        const distance = (domain.former?.length ?? 0) - 1 - item.index;
        if (best === null || distance < best) best = distance;
      }
      return { subject: domain, distance: best };
    })
    .filter((item): item is { subject: NamedSubjectRow; distance: number } => item.distance !== null);
  const winner = uniqueByRecency(former);
  return winner === null ? null : winner.subject;
}
