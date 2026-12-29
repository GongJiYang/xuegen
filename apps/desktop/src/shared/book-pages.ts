export interface PageRange {
  from: number;
  to: number;
}

export function toPdfRange(range: PageRange, offset: number): PageRange {
  return { from: range.from + offset, to: range.to + offset };
}

export function toPrintedRange(range: PageRange, offset: number): PageRange {
  return { from: range.from - offset, to: range.to - offset };
}
