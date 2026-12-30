export interface PageRange {
  from: number;
  to: number;
}

export interface PagesLabelInput {
  format: string;
  pageOffset?: number | undefined;
  range: PageRange;
}

export function toPdfRange(range: PageRange, offset: number): PageRange {
  return { from: range.from + offset, to: range.to + offset };
}

export function toPrintedRange(range: PageRange, offset: number): PageRange {
  return { from: range.from - offset, to: range.to - offset };
}

export function pagesLabel(input: PagesLabelInput): string {
  const { format, pageOffset, range } = input;
  const single = range.from === range.to;
  if (format !== "pdf") {
    return `原书 pp.${range.from}–${range.to}`;
  }
  const printed = pageOffset === undefined ? null : toPrintedRange(range, pageOffset);
  if (printed !== null && printed.from >= 1) {
    return single ? `原书 p.${printed.from}` : `原书 pp.${printed.from}–${printed.to}`;
  }
  return single ? `PDF p.${range.from}` : `PDF pp.${range.from}–${range.to}`;
}
