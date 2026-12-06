/** 页码区间的小工具：书本页范围统一用闭区间。 */

export interface PageRange {
  from: number;
  to: number;
}

/** `pp.131–139`；单页写 `p.386`。 */
export function pageLabel(from: number, to: number): string {
  return from === to ? `p.${from}` : `pp.${from}–${to}`;
}

/** 按起页排序后合并重叠 / 包含的段，返回新的段表。 */
export function mergeRanges(ranges: PageRange[]): PageRange[] {
  const sorted = [...ranges].sort((a, b) => a.from - b.from || a.to - b.to);
  const merged: PageRange[] = [];
  for (const range of sorted) {
    const last = merged[merged.length - 1];
    if (last !== undefined && range.from <= last.to) {
      if (range.to > last.to) last.to = range.to;
    } else {
      merged.push({ from: range.from, to: range.to });
    }
  }
  return merged;
}

/**
 * 合并后的页码串：整串只有一段写 `pp.108–130`（单页 `p.386`），
 * 多段写 `pp.161–172、183–189`，只第一段带 `pp.`，单页段只写数字。
 */
export function pagesLabel(ranges: PageRange[]): string {
  const merged = mergeRanges(ranges);
  if (merged.length === 0) return "";
  if (merged.length === 1) return pageLabel(merged[0]!.from, merged[0]!.to);
  return merged
    .map((range, index) => {
      if (range.from === range.to) return `${range.from}`;
      return index === 0 ? `pp.${range.from}–${range.to}` : `${range.from}–${range.to}`;
    })
    .join("、");
}

export function overlaps(a: PageRange, b: PageRange): boolean {
  return a.from <= b.to && b.from <= a.to;
}

export function contains(range: PageRange, page: number): boolean {
  return page >= range.from && page <= range.to;
}
