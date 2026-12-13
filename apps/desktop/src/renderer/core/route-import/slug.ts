const PLAN_EXTENSIONS = [".md", ".markdown", ".txt", ".pdf"];

export function newRouteSlug(today: string, existing: readonly string[]): string {
  const base = `route-${today.replace(/-/g, "")}`;
  const taken = new Set(existing);
  if (!taken.has(base)) return base;
  let n = 2;
  while (taken.has(`${base}-${n}`)) n += 1;
  return `${base}-${n}`;
}

export function isPlanFile(name: string): boolean {
  const dot = name.lastIndexOf(".");
  if (dot < 0) return false;
  return PLAN_EXTENSIONS.includes(name.slice(dot).toLowerCase());
}
