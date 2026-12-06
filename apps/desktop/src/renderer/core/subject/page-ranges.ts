/** 页码区间的小工具：书本页范围统一用闭区间。 */

export interface PageRange {
  from: number;
  to: number;
}

/** `pp.131–139`；单页写 `p.386`。 */
export function pageLabel(from: number, to: number): string {
  return from === to ? `p.${from}` : `pp.${from}–${to}`;
}

export function overlaps(a: PageRange, b: PageRange): boolean {
  return a.from <= b.to && b.from <= a.to;
}

export function contains(range: PageRange, page: number): boolean {
  return page >= range.from && page <= range.to;
}
